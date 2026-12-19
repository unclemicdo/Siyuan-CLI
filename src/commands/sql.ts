import { Command } from "commander";
import { SiyuanCliError } from "../core/errors.js";
import { formatFailure, formatSuccess } from "../core/output.js";
import type { JsonValue, SqlQueryResult } from "../core/types.js";
import { assertReadOnlySql } from "../services/sql-safety.js";

export interface SqlApi {
  query: (stmt: string) => Promise<unknown>;
  queryWithMeta?: (stmt: string) => Promise<SqlQueryResult>;
  flush: () => Promise<unknown>;
}

export interface SqlCommandDeps {
  sqlApi: SqlApi;
  write: (value: string) => boolean;
}

export function registerSqlCommands(program: Command, deps: SqlCommandDeps): void {
  const sql = program.command("sql");

  sql
    .command("query")
    .description(
      "Run read-only SQL SELECT on SiYuan SQLite (without explicit LIMIT, kernel caps at 64 rows and sets meta.truncated=true in --json mode; blocks.type uses single letters: d=doc, h=heading, p=paragraph, l=list, i=listItem, c=code, t=table, b=blockquote; created/updated use 14-digit YYYYMMDDHHmmss)"
    )
    .requiredOption("--stmt <sql>", "read-only SQL SELECT statement")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { stmt: string; json?: boolean }) => {
      await executeCommandWithMeta({
        command: "sql.query",
        json: options.json,
        action: async () => {
          const stmt = assertReadOnlySql(options.stmt);
          if (deps.sqlApi.queryWithMeta) {
            const result = await deps.sqlApi.queryWithMeta(stmt);
            const meta: Record<string, JsonValue> = {};
            if (Array.isArray(result.data)) {
              meta.rowsReturned = result.data.length;
            }
            if (typeof result.limit === "number") {
              meta.limit = result.limit;
            }
            if (typeof result.truncated === "boolean") {
              meta.truncated = result.truncated;
            }
            return { data: result.data, meta };
          }
          const data = await deps.sqlApi.query(stmt);
          const meta: Record<string, JsonValue> = {};
          if (Array.isArray(data)) {
            meta.rowsReturned = data.length;
          }
          return { data, meta };
        },
        write: deps.write
      });
    });

  sql
    .command("flush")
    .description(
      "Flush pending block-tree writes into the SQL index before subsequent sql query"
    )
    .option("--json")
    .action(async (options: { json?: boolean }) => {
      await executeCommand({
        command: "sql.flush",
        json: options.json,
        action: () => deps.sqlApi.flush(),
        write: deps.write
      });
    });

  sql
    .command("explain-safety")
    .description("Validate whether a SQL statement passes the read-only safety guard without executing it")
    .requiredOption("--stmt <sql>", "SQL statement to check")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(async (options: { stmt: string; json?: boolean }) => {
      await executeCommand({
        command: "sql.explain-safety",
        json: options.json,
        action: async () => {
          const normalizedStmt = assertReadOnlySql(options.stmt);
          return {
            accepted: true,
            readOnly: true,
            normalizedStmt
          };
        },
        write: deps.write,
        durationMs: 0
      });
    });
}

async function executeCommand(input: {
  command: string;
  json?: boolean;
  action: () => Promise<unknown>;
  write: (value: string) => boolean;
  durationMs?: number;
}): Promise<void> {
  await executeCommandWithMeta({
    ...input,
    action: async () => ({ data: await input.action() })
  });
}

async function executeCommandWithMeta(input: {
  command: string;
  json?: boolean;
  action: () => Promise<{ data: unknown; meta?: Record<string, JsonValue> }>;
  write: (value: string) => boolean;
  durationMs?: number;
}): Promise<void> {
  try {
    const started = Date.now();
    const { data, meta } = await input.action();
    const duration =
      input.durationMs !== undefined ? input.durationMs : Date.now() - started;
    const payload = formatSuccess(input.command, data, duration, meta);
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
