import { Command } from "commander";
import { SiyuanCliError } from "../core/errors.js";
import { formatFailure, formatSuccess } from "../core/output.js";
import {
  parseGroupByName,
  parseOrderByEnum,
  parsePositiveInt,
  parseSearchMethod,
  parseTypesCsv,
  requireNonEmptyQuery,
  validateRegexQuery,
  validateSqlSelect
} from "../utils/search-args.js";

export interface FullTextSearchInput {
  query: string;
  method: number;
  notebook?: string;
  types?: Record<string, boolean>;
  groupBy?: number;
  orderBy?: number;
  searchHPath?: boolean;
  page: number;
  pageSize: number;
}

export interface SearchApi {
  fullTextSearchBlock: (input: FullTextSearchInput) => Promise<unknown>;
}

export interface SearchCommandDeps {
  searchApi: SearchApi;
  write: (value: string) => boolean;
}

export function registerSearchCommands(
  program: Command,
  deps: SearchCommandDeps
): void {
  const search = program.command("search");

  search
    .command("block")
    .description("Explicit full-text search using keyword, query (AND/OR), sql (SELECT *), or regex")
    .requiredOption("--query <text>", "search query, regex pattern, or SELECT * statement")
    .option("--method <name>", "keyword, query, sql, or regex", "keyword")
    .option("--notebook <id>", "restrict search to one notebook id")
    .option("--types <csv>", "block types, e.g. document,heading")
    .option("--search-hpath", "include document title / human-readable path matching")
    .option("--group-by <name>", "doc to group results by document")
    .option(
      "--order-by <n>",
      "sort enum: 0=type(default), 1=created ASC, 2=created DESC, 3=updated ASC, 4=updated DESC"
    )
    .option("--compact", "project each block to compact agent-friendly fields")
    .option("--page <n>", "page number", "1")
    .option("--page-size <n>", "page size", "10")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(
      async (options: {
        query: string;
        method?: string;
        notebook?: string;
        types?: string;
        searchHpath?: boolean;
        groupBy?: string;
        orderBy?: string;
        compact?: boolean;
        page: string;
        pageSize: string;
        json?: boolean;
      }) => {
        await executeCommand({
          command: "search.block",
          json: options.json,
          action: async () => {
            const method = parseSearchMethod(options.method ?? "keyword");
            const query = requireNonEmptyQuery(options.query);
            if (method === 3) {
              validateRegexQuery(query);
            }
            if (method === 2) {
              validateSqlSelect(query);
            }
            const result = await deps.searchApi.fullTextSearchBlock({
              query,
              method,
              notebook: options.notebook,
              types: parseTypesCsv(options.types),
              groupBy: parseGroupByName(options.groupBy),
              orderBy: parseOrderByEnum(options.orderBy),
              searchHPath: options.searchHpath,
              page: parsePositiveInt(options.page, "--page", 1),
              pageSize: parsePositiveInt(options.pageSize, "--page-size", 1)
            });
            return options.compact ? compactSearchResponse(result) : result;
          },
          write: deps.write
        });
      }
    );
}

function compactSearchBlock(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const block = raw as Record<string, unknown>;
  const str = (key: string) => (typeof block[key] === "string" ? block[key] : "");
  const opt = (key: string) =>
    typeof block[key] === "string" && block[key].trim().length > 0
      ? block[key]
      : undefined;
  const created = opt("created");
  const tag = opt("tag");
  const alias = opt("alias");
  const memo = opt("memo");
  const children = Array.isArray(block.children)
    ? block.children.map(compactSearchBlock)
    : undefined;
  return {
    id: str("id"),
    box: str("box"),
    rootID: str("rootID"),
    hPath: str("hPath"),
    type: str("type"),
    content: str("content"),
    updated: str("updated"),
    ...(created !== undefined ? { created } : {}),
    ...(tag !== undefined ? { tag } : {}),
    ...(alias !== undefined ? { alias } : {}),
    ...(memo !== undefined ? { memo } : {}),
    ...(children !== undefined && children.length > 0 ? { children } : {})
  };
}

function compactSearchResponse(result: unknown): unknown {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    return result;
  }
  const record = result as Record<string, unknown>;
  if (!Array.isArray(record.blocks)) {
    return result;
  }
  return {
    blocks: record.blocks.map(compactSearchBlock),
    ...(typeof record.matchedBlockCount === "number"
      ? { matchedBlockCount: record.matchedBlockCount }
      : {}),
    ...(typeof record.matchedRootCount === "number"
      ? { matchedRootCount: record.matchedRootCount }
      : {}),
    ...(typeof record.pageCount === "number" ? { pageCount: record.pageCount } : {})
  };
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
    const output = input.json ? JSON.stringify(payload) : JSON.stringify(payload.data);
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
