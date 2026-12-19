import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Command } from "commander";
import { createCli } from "../src/cli.js";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const readmes = readdirSync(root).filter((name) => /^README(?:\.[\w-]+)?\.md$/.test(name));
function markdownFiles(path: string): string[] {
  return readdirSync(path).flatMap((name) => {
    const entry = resolve(path, name);
    return statSync(entry).isDirectory() ? markdownFiles(entry) : entry.endsWith(".md") ? [entry] : [];
  });
}
const docs = [resolve(root, "CONTRIBUTING.md"), resolve(root, "AGENTS.md"), ...readmes.map((name) => resolve(root, name)), ...markdownFiles(resolve(root, "skills/siyuan-cli"))];

describe("bootstrap and documentation contracts", () => {
  it("exposes the factory, executable, build layout, and bundled skill", () => {
    expect(typeof createCli).toBe("function");
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.bin.sy).toBe("dist/index.js");
    expect(pkg.files).toEqual(["dist", "skills", "scripts/install-skill.mjs", "CONTRIBUTING.md", "CHANGELOG.md"]);
    expect(pkg.engines.node).toBe("^22.23.5 || ^24.22.3 || ^26.13.1");
    const tsconfig = JSON.parse(read("tsconfig.json"));
    expect(tsconfig.compilerOptions).toMatchObject({ rootDir: "src", outDir: "dist" });
    expect(tsconfig.include).toEqual(["src/**/*.ts"]);
    expect(read("src/index.ts").startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(existsSync(resolve(root, "scripts/install-skill.mjs"))).toBe(true);
    expect(read("LICENSE")).toContain("MIT License");
  });

  it("resolves every local documentation link, including references and README anchors", () => {
    for (const path of docs) {
      const content = readFileSync(path, "utf8");
      for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
        const target = match[1];
        if (/^[a-z]+:/i.test(target)) continue;
        const [relative, anchor] = target.split("#");
        const destination = relative ? resolve(dirname(path), relative) : path;
        expect(existsSync(destination), `${path}: ${target}`).toBe(true);
        if (anchor && destination.endsWith(".md")) {
          const headings = [...readFileSync(destination, "utf8").matchAll(/^#+ (.+)$/gm)].map((h) =>
            h[1].trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, "").replace(/ /g, "-"));
          expect(headings, `${path}: ${target}`).toContain(anchor);
        }
      }
    }
  });

  it("parses documented shell command examples against the real CLI grammar without executing actions", async () => {
    let checked = 0;
    for (const path of docs) {
      for (const fence of readFileSync(path, "utf8").matchAll(/```bash\n([\s\S]*?)```/g)) {
        for (const line of fence[1].replace(/\\\n/g, " ").split("\n")) {
          if (!line.startsWith("sy ")) continue;
          const command = line.split("<<")[0].trim();
          const tokens = (command.match(/"(?:\\.|[^"])*"|'[^']*'|[^\s]+/g) ?? []).map((token) =>
            /^["']/.test(token) ? token.slice(1, -1) : token);
          const cli = createCli();
          let called = false;
          const stub = (node: Command) => {
            node.exitOverride().configureOutput({ writeOut: () => {}, writeErr: () => {} });
            if (!node.commands.length) node.action(() => { called = true; }).allowExcessArguments(false);
            node.commands.forEach(stub);
          };
          stub(cli);
          await expect(cli.parseAsync(tokens.slice(1), { from: "user" }), `${path}: ${command}`).resolves.toBeDefined();
          expect(called, `${path}: ${command}`).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("ships well-formed behavioral eval cases with unique ids", () => {
    const evals = JSON.parse(read("skills/siyuan-cli/evals/evals.json"));
    expect(evals.skill_name).toBe("siyuan-cli");
    expect(evals.evals.length).toBeGreaterThan(0);
    expect(new Set(evals.evals.map((item: { id: number }) => item.id)).size).toBe(evals.evals.length);
    for (const item of evals.evals) {
      expect(Number.isInteger(item.id)).toBe(true);
      expect(item.prompt.trim().length).toBeGreaterThan(0);
      expect(item.expected_output.trim().length).toBeGreaterThan(0);
      expect(Array.isArray(item.files)).toBe(true);
      for (const path of item.files) expect(existsSync(resolve(root, path))).toBe(true);
    }
  });
});
