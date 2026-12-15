import { Command } from "commander";
import { SiyuanCliError } from "../core/errors.js";
import { formatFailure, formatSuccess } from "../core/output.js";
import { cleanupInputFile } from "../utils/input-file-cleanup.js";
import { parsePositiveInt } from "../utils/search-args.js";
import { resolveTextInput } from "../utils/text-input.js";

export interface DocApi {
  create: (input: {
    notebook: string;
    path: string;
    markdown?: string;
  }) => Promise<unknown>;
  exportMarkdown: (id: string) => Promise<unknown>;
  outline: (id: string, options?: { maxDepth?: number }) => Promise<unknown>;
  rename: (id: string, title: string) => Promise<unknown>;
  move: (fromIDs: string[], toID: string) => Promise<unknown>;
  remove: (id: string, force?: boolean) => Promise<unknown>;
  resolvePath: (path: string) => Promise<unknown>;
}

export interface DocCommandDeps {
  docApi: DocApi;
  write: (value: string) => boolean;
}

export function registerDocCommands(program: Command, deps: DocCommandDeps): void {
  const doc = program.command("doc");

  doc
    .command("create")
    .description("Create a Markdown document at a notebook path (reads stdin or --markdown-file)")
    .requiredOption("--notebook <id>", "target notebook id")
    .requiredOption("--path <path>", "human-readable document path, e.g. /Folder/Note")
    .option("--markdown-file <path>", "read Markdown body from a local file instead of stdin")
    .option("--cleanup-input-file", "delete --markdown-file after successful creation")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(
      async (options: {
        notebook: string;
        path: string;
        markdownFile?: string;
        cleanupInputFile?: boolean;
        json?: boolean;
      }) => {
        const markdown = await resolveTextInput({
          file: options.markdownFile,
          fileName: "--markdown-file",
          required: false
        });

        await executeCommand({
          command: "doc.create",
          json: options.json,
          action: async () => {
            const data = await deps.docApi.create({
              notebook: options.notebook,
              path: options.path,
              markdown
            });

            if (options.cleanupInputFile && options.markdownFile) {
              cleanupInputFile(options.markdownFile);
            }

            return data;
          },
          write: deps.write
        });
      }
    );

  doc
    .command("export-md")
    .description("Export the full Markdown content of a known document")
    .requiredOption("--id <id>", "document id")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { id: string; json?: boolean }) => {
      await executeCommand({
        command: "doc.export-md",
        json: options.json,
        action: () => deps.docApi.exportMarkdown(options.id),
        write: deps.write
      });
    });

  doc
    .command("outline")
    .description("Return a lightweight heading tree (with heading block ids) for a document")
    .requiredOption("--id <id>", "document or block id")
    .option("--max-depth <n>", "maximum outline depth levels to include (1 = top level only)")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { id: string; maxDepth?: string; json?: boolean }) => {
      await executeCommand({
        command: "doc.outline",
        json: options.json,
        action: () => {
          const id = options.id.trim();
          if (!id) {
            throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "--id must be a non-empty string");
          }
          const maxDepth =
            options.maxDepth !== undefined
              ? parsePositiveInt(options.maxDepth, "--max-depth", 1)
              : undefined;
          return deps.docApi.outline(id, maxDepth !== undefined ? { maxDepth } : undefined);
        },
        write: deps.write
      });
    });

  doc
    .command("rename")
    .description("Rename a document by id")
    .requiredOption("--id <id>", "document id")
    .requiredOption("--title <title>", "new document title")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { id: string; title: string; json?: boolean }) => {
      await executeCommand({
        command: "doc.rename",
        json: options.json,
        action: () => deps.docApi.rename(options.id, options.title),
        write: deps.write
      });
    });

  doc
    .command("move")
    .description("Move one or more documents under a target document or notebook id")
    .requiredOption("--from-id <id...>", "source document id(s)")
    .requiredOption("--to-id <id>", "destination parent document or notebook id")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(
      async (options: {
        fromId: string | string[];
        toId: string;
        json?: boolean;
      }) => {
        await executeCommand({
          command: "doc.move",
          json: options.json,
          action: () =>
            deps.docApi.move(toArray(options.fromId), options.toId),
          write: deps.write
        });
      }
    );

  doc
    .command("remove")
    .description("Remove a document by id (destructive; requires explicit authorization)")
    .requiredOption("--id <id>", "document id")
    .option("--force", "kernel force-remove validation flag")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { id: string; force?: boolean; json?: boolean }) => {
      await executeCommand({
        command: "doc.remove",
        json: options.json,
        action: () => deps.docApi.remove(options.id, options.force),
        write: deps.write
      });
    });

  doc
    .command("resolve-path")
    .description("Resolve a human-readable document path to its document id")
    .requiredOption("--path <path>", "human-readable document path, e.g. /Notebook/Folder/Note")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { path: string; json?: boolean }) => {
      await executeCommand({
        command: "doc.resolve-path",
        json: options.json,
        action: () => deps.docApi.resolvePath(options.path),
        write: deps.write
      });
    });
}

function toArray(value: string | string[]): string[] {
  return Array.isArray(value) ? value : [value];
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
