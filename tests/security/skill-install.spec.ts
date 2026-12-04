import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cpSync, renameSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { installBundledSkill } from "../../src/services/skill-install.js";
vi.mock("node:fs", { spy: true });
let root: string, source: string, targetDir: string, target: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "sy-install-security-"));
  source = join(root, "source"); targetDir = join(root, "skills"); target = join(targetDir, "siyuan-cli");
  mkdirSync(source); writeFileSync(join(source, "SKILL.md"), "synthetic new skill");
  mkdirSync(target, { recursive: true }); writeFileSync(join(target, "old.md"), "preserve me");
});
afterEach(() => { vi.restoreAllMocks(); rmSync(root, { recursive: true, force: true }); });
const oldSurvives = () => expect(readFileSync(join(target, "old.md"), "utf8")).toBe("preserve me");
describe("skill replacement safety", () => {
  it("validates mode before deleting or replacing anything", () => {
    expect(() => installBundledSkill({ sourceDir: source, targetDir, mode: "invalid", force: true })).toThrowError(expect.objectContaining({ code: "SKILL_INVALID_MODE" })); oldSurvives();
  });
  it("requires force and preserves the old installation", () => {
    expect(() => installBundledSkill({ sourceDir: source, targetDir, mode: "copy" })).toThrowError(expect.objectContaining({ code: "SKILL_EXISTS" })); oldSurvives();
  });
  it("rejects overlapping source and target before mutation", () => {
    expect(() => installBundledSkill({ sourceDir: target, targetDir, force: true })).toThrowError(expect.objectContaining({ code: "SKILL_UNSAFE_TARGET" })); oldSurvives();
    expect(() => installBundledSkill({ sourceDir: source, targetDir: join(source, "nested"), mode: "copy" })).toThrowError(expect.objectContaining({ code: "SKILL_UNSAFE_TARGET" }));
    expect(existsSync(join(source, "nested"))).toBe(false);
  });
  it("stages and replaces both copy and link installations", () => {
    installBundledSkill({ sourceDir: source, targetDir, mode: "copy", force: true });
    expect(readFileSync(join(target, "SKILL.md"), "utf8")).toBe("synthetic new skill");
    installBundledSkill({ sourceDir: source, targetDir, mode: "link", force: true });
    expect(lstatSync(target).isSymbolicLink()).toBe(true);
    expect(readFileSync(join(source, "SKILL.md"), "utf8")).toBe("synthetic new skill");
    expect(readdirSync(targetDir)).toEqual(["siyuan-cli"]);
  });
  it("preserves the old installation if copy preparation fails", () => {
    vi.mocked(cpSync).mockImplementationOnce(() => { throw Object.assign(new Error("synthetic IO failure"), { code: "EACCES" }); });
    expect(() => installBundledSkill({ sourceDir: source, targetDir, mode: "copy", force: true })).toThrow();
    oldSurvives();
    expect(readdirSync(targetDir)).toEqual(["siyuan-cli"]);
  });
  it("restores the old installation if publishing the staged replacement fails", async () => {
    const original = (await vi.importActual<typeof import("node:fs")>("node:fs")).renameSync;
    let calls = 0;
    vi.mocked(renameSync).mockImplementation((from, to) => {
      calls++;
      if (calls === 2) throw new Error("synthetic publish failure");
      return original(from, to);
    });
    expect(() => installBundledSkill({ sourceDir: source, targetDir, mode: "copy", force: true })).toThrow("synthetic publish failure");
    oldSurvives();
    expect(readdirSync(targetDir)).toEqual(["siyuan-cli"]);
  });
  it("does not bypass an existing installation lock", () => {
    mkdirSync(join(targetDir, ".siyuan-cli-install-lock"));
    expect(() => installBundledSkill({ sourceDir: source, targetDir, force: true })).toThrowError(expect.objectContaining({ code: "SKILL_INSTALL_BUSY" }));
    oldSurvives();
  });

});
