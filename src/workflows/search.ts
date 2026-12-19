import { SiyuanCliError } from "../core/errors.js";
import { BLOCK_TYPES } from "../utils/search-args.js";

export interface SearchWorkflowInput {
  query: string;
  notebook?: string;
  types?: Record<string, boolean>;
  groupByDoc?: boolean;
  childrenPerDoc?: number;
  keywordMethod?: "keyword" | "query";
  excludeDocs?: string[];
  pageSize: number;
  // Time budget for the semantic engine. The kernel's embedding HTTP client
  // waits up to the configured embedding timeout (default 30s) when the
  // provider is unreachable, which would stall the whole workflow; racing a
  // budget here degrades to keyword-only results instead.
  semanticTimeoutMs?: number;
  statTimeoutMs?: number;
  keywordTimeoutMs?: number;
  // Prefix expansion re-fuses candidates; rankings can change between pages.
  page?: number;
}

export interface SearchWorkflowApi {
  getEmbeddingStat: (signal?: AbortSignal) => Promise<unknown>;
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
  enabled?: boolean;
  status?: "enabled" | "disabled" | "error" | "unknown";
}

interface BlockResult {
  id: string;
  box: string;
  rootID: string;
  hPath: string;
  type: string;
  content: string;
  updated: string;
  created?: string;
  tag?: string;
  alias?: string;
  memo?: string;
  conflictCopy?: true;
  source: "semantic" | "keyword" | "both";
}

