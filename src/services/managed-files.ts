import { constants } from "node:fs";
import { link, lstat, mkdir, open, readdir, realpath, rename, unlink, type FileHandle } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { SiyuanCliError } from "../core/errors.js";
import { getManagedRoot, getTempRoot } from "./managed-paths.js";
import { assertSafeManagedFileName } from "./file-safety.js";

const noFollow = constants.O_NOFOLLOW ?? 0;
const uid = process.getuid?.();
const unsafe = () => new SiyuanCliError("FILE_UNSAFE_PATH", "Managed storage requires owned directories and regular files without symbolic or hard links");
const code = (error: unknown) => (error as NodeJS.ErrnoException)?.code;

async function privateDirectory(path: string): Promise<void> {
  try { await mkdir(path, { mode: 0o700 }); }
  catch (error) { if (code(error) !== "EEXIST") throw error; }
  if ((await lstat(path)).isSymbolicLink()) throw unsafe();
  let handle: FileHandle | undefined;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | noFollow);
    const info = await handle.stat();
    if (!info.isDirectory() || (uid !== undefined && info.uid !== uid)) throw unsafe();
    await handle.chmod(0o700);
  } catch (error) { if (code(error) === "ELOOP" || code(error) === "ENOTDIR") throw unsafe(); throw error; }
  finally { await handle?.close(); }
}

// Trust only canonical, non-writable ancestors (or OS sticky temporary directories).
// Private owned roots exclude other users from racing the child directory entries.
// This is not a sandbox against a malicious process running as the same user.
async function directory(path: string): Promise<string> {
  const wanted = resolve(path);
  const roots = [
    { path: resolve(getManagedRoot()), scopes: ["cache", "exports", "reports", "tmp"] },
    { path: resolve(getTempRoot()), scopes: ["cache", "staging", "tmp"] }
  ];
  const root = roots.find(r => r.scopes.some(scope => join(r.path, scope) === wanted));
  if (!root) throw unsafe();
  await mkdir(dirname(root.path), { recursive: true, mode: 0o700 });
  let ancestor = await realpath(dirname(root.path));
  const base = ancestor;
  while (true) {
    const info = await lstat(ancestor);
    if ((uid !== undefined && info.uid !== uid && info.uid !== 0) ||
        ((info.mode & 0o022) !== 0 && (info.mode & 0o1000) === 0)) throw unsafe();
    const parent = dirname(ancestor);
    if (parent === ancestor) break;
    ancestor = parent;
  }
  const canonicalRoot = join(base, basename(root.path));
  await privateDirectory(canonicalRoot);
  const scope = join(canonicalRoot, basename(wanted));
  await privateDirectory(scope);
  return scope;
}

async function location(path: string): Promise<string> {
  const name = assertSafeManagedFileName(basename(path));
  return join(await directory(dirname(path)), name);
}

async function existing(path: string) {
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.nlink !== 1 || (uid !== undefined && info.uid !== uid)) throw unsafe();
    return info;
  } catch (error) { if (code(error) === "ENOENT") return null; throw error; }
}

function fileError(error: unknown): never {
  if (error instanceof SiyuanCliError) throw error;
  if (code(error) === "ELOOP") throw unsafe();
  if (code(error) === "ENOENT") throw new SiyuanCliError("FILE_NOT_FOUND", "Managed file not found");
  throw new SiyuanCliError("FILE_IO_ERROR", "Managed file operation failed", { code: code(error) ?? "UNKNOWN" });
}

export function createManagedFileApi() {
  return {
    async put(input: { path: string; content: string; overwrite?: boolean }) {
      let temp: string | undefined;
      try {
        const path = await location(input.path);
        const prior = await existing(path);
        if (prior && !input.overwrite) throw new SiyuanCliError("FILE_EXISTS", "Managed file already exists", { path: input.path });
        temp = join(dirname(path), `.write-${randomUUID()}`);
        const handle = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | noFollow, 0o600);
        try { await handle.writeFile(input.content, "utf8"); await handle.sync(); }
        finally { await handle.close(); }
        try {
          if (input.overwrite) {
            await existing(path); // Reject any replaced link; rename never writes through it.
            await rename(temp, path);
          } else {
            await link(temp, path); // Atomic publication that cannot clobber another writer.
          }
        } catch (error) {
          if (code(error) === "EEXIST") throw new SiyuanCliError("FILE_EXISTS", "Managed file already exists", { path: input.path });
          throw error;
        }
        return { path: input.path, bytes: Buffer.byteLength(input.content, "utf8"), overwritten: prior !== null };
      } catch (error) { return fileError(error); }
      finally { if (temp) await unlink(temp).catch(error => { if (code(error) !== "ENOENT") throw error; }); }
    },
    async get(input: string) {
      let handle: FileHandle | undefined;
      try {
        const path = await location(input);
        if (!await existing(path)) throw new SiyuanCliError("FILE_NOT_FOUND", "Managed file not found");
        handle = await open(path, constants.O_RDONLY | noFollow | constants.O_NONBLOCK);
        const info = await handle.stat();
        if (!info.isFile() || info.nlink !== 1 || (uid !== undefined && info.uid !== uid)) throw unsafe();
        return { path: input, content: await handle.readFile("utf8") };
      } catch (error) { return fileError(error); }
      finally { await handle?.close(); }
    },
    async list(input: string) {
      try {
        const path = await directory(input);
        const results = [];
        for (const entry of await readdir(path, { withFileTypes: true })) {
          if (!entry.isFile() || entry.name.startsWith(".write-")) continue;
          const info = await existing(join(path, entry.name));
          if (info) results.push({ name: entry.name, path: join(input, entry.name), size: info.size, modifiedAt: info.mtime.toISOString() });
        }
        return results.sort((a, b) => a.name.localeCompare(b.name));
      } catch (error) { return fileError(error); }
    },
    async remove(input: { path: string; force: boolean }) {
      try {
        const path = await location(input.path);
        if (!await existing(path)) throw new SiyuanCliError("FILE_NOT_FOUND", "Managed file not found");
        await unlink(path); // Unlink never follows a final-component symbolic link.
        return { removed: true, path: input.path, force: true };
      } catch (error) { return fileError(error); }
    }
  };
}
