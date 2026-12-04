#!/usr/bin/env node
// A targeted publication guard. It complements, rather than replaces, secret scanning.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
const paths = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
const privateName = /(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|credentials\.json|config\.local\.json|.*\.(?:pem|key|p12|pfx))$/i;
const key = /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sk-(?:proj-)?[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[A-Za-z0-9-]{20,}|npm_[A-Za-z0-9]{30,})\b/;
let failures = 0;
const fail = (path, reason) => { failures++; process.stderr.write(`${path}: ${reason}\n`); };
for (const path of paths) {
  if (!existsSync(path)) continue;
  if ((privateName.test(path) && !/\.env(?:\..*)?\.example$/.test(path)) || path.startsWith("docs/internal/")) {
    fail(path, "private artifact is tracked"); continue;
  }
  const body = readFileSync(path);
  if (body.includes(0)) continue;
  for (const [index, line] of body.toString("utf8").split("\n").entries()) {
    if (key.test(line)) fail(`${path}:${index + 1}`, "credential-shaped value (redacted)");
    if (/\/(?:Users|home)\/[^\s/]+\//.test(line)) fail(`${path}:${index + 1}`, "personal absolute path (redacted)");
  }
}
if (failures) process.exitCode = 1;
else process.stdout.write(`Public artifact guard passed (${paths.filter(existsSync).length} tracked files). Git history and author metadata require separate review.\n`);
