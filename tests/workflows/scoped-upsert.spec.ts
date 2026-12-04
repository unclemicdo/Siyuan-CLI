import { afterEach, describe, expect, it, vi } from "vitest";
import { createCli } from "../../src/cli.js";
import { SiyuanClient } from "../../src/core/client.js";
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); process.exitCode = 0; });
function setup() {
  vi.stubEnv("SIYUAN_TOKEN", "fixture-only");
  vi.stubEnv("SIYUAN_BASE_URL", "http://127.0.0.1:6806");
  vi.spyOn(SiyuanClient.prototype, "listNotebooks").mockResolvedValue({ notebooks: [{ id: "other", name: "Other" }, { id: "chosen", name: "Chosen" }] });
  const ids = vi.spyOn(SiyuanClient.prototype, "getIDsByHPath").mockImplementation(async ({ notebook }) => notebook === "other" ? ["other-document"] : []);
  vi.spyOn(SiyuanClient.prototype, "resolveDocPath").mockResolvedValue({ status: "missing" });
  const sql = vi.spyOn(SiyuanClient.prototype, "querySql").mockImplementation(async stmt => stmt.includes("box = 'chosen'") ? [] : [{ id: "other-document" }]);
  const create = vi.spyOn(SiyuanClient.prototype, "createDoc").mockResolvedValue("created-document");
  const write = vi.fn(() => true);
  return { ids, sql, create, write };
}
describe("notebook-scoped path writes", () => {
  it("does not reuse another notebook's identically named document", async () => {
    const { ids, create, write } = setup();
    await createCli({ write }).parseAsync(["workflow", "doc-upsert", "--notebook", "chosen", "--path", "/Same", "--json"], { from: "user" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ notebook: "chosen", path: "/Same" }));
    expect(ids.mock.calls.every(([arg]) => arg.notebook === "chosen")).toBe(true);
    expect(JSON.parse(write.mock.calls[0][0]).data.docId).toBe("created-document");
  });
  it("normalizes a notebook-qualified path before creating it", async () => {
    const { create, write } = setup();
    await createCli({ write }).parseAsync(["workflow", "doc-upsert", "--notebook", "chosen", "--path", "/Chosen/Same", "--json"], { from: "user" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ notebook: "chosen", path: "/Same" }));
  });
  it("rejects a qualified path naming a different notebook before mutation", async () => {
    const { create, write } = setup();
    await createCli({ write }).parseAsync(["workflow", "doc-upsert", "--notebook", "chosen", "--path", "/Other/Same", "--json"], { from: "user" });
    expect(create).not.toHaveBeenCalled();
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: false, error: { code: "VALIDATION_INVALID_OPTION" } });
  });
  it("keeps qualified-path SQL fallback within the named notebook", async () => {
    const { sql, write } = setup();
    await createCli({ write }).parseAsync(["doc", "resolve-path", "--path", "/Chosen/Missing", "--json"], { from: "user" });
    expect(sql.mock.calls.every(([stmt]) => stmt.includes("box = 'chosen'"))).toBe(true);
    expect(JSON.parse(write.mock.calls[0][0]).data).toBeNull();
  });
});
