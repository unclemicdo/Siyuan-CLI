import { Command } from "commander";
import { z } from "zod";
import { SiyuanCliError } from "../core/errors.js";
import { formatFailure, formatSuccess } from "../core/output.js";
import { assertReadOnlySql } from "../services/sql-safety.js";
import { cleanupInputFile } from "../utils/input-file-cleanup.js";
import { readStdin } from "../utils/stdin.js";
import { resolveTextInput } from "../utils/text-input.js";
import {
  blockBatch,
  type BlockBatchOperation
} from "../workflows/block-batch.js";
import { searchWorkflow } from "../workflows/search.js";
import { readContext, type ReadContextApi } from "../workflows/read-context.js";
import {
  parseGroupByName,
  parsePositiveInt,
  parseTypesCsv,
  requireNonEmptyQuery
} from "../utils/search-args.js";
import { docUpsert } from "../workflows/doc-upsert.js";
import type { SqlQueryResult } from "../core/types.js";
import { sqlReport } from "../workflows/sql-report.js";

const blockBatchSchema = z.array(
  z.object({
    op: z.enum(["append", "update"]),
    payload: z.any()
  })
);

export interface WorkflowApi extends ReadContextApi {
  resolvePath: (path: string, notebook?: string) => Promise<{ id: string } | null>;
  createDoc: (input: {
    notebook: string;
    path: string;
    markdown?: string;
  }) => Promise<{ id: string }>;
  appendBlock: (input: {
    parentID: string;
    data: string;
    dataType: "markdown" | "dom";
  }) => Promise<unknown>;
  updateBlock: (input: {
    id: string;
    data: string;
    dataType: "markdown" | "dom";
  }) => Promise<unknown>;
  semanticSearchBlock: (input: {
    query: string;
    notebook?: string;
    types?: Record<string, boolean>;
    groupBy?: number;
    page: number;
    pageSize: number;
    signal?: AbortSignal;
  }) => Promise<unknown>;
  fullTextSearchBlock: (input: {
    query: string;
    method: number;
    notebook?: string;
    types?: Record<string, boolean>;
    groupBy?: number;
    orderBy?: number;
    searchHPath?: boolean;
    page: number;
    pageSize: number;
    signal?: AbortSignal;
  }) => Promise<unknown>;
  getEmbeddingStat: (signal?: AbortSignal) => Promise<unknown>;
  query: (stmt: string) => Promise<unknown[]>;
  queryWithMeta?: (stmt: string) => Promise<SqlQueryResult>;
 }

export interface WorkflowCommandDeps {
  workflowApi: WorkflowApi;
  write: (value: string) => boolean;
}

