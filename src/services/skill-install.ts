import { accessSync, constants, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, rmdirSync, symlinkSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { SiyuanCliError } from "../core/errors.js";

const exists = (path: string) => { try { lstatSync(path); return true; } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return false; throw error; } };
const contains = (parent: string, child: string) => { const part = relative(parent, child); return !part || (part !== ".." && !part.startsWith(`..${sep}`) && !isAbsolute(part)); };
function canonical(path: string): string {
  if (existsSync(path)) return realpathSync(path);
  return join(canonical(dirname(path)), path.slice(dirname(path).length + 1));
}

export function installBundledSkill(input: { sourceDir: string; targetDir: string; mode?: string; force?: boolean }) {
  const mode = input.mode ?? "link";
  if (!["link", "symlink", "copy"].includes(mode)) throw new SiyuanCliError("SKILL_INVALID_MODE", "Use install mode link, symlink, or copy");
  if (!existsSync(input.sourceDir)) throw new SiyuanCliError("SKILL_SOURCE_MISSING", "Bundled skill directory not found");
  const source = realpathSync(input.sourceDir);
  if (!lstatSync(source).isDirectory()) throw new SiyuanCliError("SKILL_SOURCE_MISSING", "Bundled skill source must be a directory");
  accessSync(source, constants.R_OK | constants.X_OK);
  const targetDir = canonical(resolve(input.targetDir));
  const target = join(targetDir, "siyuan-cli");
  if (contains(source, target) || contains(target, source)) throw new SiyuanCliError("SKILL_UNSAFE_TARGET", "Skill source and installation target must not overlap");
  if (exists(target) && !input.force) throw new SiyuanCliError("SKILL_EXISTS", "Target already exists; use --force only to replace the intended installation");
  mkdirSync(targetDir, { recursive: true });
  const lock = join(targetDir, ".siyuan-cli-install-lock");
  try { mkdirSync(lock, { mode: 0o700 }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new SiyuanCliError("SKILL_INSTALL_BUSY", "Installation lock exists; wait for the installer or inspect an interrupted installation");
    throw error;
  }
  let work: string;
  try { work = mkdtempSync(join(targetDir, ".sy-install-")); }
  catch (error) { rmdirSync(lock); throw error; }
  const staged = join(work, "new");
  const backup = join(work, "previous");
  let preserveBackup = false;
  try {
    if (mode === "copy") cpSync(source, staged, { recursive: true });
    else symlinkSync(source, staged, "dir");
    // Finish preparing before moving an existing installation out of the way.
    if (exists(target)) {
      if (!input.force) throw new SiyuanCliError("SKILL_EXISTS", "Target was created by another installer");
      renameSync(target, backup);
    }
    try { renameSync(staged, target); }
    catch (error) {
      if (exists(backup)) {
        try { renameSync(backup, target); }
        catch { preserveBackup = true; throw new SiyuanCliError("SKILL_INSTALL_ROLLBACK_FAILED", "Previous installation preserved for recovery", { backupPath: backup }); }
      }
      throw error;
    }
    return { mode: mode === "copy" ? "copy" : "link", targetPath: target, sourceDir: source };
  } finally {
    try { if (!preserveBackup) rmSync(work, { recursive: true, force: true }); }
    finally { rmdirSync(lock); }
  }
}
