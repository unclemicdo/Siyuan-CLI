#!/usr/bin/env node
// Keep repository and installed-package entry points on the same installer.
const args = process.argv.slice(2);
try {
  if (!args.includes("--help") && !args.includes("-h") && !args.some(arg => arg === "--target-dir" || arg.startsWith("--target-dir="))) {
    throw new Error("Missing --target-dir; pass a concrete agent skill root");
  }
  const { createCli } = await import("../dist/cli.js");
  await createCli().parseAsync(["skill", "install", ...args], { from: "user" });
} catch (error) {
  process.stderr.write(`${error.code === "ERR_MODULE_NOT_FOUND" ? "Run npm run build before installing the skill" : error.message}\n`);
  process.exitCode = 1;
}
