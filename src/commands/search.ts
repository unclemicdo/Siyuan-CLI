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
    .requiredOption("--query <text>")
    .option("--method <name>", "keyword, query, sql, or regex", "keyword")
    .option("--notebook <id>")
    .option("--types <csv>", "block types, e.g. document,heading")
    .option("--search-hpath")
    .option("--group-by <name>", "doc to group results by document")
    .option("--order-by <n>", "kernel sort enum (0-4)")
    .option("--page <n>", "page number", "1")
    .option("--page-size <n>", "page size", "10")
    .option("--json")
    .action(
      async (options: {
        query: string;
        method?: string;
        notebook?: string;
        types?: string;
        searchHpath?: boolean;
        groupBy?: string;
        orderBy?: string;
        page: string;
        pageSize: string;
        json?: boolean;
      }) => {
        await executeCommand({
          command: "search.block",
          json: options.json,
          action: () => {
            const method = parseSearchMethod(options.method ?? "keyword");
            const query = requireNonEmptyQuery(options.query);
            if (method === 3) {
              validateRegexQuery(query);
            }
            if (method === 2) {
              validateSqlSelect(query);
            }
            return deps.searchApi.fullTextSearchBlock({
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
          },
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
