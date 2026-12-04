#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";

// User-supplied cases stay local; this runner never prints source Markdown or credentials.
const args = process.argv.slice(2);
if (args.includes("--help") || !args.includes("--cases")) {
  process.stdout.write("Usage: node scripts/acceptance-search.mjs --cases <local.json> [--out <report.json>] [--bin <sy>]\nSee CONTRIBUTING.md for the case schema. Runs read-only CLI commands.\n");
  process.exit(args.includes("--help") ? 0 : 1);
}
const option = (flag) => args[args.indexOf(flag) + 1];
const binary = args.includes("--bin") ? option("--bin") : "sy";
const cases = JSON.parse(await readFile(option("--cases"), "utf8"));
assert(Array.isArray(cases) && cases.length > 0, "cases must be a nonempty array");

async function execute(argv) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [...argv, "--json"], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let bytes = 0;
    const timer = setTimeout(() => child.kill("SIGTERM"), 25_000);
    child.stdout.on("data", (data) => {
      bytes += data.length;
      if (bytes > 20_000_000) child.kill("SIGTERM");
      else stdout += data;
    });
    // Drain stderr without saving potentially sensitive provider diagnostics.
    child.stderr.on("data", () => {});
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code) => {
      clearTimeout(timer);
      try { resolve({ code, bytes, payload: JSON.parse(stdout) }); }
      catch { reject(new Error("CLI did not return a complete JSON envelope")); }
    });
  });
}
// Export omits editor IAL; a budget may cut inside the final IAL attribute.
const normalize = (text) => text.replace(/\{:[^}]*\}/g, "").replace(/\{:[^}]*$/g, "")
  .replace(/^[ \t]*[\u200b\u200d\ufeff][ \t]*$/gm, "").replace(/\s+/g, "");
const report = { generatedAt: new Date().toISOString(), cases: [] };
const version = await execute(["system", "version"]);
assert.equal(version.payload.ok, true, "SiYuan must be reachable");
report.kernelVersion = version.payload.data;
let failed = false;
for (const item of cases) {
  let calls = 0;
  let bytes = 0;
  let verificationCalls = 0;
  let verificationMs = 0;
  const start = performance.now();
  const run = async (argv) => {
    calls++;
    const result = await execute(argv);
    bytes += result.bytes;
    assert.equal(result.code, 0, `CLI failed: ${result.payload.error?.code ?? "exit"}`);
    assert.equal(result.payload.ok, true, "CLI envelope failed");
    return result.payload.data;
  };
  try {
    if (item.kind === "empty") {
      const data = await run(["search", "block", "--query", item.query, "--types", "document"]);
      assert.equal(data.blocks.length, 0, "Expected no exact keyword hits");
    } else if (item.kind === "continuation") {
      const first = await run(["workflow", "read-context", "--ids", item.id, "--mode", "block", "--max-chars", "80"]);
      const block = first.contexts[0].blocks[0];
      assert(block.continuation, "Expected a clipped block");
      const next = await run(["workflow", "read-context", "--ids", item.id, "--mode", "block",
        "--offset", String(block.continuation.offset), "--revision", block.continuation.revision]);
      const t = performance.now();
      const baseline = await execute(["block", "get", "--id", item.id]);
      verificationCalls++;
      verificationMs += performance.now() - t;
      assert.equal(baseline.payload.ok, true);
      assert.equal(block.markdown + next.contexts[0].blocks[0].markdown, baseline.payload.data.kramdown,
        "Continuation must reconstruct the source byte for byte");
    } else {
      let ids = item.ids;
      if (!ids) {
        const searches = await Promise.all(item.queries.map(async (query) => {
          if (query.mode === "title") return (await run(["search", "block", "--query", query.text,
            "--types", "document", "--search-hpath"])).blocks;
          const data = await run(["workflow", "search", "--query", query.text, "--group-by", "doc", "--page-size", "10"]);
          return data.results.flatMap((result) => result.children ?? [result]);
        }));
        const hits = searches.flat();
        ids = [];
        for (const expected of item.expected) {
          const matches = hits.filter((hit) => hit.rootID === expected.rootID);
          assert(matches.length > 0, "Expected document missing from candidate results");
          const candidates = matches.filter((hit) => hit.type !== "NodeDocument");
          ids.push(...(candidates.length ? candidates.slice(0, 3) : matches.slice(0, 1)).map((hit) => hit.id));
        }
      }
      ids = [...new Set(ids)];
      const data = await run(["workflow", "read-context", "--ids", ids.join(","), "--max-chars", "12000"]);
      assert(data.returnedChars <= 12000, "Markdown exceeded the total budget");
      if (item.expectedErrors) assert.equal(data.errors.length, item.expectedErrors);
      const t = performance.now();
      for (const expected of item.expected) {
        const contexts = data.contexts.filter((context) => context.rootID === expected.rootID);
        assert(contexts.length > 0, "Expected document missing from context");
        assert(contexts.every((context) => context.hPath && context.uncoveredIds.length === 0),
          "Required hits must have source paths and returned text");
        const text = contexts.flatMap((context) => context.blocks.map((block) => block.markdown)).join("\n");
        const baseline = await execute(["doc", "export-md", "--id", expected.rootID]);
        verificationCalls++;
        assert.equal(baseline.payload.ok, true, "Independent document export failed");
        const source = normalize(baseline.payload.data.content);
        for (const term of expected.terms) {
          assert(source.includes(normalize(term)), "Expected fact is not in the independent source");
          assert(normalize(text).includes(normalize(term)), "Retrieved context is missing a required fact");
        }
        for (const context of contexts) {
          for (const block of context.blocks) {
            if (block.continuation) {
              const original = await execute(["block", "get", "--id", block.id]);
              verificationCalls++;
              assert.equal(original.payload.ok, true);
              assert.equal(block.markdown, original.payload.data.kramdown.slice(block.offset, block.offset + block.markdown.length),
                "Clipped excerpt differs from an independent block read");
            }
            const excerpt = normalize(block.markdown);
            if (excerpt) assert(source.includes(excerpt), "Returned excerpt does not match independently exported source");
          }
        }
      }
      verificationMs += performance.now() - t;
    }
    report.cases.push({ name: item.name, passed: true, calls, responseBytes: bytes, verificationCalls,
      taskMs: Math.round(performance.now() - start - verificationMs), verificationMs: Math.round(verificationMs) });
  } catch (error) {
    failed = true;
    report.cases.push({ name: item.name, passed: false, calls, verificationCalls,
      error: error instanceof Error ? error.message : "Unknown failure" });
  }
}
report.passed = !failed;
if (args.includes("--out")) await writeFile(option("--out"), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
process.exitCode = failed ? 1 : 0;
