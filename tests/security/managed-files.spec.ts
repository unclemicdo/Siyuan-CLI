import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, writeFile, readFile, symlink, link, lstat, readdir, rm, open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createManagedFileApi } from "../../src/services/managed-files.js";
import { resolveManagedPath } from "../../src/services/managed-paths.js";
let root: string;
const api = createManagedFileApi();
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "sy-file-security-"));
  vi.stubEnv("XDG_CACHE_HOME", join(root, "xdg"));
});
afterEach(async () => { vi.unstubAllEnvs(); await rm(root, { recursive: true, force: true }); });
const path = () => resolveManagedPath("cache", "note.md");
const unsafe = { code: "FILE_UNSAFE_PATH" };

describe("managed storage security", () => {
  it("round-trips, atomically replaces, lists and removes private content", async () => {
    const first = await api.put({ path: path(), content: "original" });
    expect(first.overwritten).toBe(false);
    expect((await lstat(path())).mode & 0o777).toBe(0o600);
    expect((await lstat(dirname(path()))).mode & 0o777).toBe(0o700);
    expect((await lstat(dirname(dirname(path())))).mode & 0o777).toBe(0o700);
    const old = await open(path(), "r");
    try {
      expect((await api.put({ path: path(), content: "新内容🙂", overwrite: true })).overwritten).toBe(true);
      expect(await old.readFile("utf8")).toBe("original");
    } finally { await old.close(); }
    expect((await api.get(path())).content).toBe("新内容🙂");
    expect((await api.list(dirname(path()))).map(x => x.name)).toEqual(["note.md"]);
    await api.remove({ path: path(), force: true });
    await expect(api.get(path())).rejects.toMatchObject({ code: "FILE_NOT_FOUND" });
  });
  it("never clobbers an existing file or a concurrent winner without overwrite", async () => {
    const writes = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => api.put({ path: path(), content: `writer-${i}` })));
    expect(writes.filter(r => r.status === "fulfilled")).toHaveLength(1);
    for (const result of writes) if (result.status === "rejected") expect(result.reason.code).toBe("FILE_EXISTS");
    const original = (await api.get(path())).content;
    await expect(api.put({ path: path(), content: "clobber" })).rejects.toMatchObject({ code: "FILE_EXISTS" });
    expect((await api.get(path())).content).toBe(original);
    expect(await readdir(dirname(path()))).toEqual(["note.md"]);
  });
  it.each(["symlink", "hardlink"])("rejects a %s for read, overwrite and removal", async kind => {
    await mkdir(dirname(path()), { recursive: true });
    const outside = join(root, "outside.txt"); await writeFile(outside, "sentinel");
    if (kind === "symlink") await symlink(outside, path()); else await link(outside, path());
    await expect(api.get(path())).rejects.toMatchObject(unsafe);
    await expect(api.put({ path: path(), content: "clobber", overwrite: true })).rejects.toMatchObject(unsafe);
    await expect(api.remove({ path: path(), force: true })).rejects.toMatchObject(unsafe);
    expect(await readFile(outside, "utf8")).toBe("sentinel");
  });
  it.each(["root", "scope"])("rejects a symbolic %s directory without accessing its target", async kind => {
    const outside = join(root, "outside"); await mkdir(outside);
    const target = kind === "root" ? dirname(dirname(path())) : dirname(path());
    await mkdir(dirname(target), { recursive: true }); await symlink(outside, target);
    await expect(api.put({ path: path(), content: "clobber" })).rejects.toMatchObject(unsafe);
    await expect(api.list(dirname(path()))).rejects.toMatchObject(unsafe);
    expect(await readdir(outside)).toEqual([]);
  });
  it("refuses paths outside the managed scopes", async () => {
    await expect(api.put({ path: join(root, "outside.md"), content: "no" })).rejects.toMatchObject(unsafe);
  });
});
