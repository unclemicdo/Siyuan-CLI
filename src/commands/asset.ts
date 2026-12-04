import { Command } from "commander";
import { SiyuanCliError } from "../core/errors.js";
import { formatFailure, formatSuccess } from "../core/output.js";

export interface AssetApi {
  removeUnused: (path: string) => Promise<unknown>;
  upload: (input: { filePath: string; uploadName?: string }) => Promise<unknown>;
}

export interface AssetCommandDeps {
  assetApi: AssetApi;
  write: (value: string) => boolean;
}

export function registerAssetCommands(
  program: Command,
  deps: AssetCommandDeps
): void {
  const asset = program.command("asset");

  asset.command("remove-unused")
    .description("Remove one explicitly selected unused asset; no global cleanup")
    .requiredOption("--path <path>")
    .option("--force")
    .option("--json")
    .action(async (options: { path: string; force?: boolean; json?: boolean }) => {
      await executeCommand({ command: "asset.remove-unused", json: options.json, write: deps.write,
        action: async () => {
          if (!options.force) throw new SiyuanCliError("VALIDATION_MISSING_OPTION", "--force is required");
          let path: string;
          try { path = decodeURIComponent(options.path); } catch {
            throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "Invalid asset path encoding");
          }
          if (!path.startsWith("assets/") || path === "assets/" || path.includes("\\") || /[%?#\0]/.test(path) ||
              path.split("/").some((part) => !part || part === "." || part === "..")) {
            throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "--path must be a relative assets/... file path without traversal");
          }
          return deps.assetApi.removeUnused(path);
        } });
    });

  asset
    .command("upload")
    .requiredOption("--file <path>")
    .option("--upload-name <name>")
    .option("--json")
    .action(
      async (options: {
        file: string;
        uploadName?: string;
        json?: boolean;
      }) => {
        await executeCommand({
          command: "asset.upload",
          json: options.json,
          action: () =>
            deps.assetApi.upload({
              filePath: options.file,
              uploadName: options.uploadName
            }),
          write: deps.write
        });
      }
    );
}

async function executeCommand(input: {
  command: string;
  json?: boolean;
  action: () => Promise<unknown>;
  write: (value: string) => boolean;
}): Promise<void> {
  try {
    const started = Date.now();
    const data = await input.action();
    const payload = formatSuccess(input.command, data, Date.now() - started);
    const output = input.json
      ? JSON.stringify(payload)
      : JSON.stringify(payload.data);
    input.write(`${output}\n`);
  } catch (error) {
    if (input.json) {
      const cliError =
        error instanceof SiyuanCliError
          ? error
          : new SiyuanCliError(
              "INTERNAL_ERROR",
              error instanceof Error ? error.message : "Unexpected error"
            );
      const payload = formatFailure(input.command, cliError);
      process.exitCode = 1;
      input.write(`${JSON.stringify(payload)}\n`);
      return;
    }

    throw error;
  }
}
