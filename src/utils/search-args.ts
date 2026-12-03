import { SiyuanCliError } from "../core/errors.js";

// Kernel method values verified against SiYuan 3.8.10. Method 4 is NOT
// exposed: on the full-text endpoint it does not run a semantic search.
export const SEARCH_METHODS: Record<string, number> = {
  keyword: 0,
  query: 1,
  sql: 2,
  regex: 3
};

// Block type keys accepted by the kernel search `types` filter.
export const BLOCK_TYPES = [
  "document",
  "heading",
  "list",
  "listItem",
  "paragraph",
  "codeBlock",
  "mathBlock",
  "htmlBlock",
  "table",
  "blockquote",
  "callout",
  "superBlock",
  "embedBlock",
  "databaseBlock",
  "audioBlock",
  "videoBlock",
  "widgetBlock",
  "iframeBlock",
  "customBlock",
  "mindmap",
  "mindmapItem"
];

export function parseSearchMethod(value: string): number {
  const method = SEARCH_METHODS[value];
  if (method === undefined) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      "--method must be one of: keyword, query, sql, regex"
    );
  }
  return method;
}

export function requireNonEmptyQuery(
  query: string,
  flag = "--query"
): string {
  if (query.trim().length === 0) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      `${flag} must be a non-empty string`
    );
  }
  return query;
}

export function validateRegexQuery(query: string): void {
  try {
    new RegExp(query);
  } catch (error) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      `--query is not a valid regular expression: ${
        error instanceof Error ? error.message : "invalid pattern"
      }`
    );
  }
}

export function validateSqlSelect(query: string): void {
  // The kernel silently ignores non-SELECT statements on method 2 without
  // executing them, returning an empty success. Reject here so the caller
  // gets a real signal.
  if (!/^\s*select\b/i.test(query) || /;\s*\S/.test(query)) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      "--method sql query must be a single SELECT statement"
    );
  }
}

export function parseTypesCsv(csv?: string): Record<string, boolean> | undefined {
  if (csv === undefined) {
    return undefined;
  }
  const types: Record<string, boolean> = {};
  for (const raw of csv.split(",")) {
    const key = raw.trim();
    if (key.length === 0) {
      continue;
    }
    if (!BLOCK_TYPES.includes(key)) {
      throw new SiyuanCliError(
        "VALIDATION_INVALID_OPTION",
        `--types contains unknown block type "${key}"; allowed: ${BLOCK_TYPES.join(", ")}`
      );
    }
    types[key] = true;
  }
  if (Object.keys(types).length === 0) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      "--types must name at least one block type"
    );
  }
  return types;
}

export function parseGroupByName(value?: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value !== "doc") {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      "--group-by only supports: doc"
    );
  }
  return 1;
}

export function parseOrderByEnum(value?: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 4) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      "--order-by must be an integer between 0 and 4"
    );
  }
  return parsed;
}

export function parsePositiveInt(
  value: string,
  flag: string,
  min: number
): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      `${flag} must be an integer >= ${min}`
    );
  }
  return parsed;
}