interface MergedResult extends BlockResult {
  children?: BlockResult[];
  childrenTotal?: number;
  omittedChildrenCount?: number;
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

type Settled = { ok: true; data: unknown } | { ok: false; error: EngineError };

async function settleWithTimeout(
  action: (signal: AbortSignal) => Promise<unknown>,
  timeoutMs: number,
  timeoutCode: string
): Promise<Settled> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => action(controller.signal)).then(
        (data): Settled => ({ ok: true, data }),
        (error): Settled => ({ ok: false, error: engineError(error) })
      ),
      new Promise<Settled>((resolve) => {
        timer = setTimeout(() => {
          resolve({ ok: false, error: { code: timeoutCode,
            message: `request exceeded the ${timeoutMs}ms time budget` } });
          controller.abort();
        }, timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function validateSearchResult(result: Settled): Settled {
  if (!result.ok) return result;
  const blocks = asRecord(result.data).blocks;
  if (!Array.isArray(blocks) || blocks.some((b) =>
    !b || typeof b !== "object" || typeof b.id !== "string" || !b.id)) {
    return { ok: false, error: { code: "API_INVALID_RESPONSE", message: "search response must contain blocks with ids" } };
  }
  return result;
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

function optionalStringField(
  block: Record<string, unknown>,
  key: string
): string | undefined {
  const value = block[key];
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

/** SiYuan sync conflict suffix with a timestamp; do not scan ordinary paragraph bodies. */
export const CONFLICT_COPY_RE = / \(Conflicted \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\)(?:\/|$)/;
const MARK_RE = /<\/?mark>/gi;
const IAL_TITLE_RE = /\btitle="([^"]*)"/;
const FACET_NOTEBOOK_CAP = 10;

function isDocumentType(type: string): boolean {
  return type === "NodeDocument" || type === "d";
}

export function isConflictCopyBlock(block: Record<string, unknown>): boolean {
  if (CONFLICT_COPY_RE.test(stringField(block, "hPath"))) {
    return true;
  }
  if (!isDocumentType(stringField(block, "type"))) {
    return false;
  }
  const fcontent = stringField(block, "fcontent");
  const ialTitle = stringField(block, "ial").match(IAL_TITLE_RE)?.[1] ?? "";
  const content = stringField(block, "content").replace(MARK_RE, "");
  const title = fcontent || ialTitle || content;
  return CONFLICT_COPY_RE.test(title);
}

function projectBlock(
  block: Record<string, unknown>,
  source: Source
): BlockResult {
  const created = optionalStringField(block, "created");
  const tag = optionalStringField(block, "tag");
  const alias = optionalStringField(block, "alias");
  const memo = optionalStringField(block, "memo");
  return {
    id: stringField(block, "id"),
    box: stringField(block, "box"),
    rootID: stringField(block, "rootID"),
    hPath: stringField(block, "hPath"),
    type: stringField(block, "type"),
    content: stringField(block, "content"),
    updated: stringField(block, "updated"),
    ...(created !== undefined ? { created } : {}),
    ...(tag !== undefined ? { tag } : {}),
    ...(alias !== undefined ? { alias } : {}),
    ...(memo !== undefined ? { memo } : {}),
    ...(isConflictCopyBlock(block) ? { conflictCopy: true as const } : {}),
    source
  };
}

function notebookFacets(
  candidates: Array<{ box: string; rootID: string }>,
  returned: Array<{ box: string; rootID: string }>
): {
  scope: "candidate-window";
  byNotebook: Array<{ box: string; candidateDocs: number; returnedDocs: number }>;
  otherNotebooks?: number;
} {
  const countRoots = (items: Array<{ box: string; rootID: string }>) => {
    const byBox = new Map<string, Set<string>>();
    for (const item of items) {
      if (!item.rootID) continue;
      const docs = byBox.get(item.box) ?? new Set<string>();
      docs.add(item.rootID);
      byBox.set(item.box, docs);
    }
    return byBox;
  };
  const candidateByBox = countRoots(candidates);
  const returnedByBox = countRoots(returned);
  const rows = [...candidateByBox.entries()]
    .map(([box, docs]) => ({
      box,
      candidateDocs: docs.size,
      returnedDocs: returnedByBox.get(box)?.size ?? 0
    }))
    .sort((a, b) => b.candidateDocs - a.candidateDocs || a.box.localeCompare(b.box));
  const byNotebook = rows.slice(0, FACET_NOTEBOOK_CAP);
  return {
    scope: "candidate-window",
    byNotebook,
    ...(rows.length > FACET_NOTEBOOK_CAP ? { otherNotebooks: rows.length - FACET_NOTEBOOK_CAP } : {})
  };
}

function conflictCopyIds(results: MergedResult[]): string[] {
  const ids: string[] = [];
  for (const result of results) {
    if (result.conflictCopy) ids.push(result.id);
    for (const child of result.children ?? []) {
      if (child.conflictCopy && !ids.includes(child.id)) ids.push(child.id);
    }
  }
  return ids;
}

function confidenceFrom(stat: Record<string, unknown>) {
  const count = (key: string) => {
    const n = numberField(stat, key);
    return n !== null && Number.isSafeInteger(n) && n >= 0 ? n : null;
  };
  const enabled = typeof stat.enabled === "boolean" ? stat.enabled : null;
  const pending = count("pending");
  const failed = count("failed");
  const indexed = count("indexed");
  const total = count("total");
  const ignoredByLen = count("ignoredByLen");
  const ignoredByConfig = count("ignoredByConfig");
  const accounted = indexed === null ? null : indexed + (ignoredByLen ?? 0) + (ignoredByConfig ?? 0);
  let indexComplete: boolean | null = null;
  if (enabled === false || (pending !== null && pending > 0) || (failed !== null && failed > 0)) {
    indexComplete = false;
  } else if (enabled === true && pending === 0 && failed === 0 &&
    accounted !== null && total !== null && accounted === total) {
    indexComplete = true;
  }
  return { indexComplete, indexed, total, pending, failed, enabled, ignoredByLen, ignoredByConfig };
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
export const GROUP_BY_DOC_FETCH_MIN = 60;
export const DEFAULT_CHILDREN_PER_DOC = 5;
const GROUP_BY_DOC_FETCH_MULTIPLIER = 4;
const UNSAFE_QUERY_TERM_RE = /["'()*?:~^+\-\\[\]{}|&!<>/#;]/;
const BOOLEAN_OPERATOR_RE = /^(?:AND|OR|NOT)$/i;
const EDGE_CJK_PUNCT_RE = /^[，。？！；：、]+|[，。？！；：、]+$/g;

export function buildSafeOrSuggestion(query: string): string | null {
  const rawTerms = query.trim().split(/\s+/).filter(Boolean);
  if (rawTerms.length < 2) {
    return null;
  }
  const terms: string[] = [];
  for (const raw of rawTerms) {
    if (UNSAFE_QUERY_TERM_RE.test(raw)) {
      return null;
    }
    const cleaned = raw.replace(EDGE_CJK_PUNCT_RE, "");
    if (!cleaned || BOOLEAN_OPERATOR_RE.test(cleaned)) {
      return null;
    }
    terms.push(cleaned);
  }
  return terms.join(" OR ");
}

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
    ...(block.created !== undefined ? { created: block.created } : {}),
    ...(block.tag !== undefined ? { tag: block.tag } : {}),
    ...(block.alias !== undefined ? { alias: block.alias } : {}),
    ...(block.memo !== undefined ? { memo: block.memo } : {}),
    ...(block.conflictCopy ? { conflictCopy: true as const } : {}),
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
      const kw = projectBlock(block, "keyword");
      if (!existing.created && kw.created) existing.created = kw.created;
      if (!existing.tag && kw.tag) existing.tag = kw.tag;
      if (!existing.alias && kw.alias) existing.alias = kw.alias;
      if (!existing.memo && kw.memo) existing.memo = kw.memo;
      if (kw.conflictCopy) existing.conflictCopy = true;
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
      if (block.conflictCopy) existing.doc.conflictCopy = true;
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

function toPlainResult(
  result: FusedBlock | FusedDoc,
  childrenPerDoc: number
): MergedResult {
  if ("children" in result) {
    const childrenTotal = result.children.length;
    const visibleChildren =
      childrenPerDoc === 0
        ? result.children
        : result.children.slice(0, childrenPerDoc);
    return {
      ...result.doc,
      source: result.source,
      childrenTotal,
      omittedChildrenCount: childrenTotal - visibleChildren.length,
      children: visibleChildren.map(toPlainBlock)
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

export async function searchWorkflow(api: SearchWorkflowApi, input: SearchWorkflowInput) {
  const page = input.page ?? 1;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(input.pageSize) ||
      input.pageSize < 1 || input.pageSize > 200 || input.pageSize * page > 5000) {
    throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "--page-size must be 1-200 and page * page-size must not exceed 5000");
  }
  for (const budget of [input.semanticTimeoutMs, input.keywordTimeoutMs, input.statTimeoutMs]) {
    if (budget !== undefined && (!Number.isSafeInteger(budget) || budget < 1 || budget > 300_000)) {
      throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "Search time budgets must be 1-300000ms (--semantic-timeout: 1-300 seconds)");
    }
  }
  const keywordMethod = input.keywordMethod ?? "keyword";
  if (keywordMethod !== "keyword" && keywordMethod !== "query") {
    throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "--keyword-method must be keyword or query");
  }
  const childrenPerDoc = input.childrenPerDoc ?? DEFAULT_CHILDREN_PER_DOC;
  if (!Number.isSafeInteger(childrenPerDoc) || childrenPerDoc < 0 || childrenPerDoc > 5000) {
    throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "--children-per-doc must be an integer 0-5000 (0=all)");
  }
  const excludeDocs = input.excludeDocs
    ? [...new Set(input.excludeDocs.map((id) => id.trim()).filter(Boolean))]
    : [];
  const excludeSet = new Set(excludeDocs);
  const excludePadding = excludeSet.size * (input.groupByDoc === true ? 6 : 3);
  const baseFetch = input.groupByDoc === true
    ? Math.max(input.pageSize * page * GROUP_BY_DOC_FETCH_MULTIPLIER, GROUP_BY_DOC_FETCH_MIN)
    : Math.max(input.pageSize * page, FUSION_FETCH_MIN);
  const fetchSize = Math.min(5000, baseFetch + excludePadding);
  // Do not inherit a user's UI type/grouping/sort preferences in an agent workflow.
  const types = input.types ?? Object.fromEntries(BLOCK_TYPES.map((type) => [type, true]));
  const [stat, semanticRaw, keywordRaw] = await Promise.all([
    settleWithTimeout((signal) => api.getEmbeddingStat(signal), input.statTimeoutMs ?? 1000, "SEARCH_STAT_TIMEOUT"),
    settleWithTimeout((signal) => api.semanticSearchBlock({
      query: input.query, notebook: input.notebook, types, groupBy: 0,
      page: 1, pageSize: fetchSize, signal
    }), input.semanticTimeoutMs ?? DEFAULT_SEMANTIC_TIMEOUT_MS, "SEMANTIC_ENGINE_TIMEOUT"),
    settleWithTimeout((signal) => api.fullTextSearchBlock({
      query: input.query, method: keywordMethod === "query" ? 1 : 0, notebook: input.notebook, types, groupBy: 0, orderBy: 0, searchHPath: true,
      page: 1, pageSize: fetchSize, signal
    }), input.keywordTimeoutMs ?? 10_000, "KEYWORD_ENGINE_TIMEOUT")
  ]);
  const semantic = validateSearchResult(semanticRaw);
  const keyword = validateSearchResult(keywordRaw);
  const semanticBlocks = semantic.ok ? asRecords(asRecord(semantic.data).blocks) : [];
  const keywordBlocks = keyword.ok ? asRecords(asRecord(keyword.data).blocks) : [];
  const confidence = stat.ok ? confidenceFrom(asRecord(stat.data)) : null;
  const semanticOutcome = toOutcome(semantic, semanticBlocks);
  if (confidence?.enabled === false) {
    semanticOutcome.enabled = false;
    semanticOutcome.status = semantic.ok ? "disabled" : "error";
  } else if (confidence?.enabled === true) {
    semanticOutcome.enabled = true;
    semanticOutcome.status = semantic.ok ? "enabled" : "error";
  } else if (!semantic.ok) {
    semanticOutcome.status = "error";
  } else {
    semanticOutcome.status = "unknown";
  }
  const engines = {
    semantic: semanticOutcome,
    keyword: toOutcome(keyword, keywordBlocks)
  };
  if (!semantic.ok && !keyword.ok) {
    throw new SiyuanCliError("SEARCH_ALL_ENGINES_FAILED", "Both search engines failed; this is not an empty search result", {
      engines: { semantic: { ...engines.semantic, error: semantic.error ? { ...semantic.error } : null },
        keyword: { ...engines.keyword, error: keyword.error ? { ...keyword.error } : null } }
    });
  }
  const mergedAll = mergeBlocks(semanticBlocks, keywordBlocks);
  const merged = excludeSet.size > 0
    ? mergedAll.filter((block) => !excludeSet.has(block.rootID) && !excludeSet.has(block.id))
    : mergedAll;
  const excludedCount = mergedAll.length - merged.length;
  const fused = input.groupByDoc === true ? groupByDocument(merged) : merged;
  const start = (page - 1) * input.pageSize;
  const results = fused
    .slice(start, start + input.pageSize)
    .map((item) => toPlainResult(item, childrenPerDoc));
  const counts = countSources(results);
  const warnings: EngineError[] = stat.ok ? [] : [stat.error];
  if (confidence?.enabled === false) {
    warnings.push({
      code: "SEMANTIC_DISABLED",
      message:
        "Semantic search is disabled; results come from keyword search only. status='complete' means configured engines executed, not that semantic retrieval ran."
    });
  } else if (confidence?.enabled === true) {
    if (confidence.indexComplete === false) {
      warnings.push({
        code: "SEMANTIC_INDEX_INCOMPLETE",
        message: `Semantic index is incomplete (pending=${confidence.pending ?? "unknown"}, failed=${confidence.failed ?? "unknown"}). Unindexed blocks are unavailable to semantic retrieval.`
      });
    }
    if ((confidence.ignoredByLen ?? 0) > 0 || (confidence.ignoredByConfig ?? 0) > 0) {
      warnings.push({
        code: "SEMANTIC_INDEX_COVERAGE_PARTIAL",
        message: `Semantic index excludes ${confidence.ignoredByLen ?? 0} block(s) by length and ${confidence.ignoredByConfig ?? 0} by config; indexComplete=true does not mean every block is semantically indexed. Keyword search still covers those ignored blocks.`
      });
    }
  }
  if (engines.keyword.count === 0 && counts.semanticOnly > 0) {
    warnings.push({
      code: "SEMANTIC_ONLY_RESULTS_VERIFY",
      message:
        "Keyword search returned 0 hits; returned results are semantic-only nearest neighbors without similarity scores. Verify source blocks before treating them as facts or proof of presence/absence."
    });
  }
  const suggestedQuery =
    keywordMethod === "keyword" && engines.keyword.ok && engines.keyword.count === 0
      ? buildSafeOrSuggestion(input.query)
      : null;
  if (suggestedQuery !== null) {
    warnings.push({
      code: "MULTI_TERM_KEYWORD_ZERO",
      message: `Default keyword search returned 0 hits for multiple terms. Only retry with --keyword-method query and --query "${suggestedQuery}" if the returned semantic hits do not cover your question; OR hits may match only a subset of terms and are not joint-condition proof.`
    });
  }
  const conflictIds = conflictCopyIds(results);
  if (conflictIds.length > 0) {
    warnings.push({
      code: "CONFLICT_COPIES_PRESENT",
      message: `Returned ${conflictIds.length} SiYuan sync conflict cop${conflictIds.length === 1 ? "y" : "ies"} (Conflicted timestamp suffix). They stay in results without demotion or hiding. Example id: ${conflictIds[0]}`
    });
  }
  const more = fused.length > start + input.pageSize ||
    Object.values(engines).some((engine) => engine.ok && engine.matchedBlockCount !== null && engine.matchedBlockCount > engine.count);
  const facetItems = (item: FusedBlock | FusedDoc): { box: string; rootID: string } =>
    "children" in item ? { box: item.doc.box, rootID: item.doc.rootID } : { box: item.box, rootID: item.rootID };
  return {
    query: input.query,
    status: semantic.ok && keyword.ok ? "complete" : "degraded",
    engines,
    confidence,
    warnings,
    ...(suggestedQuery !== null ? { suggestedQuery } : {}),
    counts,
    facets: notebookFacets(fused.map(facetItems), results.map((item) => ({ box: item.box, rootID: item.rootID }))),
    pagination: { page, pageSize: input.pageSize, candidateCount: fused.length,
      truncated: more, nextPage: more && results.length > 0 ? page + 1 : null,
      scope: "candidate-window", orderingStable: false,
      ...(excludeSet.size > 0 ? { excludedCount, excludedDocs: excludeDocs } : {}) },
    results
  };
}
