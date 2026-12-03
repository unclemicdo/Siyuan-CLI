import { SiyuanCliError } from "../core/errors.js";

export interface SearchWorkflowInput {
  query: string;
  notebook?: string;
  types?: Record<string, boolean>;
  groupByDoc?: boolean;
  pageSize: number;
  // Time budget for the semantic engine. The kernel's embedding HTTP client
  // waits up to the configured embedding timeout (default 30s) when the
  // provider is unreachable, which would stall the whole workflow; racing a
  // budget here degrades to keyword-only results instead.
  semanticTimeoutMs?: number;
}

export interface SearchWorkflowApi {
  getEmbeddingStat: () => Promise<unknown>;
  semanticSearchBlock: (input: {
    query: string;
    notebook?: string;
    types?: Record<string, boolean>;
    page: number;
    pageSize: number;
  }) => Promise<unknown>;
  fullTextSearchBlock: (input: {
    query: string;
    method: number;
    notebook?: string;
    types?: Record<string, boolean>;
    page: number;
    pageSize: number;
  }) => Promise<unknown>;
}

const DEFAULT_SEMANTIC_TIMEOUT_MS = 10_000;

interface EngineError {
  code: string;
  message: string;
}

interface EngineOutcome {
  ok: boolean;
  count: number;
  matchedBlockCount: number | null;
  error: EngineError | null;
}

interface BlockResult {
  id: string;
  box: string;
  rootID: string;
  hPath: string;
  type: string;
  content: string;
  updated: string;
  source: "semantic" | "keyword" | "both";
}

interface MergedResult extends BlockResult {
  children?: BlockResult[];
}

type Source = BlockResult["source"];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          item !== null && typeof item === "object" && !Array.isArray(item)
      )
    : [];
}

function engineError(error: unknown): EngineError {
  if (error instanceof SiyuanCliError) {
    return { code: error.code, message: error.message };
  }
  return {
    code: "INTERNAL_ERROR",
    message: error instanceof Error ? error.message : "Unexpected error"
  };
}

function settleWithTimeout(
  promise: Promise<unknown>,
  timeoutMs: number,
  timeoutCode: string
): Promise<{ ok: true; data: unknown } | { ok: false; error: EngineError }> {
  // Executor form: the repo tsconfig lib predates Promise.withResolvers.
  const settled = new Promise<{
    ok: true;
    data: unknown;
  } | {
    ok: false;
    error: EngineError;
  }>((resolve) => {
    const timer = setTimeout(() => {
      resolve({
        ok: false,
        error: {
          code: timeoutCode,
          message: `semantic engine exceeded the ${
            Math.round(timeoutMs / 100) / 10
          }s time budget; degraded to keyword results`
        }
      });
    }, timeoutMs);
    promise.then(
      (data) => {
        clearTimeout(timer);
        resolve({ ok: true, data });
      },
      (error) => {
        clearTimeout(timer);
        resolve({ ok: false, error: engineError(error) });
      }
    );
  });
  return settled;
}

async function settle(
  promise: Promise<unknown>
): Promise<{ ok: true; data: unknown } | { ok: false; error: EngineError }> {
  try {
    return { ok: true, data: await promise };
  } catch (error) {
    return { ok: false, error: engineError(error) };
  }
}

function stringField(block: Record<string, unknown>, key: string): string {
  const value = block[key];
  return typeof value === "string" ? value : "";
}

function numberField(
  record: Record<string, unknown>,
  key: string
): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function toOutcome(
  result: { ok: true; data: unknown } | { ok: false; error: EngineError },
  blocks: Record<string, unknown>[]
): EngineOutcome {
  return result.ok
    ? {
        ok: true,
        count: blocks.length,
        matchedBlockCount: numberField(asRecord(result.data), "matchedBlockCount"),
        error: null
      }
    : { ok: false, count: 0, matchedBlockCount: null, error: result.error };
}

function projectBlock(
  block: Record<string, unknown>,
  source: Source
): BlockResult {
  return {
    id: stringField(block, "id"),
    box: stringField(block, "box"),
    rootID: stringField(block, "rootID"),
    hPath: stringField(block, "hPath"),
    type: stringField(block, "type"),
    content: stringField(block, "content"),
    updated: stringField(block, "updated"),
    source
  };
}

function confidenceFrom(stat: Record<string, unknown>): {
  indexComplete: boolean;
  indexed: number | null;
  total: number | null;
  pending: number | null;
  failed: number | null;
  enabled: boolean;
} {
  const enabled = stat.enabled === true;
  const pending = numberField(stat, "pending");
  const failed = numberField(stat, "failed");
  return {
    indexComplete:
      enabled &&
      (pending === null || pending === 0) &&
      (failed === null || failed === 0),
    indexed: numberField(stat, "indexed"),
    total: numberField(stat, "total"),
    pending,
    failed,
    enabled
  };
}

