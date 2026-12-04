import { afterEach, describe, expect, it, vi } from "vitest";
import type { AxiosInstance } from "axios";
import { createCli } from "../../src/cli.js";
import { SiyuanClient } from "../../src/core/client.js";
afterEach(() => { vi.restoreAllMocks(); process.exitCode = 0; });
const id = "20260101000000-0000001";
describe("explicit scoped cleanup", () => {
  it.each(["notebook", "av", "asset"])("requires force and forwards only the selected %s target", async (kind) => {
    const remove = vi.fn(async () => null);
    const write = vi.fn(() => true);
    const cli = createCli({ notebookApi: { remove }, avApi: { removeUnused: remove }, assetApi: { removeUnused: remove }, write });
    const args = kind === "notebook" ? ["notebook", "remove", "--notebook", id] : kind === "av" ? ["av", "remove-unused", "--id", id] : ["asset", "remove-unused", "--path", "assets/owned-test.txt"];
    await cli.parseAsync([...args, "--json"], { from: "user" });
    expect(remove).not.toHaveBeenCalled();
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: false, error: { code: "VALIDATION_MISSING_OPTION" } });
    process.exitCode = 0;
    await cli.parseAsync([...args, "--force", "--json"], { from: "user" });
    expect(remove).toHaveBeenCalledExactlyOnceWith(kind === "asset" ? "assets/owned-test.txt" : id);
  });
  it.each(["/assets/file.txt", "assets/../config.json", "assets/%2e%2e/config.json", "assets/%252e%252e/config.json", "assets/", "assets/file.txt?x=1"])("rejects unsafe or non-file asset paths: %s", async (path) => {
    const removeUnused = vi.fn(async () => null); const write = vi.fn(() => true);
    await createCli({ assetApi: { removeUnused }, write }).parseAsync(["asset", "remove-unused", "--path", path, "--force", "--json"], { from: "user" });
    expect(removeUnused).not.toHaveBeenCalled();
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: false, error: { code: "VALIDATION_INVALID_OPTION" } });
  });
  it("maps cleanup commands to individual kernel endpoints, never global sweeps", async () => {
    const post = vi.fn(async () => ({ data: { code: 0, msg: "", data: null } }));
    const client = new SiyuanClient({ post } as unknown as AxiosInstance);
    await client.removeNotebook(id); await client.removeUnusedAttributeView(id); await client.removeUnusedAsset("assets/owned.txt");
    expect(post.mock.calls.map(([endpoint, body]) => [endpoint, body])).toEqual([
      ["/api/notebook/removeNotebook", { notebook: id }], ["/api/av/removeUnusedAttributeView", { id }], ["/api/asset/removeUnusedAsset", { path: "assets/owned.txt" }]
    ]);
  });
  it("exposes notebook readiness without exposing configuration values", async () => {
    const post = vi.fn(async () => ({ data: { code: 0, msg: "", data: { box: id, name: "Fixture", conf: { privateField: "fixture-only" }, documentCapabilities: { indexState: "ready" } } } }));
    const client = new SiyuanClient({ post } as unknown as AxiosInstance);
    expect(await client.notebookStatus(id)).toEqual({ id, name: "Fixture", indexState: "ready" });
  });
});
