import { afterEach, describe, expect, it, vi } from "vitest";
import type { AxiosInstance } from "axios";
import { createCli } from "../../src/cli.js";
import { SiyuanClient } from "../../src/core/client.js";
import { SiyuanCliError } from "../../src/core/errors.js";
afterEach(() => { vi.restoreAllMocks(); process.exitCode = 0; });
describe("read-only workspace commands", () => {
  it("returns current identity and registered paths in separate JSON envelopes", async () => {
    const write = vi.fn(() => true);
    const info = vi.fn(async () => ({ workspaceDir: "/server/notes", siyuanVer: "3.8.10", extra: "not exposed" }));
    const list = vi.fn(async () => [{ path: "/server/notes", closed: false }, { path: "/server/archive", closed: true }]);
    const cli = createCli({ workspaceApi: { info, list }, write });
    await cli.parseAsync(["workspace", "info", "--json"], { from: "user" });
    expect(info).toHaveBeenCalledTimes(1); expect(list).not.toHaveBeenCalled();
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: true, command: "workspace.info", data: { workspaceDir: "/server/notes", siyuanVer: "3.8.10" } });
    expect(JSON.parse(write.mock.calls[0][0]).data).not.toHaveProperty("extra");
    await cli.parseAsync(["workspace", "list", "--json"], { from: "user" });
    expect(info).toHaveBeenCalledTimes(1); expect(list).toHaveBeenCalledTimes(1);
    expect(JSON.parse(write.mock.calls[1][0])).toMatchObject({ ok: true, command: "workspace.list", data: [{ path: "/server/notes", closed: false }, { path: "/server/archive", closed: true }] });
    expect(cli.commands.find(c => c.name() === "workspace")?.commands.map(c => c.name())).toEqual(["info", "list"]);
  });
  it("accepts an empty registered-path list without inventing an active workspace", async () => {
    const write = vi.fn(() => true);
    await createCli({ workspaceApi: { list: async () => null }, write }).parseAsync(["workspace", "list", "--json"], { from: "user" });
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: true, command: "workspace.list", data: [] });
  });
  it.each([
    ["info", { siyuanVer: "3.8.10" }], ["info", { workspaceDir: "", siyuanVer: "3.8.10" }],
    ["list", { path: "/server/notes" }], ["list", [{ path: "/server/notes", closed: "false" }]], ["list", undefined]
  ])("rejects invalid %s identity data", async (name, value) => {
    const write = vi.fn(() => true);
    await createCli({ workspaceApi: { info: async () => value, list: async () => value }, write }).parseAsync(["workspace", String(name), "--json"], { from: "user" });
    expect(process.exitCode).toBe(1);
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: false, error: { code: "API_INVALID_RESPONSE" } });
  });
  it("preserves API failure without retrying or changing workspace", async () => {
    const info = vi.fn(async () => { throw new SiyuanCliError("API_NETWORK_ERROR", "unreachable"); }); const write = vi.fn(() => true);
    await createCli({ workspaceApi: { info }, write }).parseAsync(["workspace", "info", "--json"], { from: "user" });
    expect(info).toHaveBeenCalledTimes(1);
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: false, error: { code: "API_NETWORK_ERROR" } });
  });
  it("uses only the two read endpoints", async () => {
    const post = vi.fn(async () => ({ data: { code: 0, msg: "", data: null } }));
    const client = new SiyuanClient({ post } as unknown as AxiosInstance);
    await client.getWorkspaceInfo(); await client.getWorkspaces();
    expect(post.mock.calls).toEqual([["/api/system/getWorkspaceInfo", {}], ["/api/system/getWorkspaces", {}]]);
  });
});