export function registerWorkflowCommands(
  program: Command,
  deps: WorkflowCommandDeps
): void {
  const workflow = program.command("workflow").description("Task workflows: search, read context, and batch operations");

  workflow.command("read-context")
    .description("Batch-read hits with their heading section or nearby siblings; preserve sources and truncation")
    .requiredOption("--ids <csv>", "1-20 comma-separated block ids")
    .option("--mode <name>", "auto (section/siblings) or block", "auto")
    .option("--max-chars <n>", "total Markdown character budget", "12000")
    .option("--section-chars <n>", "per-context Markdown cap (defaults to --max-chars, capped at 50000)")
    .option("--offset <n>", "continue a single block at a UTF-16 character offset", "0")
    .option("--revision <hash>", "reject continuation if the block changed")
    .option("--json")
    .action(async (options: { ids: string; mode: string; maxChars: string; sectionChars?: string;
      offset: string; revision?: string; json?: boolean }) => {
      await executeCommand({ command: "workflow.read-context", json: options.json, write: deps.write,
        action: async () => {
          if (options.mode !== "auto" && options.mode !== "block") {
            throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "--mode must be auto or block");
          }
          const maxChars = parsePositiveInt(options.maxChars, "--max-chars", 1);
          const sectionChars = options.sectionChars !== undefined
            ? parsePositiveInt(options.sectionChars, "--section-chars", 1)
            : Math.min(50_000, maxChars);
          return readContext(deps.workflowApi, { ids: options.ids.split(",").map((id) => id.trim()),
            mode: options.mode, maxChars, sectionChars,
            offset: parsePositiveInt(options.offset, "--offset", 0), revision: options.revision });
        } });
    });

  workflow
    .command("doc-upsert")
    .description("Ensure a document exists at a notebook path and optionally append Markdown content")
    .requiredOption("--notebook <id>", "target notebook id")
    .requiredOption("--path <path>", "human-readable document path")
    .option("--append-file <path>", "read Markdown to append from a file instead of stdin")
    .option("--cleanup-input-file", "delete --append-file after successful append")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(
      async (options: {
        notebook: string;
        path: string;
        appendFile?: string;
        cleanupInputFile?: boolean;
        json?: boolean;
      }) => {
        const append = await resolveTextInput({
          file: options.appendFile,
          fileName: "--append-file",
          required: false
        });

        await executeCommand({
          command: "workflow.doc-upsert",
          json: options.json,
          action: async () => {
            const result = await docUpsert(deps.workflowApi, {
              notebook: options.notebook,
              path: options.path,
              append
            });

            if (options.cleanupInputFile && options.appendFile) {
              cleanupInputFile(options.appendFile);
            }

            return result;
          },
          write: deps.write
        });
      }
    );

  workflow
    .command("block-batch")
    .description("Execute a JSON array of append/update block operations sequentially with per-item results")
    .option("--operations <json>", "JSON array of {op, payload} entries (or provide via stdin)")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { operations?: string; json?: boolean }) => {
      await executeCommand({
        command: "workflow.block-batch",
        json: options.json,
        action: async () => {
          const operations = await parseOperations(options.operations);
          return blockBatch(
            {
              appendBlock: (payload) =>
                deps.workflowApi.appendBlock(
                  payload as {
                    parentID: string;
                    data: string;
                    dataType: "markdown" | "dom";
                  }
                ),
              updateBlock: (payload) =>
                deps.workflowApi.updateBlock(
                  payload as {
                    id: string;
                    data: string;
                    dataType: "markdown" | "dom";
                  }
                )
            },
            operations
          );
        },
        write: deps.write
      });
    });

  workflow
    .command("sql-report")
    .description("Run a read-only SQL SELECT query and return rows together with rowCount, limit, and truncated")
    .requiredOption("--stmt <sql>", "read-only SQL SELECT statement")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { stmt: string; json?: boolean }) => {
      await executeCommand({
        command: "workflow.sql-report",
        json: options.json,
        action: async () =>
          sqlReport(deps.workflowApi, assertReadOnlySql(options.stmt)),
        write: deps.write
      });
    });

  workflow
    .command("search")
    .description("Default information search: parallel semantic and keyword retrieval with source attribution")
    .requiredOption("--query <text>", "search query text")
    .option("--notebook <id>", "restrict both engines to one notebook id")
    .option("--types <csv>", "block types, e.g. document,heading")
    .option("--group-by <name>", "doc to group results by document")
    .option("--children-per-doc <n>", "max child hits per document when --group-by doc (0=all)", "5")
    .option("--keyword-method <name>", "keyword engine syntax: keyword (default) or query (AND/OR)", "keyword")
    .option("--exclude-docs <csv>", "comma-separated root document ids to exclude client-side")
    .option("--semantic-timeout <seconds>", "semantic engine time budget", "10")
    .option("--page-size <n>", "maximum returned results", "10")
    .option("--page <n>", "expand candidates and return this fused page (ranking can change)", "1")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(
      async (options: {
        query: string;
        notebook?: string;
        types?: string;
        groupBy?: string;
        childrenPerDoc: string;
        keywordMethod: string;
        excludeDocs?: string;
        semanticTimeout: string;
        pageSize: string;
        page: string;
        json?: boolean;
      }) => {
        await executeCommand({
          command: "workflow.search",
          json: options.json,
          action: async () => {
            if (options.keywordMethod !== "keyword" && options.keywordMethod !== "query") {
              throw new SiyuanCliError(
                "VALIDATION_INVALID_OPTION",
                "--keyword-method must be keyword or query"
              );
            }
            const excludeDocs = parseExcludeDocsCsv(options.excludeDocs);
            return searchWorkflow(deps.workflowApi, {
              query: requireNonEmptyQuery(options.query),
              notebook: options.notebook,
              types: parseTypesCsv(options.types),
              groupByDoc: parseGroupByName(options.groupBy) === 1,
              childrenPerDoc: parsePositiveInt(options.childrenPerDoc, "--children-per-doc", 0),
              keywordMethod: options.keywordMethod,
              ...(excludeDocs !== undefined ? { excludeDocs } : {}),
              semanticTimeoutMs:
                parsePositiveInt(
                  options.semanticTimeout,
                  "--semantic-timeout",
                  1
                ) * 1000,
              page: parsePositiveInt(options.page, "--page", 1),
              pageSize: parsePositiveInt(options.pageSize, "--page-size", 1)
            });
          },
          write: deps.write
        });
      }
    );
 }

function parseExcludeDocsCsv(csv?: string): string[] | undefined {
  if (csv === undefined) {
    return undefined;
  }
  const ids = [...new Set(csv.split(",").map((item) => item.trim()).filter(Boolean))];
  if (ids.length === 0) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      "--exclude-docs must name at least one document id"
    );
  }
  return ids;
}

async function parseOperations(raw?: string): Promise<BlockBatchOperation[]> {
  const source = raw ?? (await readStdin()).trim();
  if (!source) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_JSON",
      "block-batch requires --operations JSON or stdin input"
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_JSON",
      "--operations must be a JSON array"
    );
  }

  const result = blockBatchSchema.safeParse(parsed);
  if (!result.success) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_JSON",
      "--operations must be a JSON array",
      {
        issues: result.error.issues.map((issue) => ({
          code: issue.code,
          path: issue.path.map(String),
          message: issue.message
        }))
      }
    );
  }

  return result.data as BlockBatchOperation[];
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
