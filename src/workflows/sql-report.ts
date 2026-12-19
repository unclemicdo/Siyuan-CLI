import type { SqlQueryResult } from "../core/types.js";

export interface SqlReportApi {
  query: (stmt: string) => Promise<unknown[]>;
  queryWithMeta?: (stmt: string) => Promise<SqlQueryResult>;
}

export interface SqlReportResult {
  rowCount: number;
  rows: unknown[];
  limit?: number;
  truncated?: boolean;
}

export async function sqlReport(
  api: SqlReportApi,
  stmt: string
): Promise<SqlReportResult> {
  if (api.queryWithMeta) {
    const result = await api.queryWithMeta(stmt);
    const rows = Array.isArray(result.data) ? result.data : [];
    return {
      rowCount: rows.length,
      rows,
      ...(typeof result.limit === "number" ? { limit: result.limit } : {}),
      ...(typeof result.truncated === "boolean"
        ? { truncated: result.truncated }
        : {})
    };
  }
  const rows = await api.query(stmt);
  return {
    rowCount: rows.length,
    rows
  };
}
