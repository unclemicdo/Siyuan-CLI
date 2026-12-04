import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createCli } from "../../src/cli.js";
afterEach(() => { vi.unstubAllEnvs(); process.exitCode = 0; });
describe("embedding key inputs", () => {
  it.each(["file", "environment"])("accepts a %s key without exposing it in output", async kind => {
    const root = mkdtempSync(join(tmpdir(), "sy-key-test-"));
    const file = join(root, "key.txt"); const key = "synthetic-sensitive-key";
    const write = vi.fn(() => true); const setAI = vi.fn(async () => ({}));
    const cli = createCli({ write, embeddingApi: { getConf: async () => ({ conf: { ai: { embedding: { enabled: true, apiKey: "previous" } } } }), setAI } });
    try {
      writeFileSync(file, key + "\n", { mode: 0o600 });
      if (kind === "environment") vi.stubEnv("SIYUAN_EMBEDDING_API_KEY", key);
      await cli.parseAsync(["embedding", "set", ...(kind === "file" ? ["--api-key-file", file] : []), "--json"], { from: "user" });
      expect(setAI).toHaveBeenCalledWith(expect.objectContaining({ embedding: expect.objectContaining({ apiKey: key }) }));
      expect(write.mock.calls.map(c => c[0]).join("")).not.toContain(key);
      expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: true, data: { apiKeySet: true } });
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
  it("rejects conflicting key inputs before reading or writing configuration", async () => {
    const getConf = vi.fn(); const write = vi.fn(() => true);
    await createCli({ write, embeddingApi: { getConf } }).parseAsync(["embedding", "set", "--api-key", "local", "--api-key-file", "/nonexistent", "--json"], { from: "user" });
    expect(getConf).not.toHaveBeenCalled(); expect(JSON.parse(write.mock.calls[0][0]).error.code).toBe("VALIDATION_CONFLICTING_OPTIONS");
  });
});