const SOURCE_RANK: Record<Source, number> = { both: 0, semantic: 1, keyword: 2 };

function mergeSources(a: Source, b: Source): Source {
  if (a === b) {
    return a;
  }
  return "both";
}

function mergeBlocks(
  semanticBlocks: Record<string, unknown>[],
  keywordBlocks: Record<string, unknown>[]
): BlockResult[] {
  const byId = new Map<string, BlockResult>();
  for (const block of semanticBlocks) {
    const id = stringField(block, "id");
    if (id.length === 0) {
      continue;
    }
    byId.set(id, projectBlock(block, "semantic"));
  }
  for (const block of keywordBlocks) {
    const id = stringField(block, "id");
    if (id.length === 0) {
      continue;
    }
    const existing = byId.get(id);
    if (existing) {
      existing.source = "both";
    } else {
      byId.set(id, projectBlock(block, "keyword"));
    }
  }
  return [...byId.values()].sort(
    (a, b) => SOURCE_RANK[a.source] - SOURCE_RANK[b.source]
  );
}

// The kernel's document grouping is inconsistent across search endpoints (the
// full-text endpoint returns document representatives, the semantic endpoint
// only reorders), so --group-by doc always groups flat results client-side by
// root document.
function groupByDocument(blocks: BlockResult[]): MergedResult[] {
  const byRoot = new Map<
    string,
    MergedResult & { children: BlockResult[] }
  >();
  for (const block of blocks) {
    if (block.rootID.length === 0) {
      continue;
    }
    const existing = byRoot.get(block.rootID);
    if (existing) {
      existing.children.push(block);
      existing.source = mergeSources(existing.source, block.source);
    } else {
      byRoot.set(block.rootID, {
        ...block,
        source: block.source,
        children: [block]
      });
    }
  }
  return [...byRoot.values()].sort(
    (a, b) => SOURCE_RANK[a.source] - SOURCE_RANK[b.source]
  );
}

function countSources(results: MergedResult[]): {
  merged: number;
  both: number;
  semanticOnly: number;
  keywordOnly: number;
} {
  let both = 0;
  let semanticOnly = 0;
  let keywordOnly = 0;
  for (const result of results) {
    if (result.source === "both") {
      both += 1;
    } else if (result.source === "semantic") {
      semanticOnly += 1;
    } else {
      keywordOnly += 1;
    }
  }
  return {
    merged: results.length,
    both,
    semanticOnly,
    keywordOnly
  };
}

export async function searchWorkflow(
  api: SearchWorkflowApi,
  input: SearchWorkflowInput
): Promise<{
  query: string;
  engines: { semantic: EngineOutcome; keyword: EngineOutcome };
  confidence: {
    indexComplete: boolean;
    indexed: number | null;
    total: number | null;
    pending: number | null;
    failed: number | null;
    enabled: boolean;
  } | null;
  counts: ReturnType<typeof countSources>;
  results: MergedResult[];
}> {
  const semanticBudget = input.semanticTimeoutMs ?? DEFAULT_SEMANTIC_TIMEOUT_MS;
  const [stat, semantic, keyword] = await Promise.all([
    settle(api.getEmbeddingStat()),
    settleWithTimeout(
      api.semanticSearchBlock({
        query: input.query,
        notebook: input.notebook,
        types: input.types,
        page: 1,
        pageSize: input.pageSize
      }),
      semanticBudget,
      "SEMANTIC_ENGINE_TIMEOUT"
    ),
    settle(
      api.fullTextSearchBlock({
        query: input.query,
        method: 0,
        notebook: input.notebook,
        types: input.types,
        page: 1,
        pageSize: input.pageSize
      })
    )
  ]);

  const semanticBlocks = semantic.ok
    ? asRecords(asRecord(semantic.data).blocks)
    : [];
  const keywordBlocks = keyword.ok
    ? asRecords(asRecord(keyword.data).blocks)
    : [];

  const merged = mergeBlocks(semanticBlocks, keywordBlocks);
  const results = input.groupByDoc === true ? groupByDocument(merged) : merged;

  return {
    query: input.query,
    engines: {
      semantic: toOutcome(semantic, semanticBlocks),
      keyword: toOutcome(keyword, keywordBlocks)
    },
    confidence: stat.ok ? confidenceFrom(asRecord(stat.data)) : null,
    counts: countSources(results),
    results
  };
}
