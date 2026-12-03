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

// Reciprocal Rank Fusion (Cormack et al.): each block scores the sum over
// engines of 1 / (K + rank). Rank-only fusion sidesteps the fact that the two
// engine orders live on incomparable scales (the semantic channel is the
// kernel's post-rerank ordering, the keyword channel is full-text relevance);
// agreement (source "both") dominates naturally because both ranks contribute.
const RRF_K = 60;

// Engines are fetched deeper than the requested page so the fusion pool has
// ranks to fuse; the kernel silently caps semantic results at the rerank
// candidate count, so widening mostly benefits the keyword channel. Fused
// results are truncated back to --page-size before output.
export const FUSION_FETCH_MIN = 30;

interface FusedBlock extends BlockResult {
  semanticRank: number | null;
  keywordRank: number | null;
  rrfScore: number;
}

interface FusedDoc {
  doc: BlockResult;
  source: Source;
  children: FusedBlock[];
  rrfScore: number;
}

function mergeSources(a: Source, b: Source): Source {
  if (a === b) {
    return a;
  }
  return "both";
}

function toPlainBlock(block: FusedBlock): BlockResult {
  return {
    id: block.id,
    box: block.box,
    rootID: block.rootID,
    hPath: block.hPath,
    type: block.type,
    content: block.content,
    updated: block.updated,
    source: block.source
  };
}

function rankTiebreak(a: FusedBlock, b: FusedBlock): number {
  const tier = SOURCE_RANK[a.source] - SOURCE_RANK[b.source];
  if (tier !== 0) {
    return tier;
  }
  const semantic = (a.semanticRank ?? Infinity) - (b.semanticRank ?? Infinity);
  if (semantic !== 0) {
    return semantic;
  }
  const keyword = (a.keywordRank ?? Infinity) - (b.keywordRank ?? Infinity);
  if (keyword !== 0) {
    return keyword;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function mergeBlocks(
  semanticBlocks: Record<string, unknown>[],
  keywordBlocks: Record<string, unknown>[]
): FusedBlock[] {
  const byId = new Map<string, FusedBlock>();
  semanticBlocks.forEach((block, index) => {
    const id = stringField(block, "id");
    if (id.length === 0) {
      return;
    }
    byId.set(id, {
      ...projectBlock(block, "semantic"),
      semanticRank: index + 1,
      keywordRank: null,
      rrfScore: 0
    });
  });
  keywordBlocks.forEach((block, index) => {
    const id = stringField(block, "id");
    if (id.length === 0) {
      return;
    }
    const existing = byId.get(id);
    if (existing) {
      existing.keywordRank = index + 1;
      existing.source = "both";
    } else {
      byId.set(id, {
        ...projectBlock(block, "keyword"),
        semanticRank: null,
        keywordRank: index + 1,
        rrfScore: 0
      });
    }
  });
  const fused = [...byId.values()];
  for (const block of fused) {
    if (block.semanticRank !== null) {
      block.rrfScore += 1 / (RRF_K + block.semanticRank);
    }
    if (block.keywordRank !== null) {
      block.rrfScore += 1 / (RRF_K + block.keywordRank);
    }
  }
  return fused.sort((a, b) => b.rrfScore - a.rrfScore || rankTiebreak(a, b));
}

// The kernel's document grouping is inconsistent across search endpoints (the
// full-text endpoint returns document representatives, the semantic endpoint
// only reorders), so --group-by doc always groups flat results client-side by
// root document. Doc order follows the best member's fused score.
function groupByDocument(blocks: FusedBlock[]): FusedDoc[] {
  const byRoot = new Map<string, FusedDoc>();
  for (const block of blocks) {
    if (block.rootID.length === 0) {
      continue;
    }
    const existing = byRoot.get(block.rootID);
    if (existing) {
      existing.children.push(block);
      existing.source = mergeSources(existing.source, block.source);
      if (block.rrfScore > existing.rrfScore) {
        existing.rrfScore = block.rrfScore;
      }
    } else {
      byRoot.set(block.rootID, {
        doc: toPlainBlock(block),
        source: block.source,
        children: [block],
        rrfScore: block.rrfScore
      });
    }
  }
  return [...byRoot.values()].sort(
    (a, b) =>
      b.rrfScore - a.rrfScore || SOURCE_RANK[a.source] - SOURCE_RANK[b.source]
  );
}

function toPlainResult(result: FusedBlock | FusedDoc): MergedResult {
  if ("children" in result) {
    return {
      ...result.doc,
      source: result.source,
      children: result.children.map(toPlainBlock)
    };
  }
  return toPlainBlock(result);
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
  const fetchSize = Math.max(input.pageSize, FUSION_FETCH_MIN);
  const [stat, semantic, keyword] = await Promise.all([
    settle(api.getEmbeddingStat()),
    settleWithTimeout(
      api.semanticSearchBlock({
        query: input.query,
        notebook: input.notebook,
        types: input.types,
        page: 1,
        pageSize: fetchSize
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
        pageSize: fetchSize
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
  const fused = input.groupByDoc === true ? groupByDocument(merged) : merged;
  const results = fused
    .slice(0, input.pageSize)
    .map((result) => toPlainResult(result));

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
