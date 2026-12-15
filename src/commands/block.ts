import { Command } from "commander";
import { SiyuanCliError } from "../core/errors.js";
import { formatFailure, formatSuccess } from "../core/output.js";
import { cleanupInputFile } from "../utils/input-file-cleanup.js";
import { resolveTextInput } from "../utils/text-input.js";

export interface BlockApi {
  get: (id: string) => Promise<unknown>;
  children: (id: string) => Promise<unknown>;
  append: (input: {
    parentID: string;
    data: string;
    dataType: "markdown" | "dom";
  }) => Promise<unknown>;
  prepend: (input: {
    parentID: string;
    data: string;
    dataType: "markdown" | "dom";
  }) => Promise<unknown>;
  insertBefore: (input: {
    nextID: string;
    data: string;
    dataType: "markdown" | "dom";
  }) => Promise<unknown>;
  insertAfter: (input: {
    previousID: string;
    data: string;
    dataType: "markdown" | "dom";
  }) => Promise<unknown>;
  update: (input: {
    id: string;
    data: string;
    dataType: "markdown" | "dom";
  }) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
}

export interface BlockCommandDeps {
  blockApi: BlockApi;
  write: (value: string) => boolean;
}

export function registerBlockCommands(
  program: Command,
  deps: BlockCommandDeps
): void {
  const block = program.command("block");

  block
    .command("get")
    .description("Read one known block's kramdown content by id")
    .requiredOption("--id <id>", "block id")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { id: string; json?: boolean }) => {
      await executeCommand({
        command: "block.get",
        json: options.json,
        action: () => deps.blockApi.get(options.id),
        write: deps.write
      });
    });

  block
    .command("append")
    .description("Append a child block to a parent document or block (reads stdin or --data-file)")
    .requiredOption("--parent-id <id>", "parent document or block id")
    .option("--data-file <path>", "read content from a local file instead of stdin")
    .option("--cleanup-input-file", "delete --data-file after successful write")
    .option("--data-type <type>", "markdown or dom", "markdown")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(
      async (options: {
        parentId: string;
        dataFile?: string;
        cleanupInputFile?: boolean;
        dataType: "markdown" | "dom";
        json?: boolean;
      }) => {
        const data = await resolveTextInput({
          file: options.dataFile,
          fileName: "--data-file",
          required: true
        });

        await executeCommand({
          command: "block.append",
          json: options.json,
          action: async () => {
            const result = await deps.blockApi.append({
              parentID: options.parentId,
              data,
              dataType: options.dataType
            });

            if (options.cleanupInputFile && options.dataFile) {
              cleanupInputFile(options.dataFile);
            }

            return result;
          },
          write: deps.write
        });
      }
    );

  block
    .command("children")
    .description("List direct child blocks of a document or parent block")
    .requiredOption("--id <id>", "parent document or block id")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { id: string; json?: boolean }) => {
      await executeCommand({
        command: "block.children",
        json: options.json,
        action: () => deps.blockApi.children(options.id),
        write: deps.write
      });
    });

  block
    .command("prepend")
    .description("Prepend a child block inside a parent document or block")
    .requiredOption("--parent-id <id>", "parent document or block id")
    .option("--data-file <path>")
    .option("--cleanup-input-file")
    .option("--data-type <type>", "markdown or dom", "markdown")
    .option("--json")
    .action(
      async (options: {
        parentId: string;
        dataFile?: string;
        cleanupInputFile?: boolean;
        dataType: "markdown" | "dom";
        json?: boolean;
      }) => {
        const data = await resolveTextInput({
          file: options.dataFile,
          fileName: "--data-file",
          required: true
        });

        await executeCommand({
          command: "block.prepend",
          json: options.json,
          action: async () => {
            const result = await deps.blockApi.prepend({
              parentID: options.parentId,
              data,
              dataType: options.dataType
            });

            if (options.cleanupInputFile && options.dataFile) {
              cleanupInputFile(options.dataFile);
            }

            return result;
          },
          write: deps.write
        });
      }
    );

  block
    .command("insert-before")
    .description("Insert a sibling block immediately before --next-id")
    .requiredOption("--next-id <id>", "following sibling block id")
    .option("--data-file <path>")
    .option("--cleanup-input-file")
    .option("--data-type <type>", "markdown or dom", "markdown")
    .option("--json")
    .action(
      async (options: {
        nextId: string;
        dataFile?: string;
        cleanupInputFile?: boolean;
        dataType: "markdown" | "dom";
        json?: boolean;
      }) => {
        const data = await resolveTextInput({
          file: options.dataFile,
          fileName: "--data-file",
          required: true
        });

        await executeCommand({
          command: "block.insert-before",
          json: options.json,
          action: async () => {
            const result = await deps.blockApi.insertBefore({
              nextID: options.nextId,
              data,
              dataType: options.dataType
            });

            if (options.cleanupInputFile && options.dataFile) {
              cleanupInputFile(options.dataFile);
            }

            return result;
          },
          write: deps.write
        });
      }
    );

  block
    .command("insert-after")
    .description("Insert a sibling block immediately after --previous-id")
    .requiredOption("--previous-id <id>", "preceding sibling block id")
    .option("--data-file <path>")
    .option("--cleanup-input-file")
    .option("--data-type <type>", "markdown or dom", "markdown")
    .option("--json")
    .action(
      async (options: {
        previousId: string;
        dataFile?: string;
        cleanupInputFile?: boolean;
        dataType: "markdown" | "dom";
        json?: boolean;
      }) => {
        const data = await resolveTextInput({
          file: options.dataFile,
          fileName: "--data-file",
          required: true
        });

        await executeCommand({
          command: "block.insert-after",
          json: options.json,
          action: async () => {
            const result = await deps.blockApi.insertAfter({
              previousID: options.previousId,
              data,
              dataType: options.dataType
            });

            if (options.cleanupInputFile && options.dataFile) {
              cleanupInputFile(options.dataFile);
            }

            return result;
          },
          write: deps.write
        });
      }
    );

  block
    .command("update")
    .description("Replace the content of an existing block by id")
    .requiredOption("--id <id>", "target block id")
    .option("--data-file <path>")
    .option("--cleanup-input-file")
    .option("--data-type <type>", "markdown or dom", "markdown")
    .option("--json")
    .action(
      async (options: {
        id: string;
        dataFile?: string;
        cleanupInputFile?: boolean;
        dataType: "markdown" | "dom";
        json?: boolean;
      }) => {
        const data = await resolveTextInput({
          file: options.dataFile,
          fileName: "--data-file",
          required: true
        });

        await executeCommand({
          command: "block.update",
          json: options.json,
          action: async () => {
            const result = await deps.blockApi.update({
              id: options.id,
              data,
              dataType: options.dataType
            });

            if (options.cleanupInputFile && options.dataFile) {
              cleanupInputFile(options.dataFile);
            }

            return result;
          },
          write: deps.write
        });
      }
    );

  block
    .command("remove")
    .description("Delete a block by id (destructive; requires explicit authorization)")
    .requiredOption("--id <id>", "target block id")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { id: string; json?: boolean }) => {
      await executeCommand({
        command: "block.remove",
        json: options.json,
        action: () => deps.blockApi.remove(options.id),
        write: deps.write
      });
    });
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
