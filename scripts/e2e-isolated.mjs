#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync, chmodSync, unlinkSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";

const args = process.argv.slice(2);
if (!args.includes("--run")) {
  process.stdout.write("Usage: node scripts/e2e-isolated.mjs --run [--out-dir <directory>]\nCreates a uniquely named temporary notebook, performs real CLI reads/writes, then removes only recorded test resources. Requires authorization for these temporary changes.\n");
  process.exit(args.includes("--help") ? 0 : 1);
}
const runId = `sy-cli-e2e-${Date.now()}-${randomUUID().slice(0, 8)}`;
const outDir = resolve(args.includes("--out-dir") ? args[args.indexOf("--out-dir") + 1] : `docs/internal/live-e2e/${runId}`);
if (existsSync(join(outDir, "owned-resources.json"))) throw new Error("Use a fresh output directory; previous ownership records must be preserved");
mkdirSync(outDir, { recursive: true });
const reportPath = join(outDir, "report.json");
const statePath = join(outDir, "owned-resources.json");
const tracePath = join(outDir, "calls.jsonl");
const report = { runId, startedAt: new Date().toISOString(), kernelVersion: null, checks: [], cleanup: [], calls: 0, plannedChecks: 20 };
const owned = { runId, notebookId: null, notebookName: runId, docs: [], avIds: [], assets: [], managedFiles: [] };
const save = () => { writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n"); writeFileSync(statePath, JSON.stringify(owned, null, 2) + "\n"); };
const newId = () => new Date().toISOString().replace(/\D/g, "").slice(0, 14) + "-" + randomBytes(4).toString("hex").slice(0, 7);
const quote = value => "'" + value.replaceAll("'", "''") + "'";
const text = value => JSON.stringify(value);
function extractId(value) {
  if (typeof value === "string" && /^\d{14}-[a-z0-9]{7}$/.test(value)) return value;
  if (!value || typeof value !== "object") return null;
  if (typeof value.id === "string") return value.id;
  for (const entry of Array.isArray(value) ? value : Object.values(value)) { const id = extractId(entry); if (id) return id; }
  return null;
}
async function call(argv, input, expectFailure = false) {
  report.calls++;
  const started = Date.now();
  const result = await new Promise((resolveResult, reject) => {
    const child = spawn(process.env.SY_BIN || "sy", [...argv, "--json"], { stdio: ["pipe", "pipe", "pipe"] });
    const timer = setTimeout(() => child.kill("SIGTERM"), 25000);
    let stdout = "";
    child.stdout.on("data", chunk => { stdout += chunk; if (stdout.length > 16_000_000) child.kill("SIGTERM"); });
    child.stderr.on("data", () => {});
    child.on("error", error => { clearTimeout(timer); reject(error); });
    child.on("close", code => {
      clearTimeout(timer);
      try { resolveResult({ code, payload: JSON.parse(stdout) }); }
      catch { reject(new Error(`Invalid JSON from ${argv.slice(0, 2).join(" ")}`)); }
    });
    child.stdin.end(input);
  });
  const { appendFileSync } = await import("node:fs");
  appendFileSync(tracePath, JSON.stringify({ argv, exitCode: result.code, ok: result.payload.ok,
    errorCode: result.payload.error?.code ?? null, durationMs: Date.now() - started }) + "\n");
  if (expectFailure) { assert.equal(result.code, 1); assert.equal(result.payload.ok, false); return result.payload; }
  assert.equal(result.code, 0, `${argv.slice(0, 2).join(" ")}: ${result.payload.error?.code}: ${result.payload.error?.message}`);
  assert.equal(result.payload.ok, true);
  return result.payload.data;
}
async function check(name, action) {
  const started = Date.now();
  try { await action(); report.checks.push({ name, passed: true, durationMs: Date.now() - started }); process.stdout.write(`PASS ${name}\n`); }
  catch (error) { report.checks.push({ name, passed: false, error: error.message, durationMs: Date.now() - started }); process.stdout.write(`FAIL ${name}: ${error.message}\n`); }
  save();
}
async function makeDoc(path, markdown = "") {
  assert(owned.notebookId);
  const value = await call(["doc", "create", "--notebook", owned.notebookId, "--path", path], markdown);
  const id = extractId(value); assert(id, "create must return an id"); owned.docs.push(id); save(); return id;
}
const notebookList = value => Array.isArray(value) ? value : value.notebooks;
let baseline;
let alpha, beta, alphaBody, betaBody, longBlock, avId, rowId, keyId;
const marker = `${runId} verification`;
try {
  await check("connect and create isolated notebook", async () => {
    report.kernelVersion = await call(["system", "version"]);
    baseline = notebookList(await call(["notebook", "list"])).map(n => n.id);
    const created = await call(["notebook", "create", "--name", runId]);
    owned.notebookId = created.notebook?.id ?? extractId(created); assert(owned.notebookId); save();
    const deadline = Date.now() + 15000;
    let ready = false;
    while (Date.now() < deadline) {
      const status = await call(["notebook", "status", "--notebook", owned.notebookId]);
      if (status.indexState === "ready") { ready = true; break; }
      await new Promise(done => setTimeout(done, 250));
    }
    assert(ready, "Notebook document metadata did not become ready within 15s");
    const found = notebookList(await call(["notebook", "list"])).find(n => n.id === owned.notebookId);
    assert.equal(found?.name, runId);
  });
  if (!owned.notebookId) throw new Error("No isolated notebook; stopping mutations");
  await check("create documents and round-trip original Unicode Markdown", async () => {
    const source = `# 项目甲\n\n## 延期原因与措施\n\n${marker} 项目甲因接口依赖延期。\n\n已完成接口替换，不能与建议混淆。\n\n## 长文\n\n${"长文连续性🙂验证。".repeat(140)}\n`;
    alpha = await makeDoc("/Alpha", source);
    beta = await makeDoc("/Beta", `# 项目乙\n\n## 延期原因与措施\n\n${marker} 项目乙因人力不足延期。\n\n增加人手只是建议，尚未执行。\n`);
    const exported = await call(["doc", "export-md", "--id", alpha]);
    assert(exported.content.includes("已完成接口替换")); assert(exported.content.includes("🙂"));
    const children = await call(["block", "children", "--id", alpha]);
    alphaBody = children.find(b => b.content?.includes(marker))?.id;
    longBlock = children.find(b => b.content?.includes("长文连续性"))?.id;
    const betaChildren = await call(["block", "children", "--id", beta]);
    betaBody = betaChildren.find(b => b.content?.includes(marker))?.id;
    assert(alphaBody && betaBody && longBlock);
  });
  if (!alpha || !beta || !alphaBody || !betaBody || !longBlock) throw new Error("Seed prerequisite failed; refusing dependent mutations");
  await check("path/id helpers resolve only the newly created notebook", async () => {
    const resolved = await call(["doc", "resolve-path", "--path", `/${runId}/Alpha`]); assert.equal(resolved?.id, alpha);
    const many = await call(["path", "doc-ids", "--path", `/${runId}/Alpha`, `/${runId}/Beta`]); assert(text(many).includes(alpha) && text(many).includes(beta));
    const root = await call(["path", "block-root", "--id", alphaBody]); assert.equal(root.rootId, alpha);
  });
  await check("block append, update, insert, attributes and removal", async () => {
    const inserted = extractId(await call(["block", "append", "--parent-id", alpha], `${runId} mutable`)); assert(inserted);
    await call(["block", "update", "--id", inserted], `${runId} updated`);
    assert((await call(["block", "get", "--id", inserted])).kramdown.includes("updated"));
    const around = extractId(await call(["block", "insert-after", "--previous-id", inserted], `${runId} inserted-after`)); assert(around);
    await call(["attr", "set", "--id", inserted, "--attrs", JSON.stringify({ "custom-sy-e2e": runId })]);
    assert.equal((await call(["attr", "get", "--id", inserted]))["custom-sy-e2e"], runId);
    await call(["block", "remove", "--id", around]); await call(["block", "remove", "--id", inserted]);
    assert(!(await call(["doc", "export-md", "--id", alpha])).content.includes("inserted-after"));
  });
  await check("SQL flush, filtered keyword search and hybrid candidate coverage", async () => {
    await call(["sql", "flush"]);
    const keyword = await call(["search", "block", "--query", runId, "--notebook", owned.notebookId, "--types", "paragraph", "--page-size", "20"]);
    assert(keyword.blocks.some(b => b.id === alphaBody)); assert(keyword.blocks.some(b => b.id === betaBody));
    assert(keyword.blocks.every(b => b.box === owned.notebookId));
    const hybrid = await call(["workflow", "search", "--query", runId, "--notebook", owned.notebookId, "--semantic-timeout", "2", "--page-size", "20"]);
    const roots = new Set(hybrid.results.map(b => b.rootID)); assert(roots.has(alpha) && roots.has(beta));
    assert(hybrid.engines.keyword.ok); assert(hybrid.results.every(b => b.box === owned.notebookId));
  });
  await check("batch context provides two independent project facts with sources", async () => {
    const result = await call(["workflow", "read-context", "--ids", [alphaBody, betaBody].join(",")]);
    assert.equal(result.contexts.length, 2); assert(result.contexts.every(c => c.hPath && !c.uncoveredIds.length));
    const a = text(result.contexts.find(c => c.rootID === alpha)); const b = text(result.contexts.find(c => c.rootID === beta));
    assert(a.includes("接口依赖") && a.includes("已完成接口替换")); assert(b.includes("人力不足") && b.includes("尚未执行"));
  });
  await check("long block continuation reproduces real source exactly", async () => {
    const first = await call(["workflow", "read-context", "--ids", longBlock, "--mode", "block", "--max-chars", "101"]);
    const block = first.contexts[0].blocks[0]; assert(block.continuation);
    const rest = await call(["workflow", "read-context", "--ids", longBlock, "--mode", "block", "--offset", String(block.continuation.offset), "--revision", block.continuation.revision]);
    const original = await call(["block", "get", "--id", longBlock]);
    assert.equal(block.markdown + rest.contexts[0].blocks[0].markdown, original.kramdown);
  });
  await check("a missing block does not discard valid context", async () => {
    const result = await call(["workflow", "read-context", "--ids", `${alphaBody},20000101000000-zzzzzzz`]);
    assert.equal(result.status, "partial"); assert(result.errors.length > 0); assert(result.contexts.some(c => c.matchedIds.includes(alphaBody)));
  });
  await check("document tags round-trip and clear", async () => {
    await call(["tag", "set-doc", "--id", alpha, "--tags", runId]);
    assert((await call(["attr", "get", "--id", alpha])).tags.includes(runId));
    await call(["tag", "set-doc", "--id", alpha, "--clear"]);
    assert(!(await call(["attr", "get", "--id", alpha])).tags?.includes(runId));
  });
  await check("block references and backlinks are observable after flush", async () => {
    await call(["block", "append", "--parent-id", alpha], `Reference ${runId}: ((${beta} "项目乙"))`);
    await call(["sql", "flush"]);
    const backlinks = await call(["ref", "backlinks", "--id", beta]); assert(text(backlinks).includes(alpha));
  });
  await check("create AV display and metadata using documented CLI sequence", async () => {
    avId = await makeDoc("/Database"); owned.avIds.push(avId); save();
    const displayed = await call(["block", "prepend", "--parent-id", avId, "--data-type", "dom"], `<div data-type="NodeAttributeView" data-av-id="${avId}"></div>`);
    const displayId = extractId(displayed); assert(displayId);
    await call(["av", "render", "--id", avId, "--block-id", displayId, "--create-if-not-exist"]);
    await call(["av", "set-name", "--av-id", avId, "--name", runId]);
    const children = await call(["block", "children", "--id", avId]); assert(children.some(b => b.type === "av"));
    await call(["sql", "flush"]);
    let visible = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      if (text(await call(["av", "search", "--keyword", runId])).includes(avId)) { visible = true; break; }
      await new Promise(done => setTimeout(done, 250));
    }
    assert(visible, "New AV name not visible after bounded index wait");
  });
  await check("AV schema, detached rows, cells and removal round-trip", async () => {
    assert(avId); keyId = newId(); rowId = newId();
    await call(["av", "add-key", "--av-id", avId, "--key-id", keyId, "--name", "State", "--type", "text"]);
    assert(text(await call(["av", "keys", "--id", avId])).includes(keyId));
    await call(["av", "add-detached-rows", "--av-id", avId, "--row-ids", rowId, "--content", "Alpha row"]);
    await call(["av", "set-cell", "--av-id", avId, "--key-id", keyId, "--item-id", rowId, "--value", "ready", "--value-type", "text"]);
    assert(text(await call(["av", "render", "--id", avId, "--query", "Alpha"])).includes("ready"));
    await call(["av", "update-key", "--av-id", avId, "--key-id", keyId, "--name", "Status"]);
    assert(text(await call(["av", "keys", "--id", avId])).includes("Status"));
    await call(["av", "remove-blocks", "--av-id", avId, "--src-ids", rowId]);
    await call(["av", "remove-key", "--av-id", avId, "--key-id", keyId, "--force"]);
    assert(!text(await call(["av", "keys", "--id", avId])).includes(keyId));
  });
  await check("upsert and batch partial failure preserve earlier successes", async () => {
    const result = await call(["workflow", "doc-upsert", "--notebook", owned.notebookId, "--path", `/${runId}/Gamma`], "first append");
    const gamma = result.docId; assert(gamma); owned.docs.push(gamma); save();
    const second = await call(["workflow", "doc-upsert", "--notebook", owned.notebookId, "--path", `/${runId}/Gamma`], "second append"); assert.equal(second.docId, gamma); assert.equal(second.created, false);
    const operations = [{ op: "append", payload: { parentID: gamma, data: "batch first", dataType: "markdown" } }, { op: "update", payload: { id: "invalid-id", data: "never written", dataType: "markdown" } }];
    const batch = await call(["workflow", "block-batch", "--operations", JSON.stringify(operations)]);
    assert.equal(batch.results[0].ok, true); assert.equal(batch.results[1].ok, false);
    const content = (await call(["doc", "export-md", "--id", gamma])).content;
    assert(content.includes("first append") && content.includes("second append") && content.includes("batch first"));
  });
  await check("real cleanup failure leaves exactly one successful append", async () => {
    const dir = join(outDir, "locked-input"); mkdirSync(dir); const file = join(dir, "input.md");
    const phrase = `${runId} cleanup-proof`;
    writeFileSync(file, phrase); chmodSync(dir, 0o555);
    try {
      const failure = await call(["block", "append", "--parent-id", alpha, "--data-file", file, "--cleanup-input-file"], undefined, true);
      assert.equal(failure.error.code, "VALIDATION_FILE_DELETE_FAILED");
      const content = (await call(["doc", "export-md", "--id", alpha])).content;
      assert.equal(content.split(phrase).length - 1, 1);
    } finally { chmodSync(dir, 0o755); if (existsSync(file)) unlinkSync(file); }
  });
  await check("managed files and raw Sprig rendering use real CLI paths", async () => {
    const name = `${runId}.md`; owned.managedFiles.push(name); save();
    await call(["file", "put-report", "--name", name], marker);
    assert(text(await call(["file", "get", "--scope", "report", "--name", name])).includes(marker));
    const rendered = await call(["template", "render-sprig"], 'Hello {{ "world" | upper }}'); assert(text(rendered).includes("WORLD"));
  });
  await check("upload unique asset and export document-referenced resources", async () => {
    const file = join(outDir, `${runId}.txt`); writeFileSync(file, marker);
    const uploaded = await call(["asset", "upload", "--file", file, "--upload-name", `${runId}.txt`]);
    const path = Object.values(uploaded.succMap ?? {})[0]?.replace(/^\//, ""); assert(path?.startsWith("assets/") && path.includes(runId));
    owned.assets.push(path); save();
    await call(["block", "append", "--parent-id", alpha], `[test asset](${path})`);
    await call(["sql", "flush"]);
    const exported = await call(["export", "resources", "--id", alpha, "--name", runId]); assert(exported);
  });
  await check("rename and move a document within the isolated notebook", async () => {
    const destination = await makeDoc("/Destination");
    await call(["doc", "rename", "--id", beta, "--title", "BetaRenamed"]);
    await call(["doc", "move", "--from-id", beta, "--to-id", destination]); await call(["sql", "flush"]);
    const resolved = await call(["doc", "resolve-path", "--path", `/${runId}/Destination/BetaRenamed`]); assert.equal(resolved?.id, beta);
  });
  await check("read-only SQL report sees only the isolated notebook documents", async () => {
    await call(["sql", "flush"]);
    const result = await call(["workflow", "sql-report", "--stmt", `SELECT id FROM blocks WHERE box = ${quote(owned.notebookId)} AND type = 'd'`]);
    assert(result.rowCount >= 4); assert(result.rows.every(r => owned.docs.includes(r.id)));
  });
  await check("semantic-only retrieval observes the newly indexed fixture", async () => {
    const deadline = Date.now() + 20000;
    let found = false;
    for (let attempt = 0; attempt < 4 && Date.now() < deadline; attempt++) {
      const result = await call(["embedding", "search", "--query", "项目因接口依赖延期，接口替换措施已经完成", "--notebook", owned.notebookId, "--page-size", "15"]);
      if (result.blocks.some(b => b.rootID === alpha && b.id === alphaBody)) { found = true; break; }
      await new Promise(resolveWait => setTimeout(resolveWait, 1000));
    }
    assert(found, "New notebook semantic evidence unavailable within bounded index wait; no index configuration was changed");
  });
  await check("close and reopen only the test notebook", async () => {
    await call(["notebook", "close", "--notebook", owned.notebookId]); await call(["notebook", "open", "--notebook", owned.notebookId]);
    let visible = false;
    for (let attempt = 0; attempt < 15; attempt++) {
      const status = await call(["notebook", "status", "--notebook", owned.notebookId]);
      if (status.indexState === "ready" && (await call(["doc", "export-md", "--id", alpha])).content.includes(marker)) { visible = true; break; }
      await new Promise(done => setTimeout(done, 250));
    }
    assert(visible, "Notebook/document not visible after bounded reopen wait");
  });
} catch (error) {
  report.checks.push({ name: "setup dependency", passed: false, error: error.message });
} finally {
  async function clean(name, action) {
    try { await action(); report.cleanup.push({ name, passed: true }); process.stdout.write(`CLEAN ${name}\n`); }
    catch (error) { report.cleanup.push({ name, passed: false, error: error.message }); process.stdout.write(`CLEANUP FAIL ${name}: ${error.message}\n`); }
    save();
  }
  for (const name of owned.managedFiles) await clean("managed report", async () => {
    assert(name.startsWith(runId)); await call(["file", "remove", "--scope", "report", "--name", name, "--force"]);
  });
  if (owned.notebookId) await clean("exact owned notebook", async () => {
    const current = notebookList(await call(["notebook", "list"]));
    const match = current.find(n => n.id === owned.notebookId); assert.equal(match?.name, runId, "ownership check refused notebook deletion");
    await call(["notebook", "remove", "--notebook", owned.notebookId, "--force"]); await call(["sql", "flush"]);
    const after = notebookList(await call(["notebook", "list"])).map(n => n.id);
    assert(!after.includes(owned.notebookId)); assert(baseline.every(id => after.includes(id)));
  });
  for (const id of owned.avIds) await clean("exact owned AV metadata", async () => {
    assert(owned.docs.includes(id)); await call(["av", "remove-unused", "--id", id, "--force"]);
  });
  for (const path of owned.assets) await clean("exact owned uploaded asset", async () => {
    assert(path.startsWith("assets/") && path.includes(runId));
    const refs = await call(["sql", "query", "--stmt", `SELECT id FROM blocks WHERE markdown LIKE ${quote('%' + path + '%')} LIMIT 1`]); assert.equal(refs.length, 0, "Asset still referenced; refusing cleanup");
    await call(["asset", "remove-unused", "--path", path, "--force"]);
  });
  report.notRun = Math.max(0, report.plannedChecks - report.checks.filter(c => c.name !== "setup dependency").length);
  report.finishedAt = new Date().toISOString();
  report.passed = report.checks.length > 0 && report.checks.every(c => c.passed) && report.notRun === 0 && report.cleanup.every(c => c.passed);
  save(); process.stdout.write(`Report: ${reportPath}\n`);
  process.exitCode = report.passed ? 0 : 1;
}
