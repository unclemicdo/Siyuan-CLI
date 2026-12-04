import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
describe("JSON executable errors", () => {
  it.each([
    ["workflow", "search", "--query", "x", "--unknown", "--json"],
    ["workflow", "search", "--json"],
    ["no-such-command", "--json"],
    ["doc", "create", "--notebook", "nb", "--path", "/x", "--markdown-file", "/nonexistent/sy-cli-input", "--json"]
  ])("returns structured failure for %j", (...args) => {
    const result = spawnSync(process.execPath, ["--import", "tsx", "src/index.ts", ...args], { encoding: "utf8", timeout: 5000 });
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, error: { code: expect.stringMatching(/^VALIDATION_/) } });
    expect(result.stderr).not.toContain("error:");
  });
  it("retains help success with --json", () => {
    const result = spawnSync(process.execPath, ["--import", "tsx", "src/index.ts", "workflow", "search", "--help", "--json"], { encoding: "utf8", timeout: 5000 });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Usage:");
  });
});
