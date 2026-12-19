import { afterEach, describe, expect, it, vi } from "vitest";
import { createCli } from "../../src/cli.js";
import { SiyuanCliError } from "../../src/core/errors.js";
import type { WorkflowApi } from "../../src/commands/workflow.js";
import {
  buildSafeOrSuggestion,
  DEFAULT_CHILDREN_PER_DOC,
  FUSION_FETCH_MIN,
  GROUP_BY_DOC_FETCH_MIN,
  isConflictCopyBlock,
  searchWorkflow
} from "../../src/workflows/search.js";
afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

function parseWritten(write: ReturnType<typeof vi.fn>, call = 0): unknown {
  const raw = write.mock.calls[call]?.[0];
  expect(typeof raw).toBe("string");
  return JSON.parse(String(raw));
}

function block(id: string, box = "nb-1"): Record<string, unknown> {
  return {
    id,
    box,
    rootID: "root-" + id,
    hPath: "/doc-" + id,
    type: "NodeParagraph",
    content: `content-${id}`,
    updated: "20260101000000"
  };
}

function statOver(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    total: 100,
    indexed: 100,
    pending: 0,
    failed: 0,
    enabled: true,
    ...overrides
  };
}

function workflowApiOver(
  overrides: Partial<
    Pick<WorkflowApi, "semanticSearchBlock" | "fullTextSearchBlock" | "getEmbeddingStat">
  >
): Partial<WorkflowApi> {
  return {
    semanticSearchBlock: vi.fn(async () => ({
      blocks: [block("s1"), block("s2")],
      matchedBlockCount: 2
    })),
    fullTextSearchBlock: vi.fn(async () => ({
      blocks: [block("s1"), block("k1")],
      matchedBlockCount: 2
    })),
    getEmbeddingStat: vi.fn(async () => statOver()),
    ...overrides
  };
}

describe("workflow search", () => {
  it("fails the command when neither engine is available", async () => {
    const write = vi.fn(() => true);
    const unavailable = async () => { throw new SiyuanCliError("API_NETWORK_ERROR", "unavailable"); };
    await createCli({ workflowApi: workflowApiOver({
      semanticSearchBlock: unavailable, fullTextSearchBlock: unavailable
    }), write }).parseAsync(["workflow", "search", "--query", "x", "--json"], { from: "user" });
    expect(process.exitCode).toBe(1);
    expect(parseWritten(write)).toMatchObject({ ok: false, error: { code: "SEARCH_ALL_ENGINES_FAILED" } });
  });

  it("does not claim completeness when index statistics are missing or inconsistent", async () => {
    for (const stat of [{ enabled: true, indexed: 2, total: 100 },
      statOver({ indexed: 2 }), statOver({ pending: -1 })]) {
      const result = await searchWorkflow(workflowApiOver({ getEmbeddingStat: async () => stat }) as WorkflowApi,
        { query: "x", pageSize: 10 });
      expect(result.confidence?.indexComplete).not.toBe(true);
    }
  });

  it("bounds a stalled stat call without delaying successful search", async () => {
    const result = await searchWorkflow(workflowApiOver({
      getEmbeddingStat: () => new Promise(() => {})
    }) as WorkflowApi, { query: "x", pageSize: 10, statTimeoutMs: 20 });
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.confidence).toBeNull();
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: "SEARCH_STAT_TIMEOUT" }));
  }, 1000);
  it("accounts for ignored blocks when judging whether indexing has finished", async () => {
    const result = await searchWorkflow(workflowApiOver({ getEmbeddingStat: async () =>
      statOver({ indexed: 90, ignoredByLen: 8, ignoredByConfig: 2 }) }) as WorkflowApi, { query: "x", pageSize: 10 });
    expect(result.confidence?.indexComplete).toBe(true);
  });
  it("distinguishes malformed engine data from successful zero results", async () => {
    const result = await searchWorkflow(workflowApiOver({ fullTextSearchBlock: async () => ({ unexpected: [] }) }) as WorkflowApi,
      { query: "x", pageSize: 10 });
    expect(result.status).toBe("degraded");
    expect(result.engines.keyword.error?.code).toBe("API_INVALID_RESPONSE");
    const empty = await searchWorkflow(workflowApiOver({ semanticSearchBlock: async () => ({ blocks: [] }),
      fullTextSearchBlock: async () => ({ blocks: [] }) }) as WorkflowApi, { query: "x", pageSize: 10 });
    expect(empty.status).toBe("complete");
    expect(empty.results).toEqual([]);
  });
  it("uses explicit type defaults instead of UI preferences and exposes candidate truncation", async () => {
    const api = workflowApiOver({});
    const result = await searchWorkflow(api as WorkflowApi, { query: "x", pageSize: 1 });
    expect(api.semanticSearchBlock).toHaveBeenCalledWith(expect.objectContaining({ groupBy: 0,
      types: expect.objectContaining({ document: true, paragraph: true, heading: true }) }));
    expect(result.pagination).toMatchObject({ truncated: true, nextPage: 2, orderingStable: false });
  });
  it("returns the requested fused page and rejects unbounded candidate requests", async () => {
    const api = workflowApiOver({ semanticSearchBlock: async () => ({ blocks: [] }),
      fullTextSearchBlock: async () => ({ blocks: [block("a"), block("b"), block("c")], matchedBlockCount: 3 }) });
    const result = await searchWorkflow(api as WorkflowApi, { query: "x", pageSize: 1, page: 2 });
    expect(result.results.map(b => b.id)).toEqual(["b"]);
    await expect(searchWorkflow(api as WorkflowApi, { query: "x", pageSize: 201 })).rejects.toMatchObject({ code: "VALIDATION_INVALID_OPTION" });
    await expect(searchWorkflow(api as WorkflowApi, { query: "x", pageSize: 200, page: 26 })).rejects.toMatchObject({ code: "VALIDATION_INVALID_OPTION" });
    await expect(searchWorkflow(api as WorkflowApi, { query: "x", pageSize: 10, semanticTimeoutMs: 2 ** 32 })).rejects.toMatchObject({ code: "VALIDATION_INVALID_OPTION" });
  });
  it("merges both engines, dedupes by id, and attributes sources", async () => {
    const write = vi.fn(() => true);
    const api = workflowApiOver({});
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "workflow",
      "search",
      "--query",
      "会议记录",
      "--page-size",
      "10",
      "--json"
    ]);

    const payload = parseWritten(write) as {
      ok: boolean;
      command: string;
      data: {
        engines: Record<string, { ok: boolean; count: number }>;
        confidence: { indexComplete: boolean; pending: number };
        counts: Record<string, number>;
        results: { id: string; source: string }[];
      };
    };
    expect(payload.ok).toBe(true);
    expect(payload.command).toBe("workflow.search");
    expect(payload.data.engines.semantic).toEqual(
      expect.objectContaining({ ok: true, count: 2 })
    );
    expect(payload.data.engines.keyword).toEqual(
      expect.objectContaining({ ok: true, count: 2 })
    );
    expect(payload.data.confidence.indexComplete).toBe(true);
    expect(payload.data.counts).toEqual({
      merged: 3,
      both: 1,
      semanticOnly: 1,
      keywordOnly: 1
    });
    expect(payload.data.results.map((r) => [r.id, r.source])).toEqual([
      ["s1", "both"],
      ["s2", "semantic"],
      ["k1", "keyword"]
    ]);
  });

  it("keeps working when the semantic engine fails", async () => {
    const write = vi.fn(() => true);
    const api = workflowApiOver({
      semanticSearchBlock: vi.fn(async () => {
        throw new SiyuanCliError("API_RESPONSE_ERROR", "embedding not configured");
      })
    });
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "workflow", "search", "--query", "x", "--json"]);

    const payload = parseWritten(write) as {
      ok: boolean;
      data: {
        engines: {
          semantic: { ok: boolean; error: { code: string; message: string } | null };
          keyword: { ok: boolean };
        };
        counts: Record<string, number>;
        results: { source: string }[];
      };
    };
    expect(payload.ok).toBe(true);
    expect(payload.data.engines.semantic.ok).toBe(false);
    expect(payload.data.engines.semantic.error).toEqual(
      expect.objectContaining({
        code: "API_RESPONSE_ERROR",
        message: "embedding not configured"
      })
    );
    expect(payload.data.engines.keyword.ok).toBe(true);
    expect(payload.data.counts).toEqual({
      merged: 2,
      both: 0,
      semanticOnly: 0,
      keywordOnly: 2
    });
    expect(payload.data.results.every((r) => r.source === "keyword")).toBe(true);
  });

  it("groups results by root document when --group-by doc is set", async () => {
    const write = vi.fn(() => true);
    const docBlock = (id: string, root: string) => ({
      ...block(id),
      rootID: root
    });
    const api = workflowApiOver({
      semanticSearchBlock: vi.fn(async () => ({
        blocks: [docBlock("s1", "r1"), docBlock("s2", "r2")],
        matchedBlockCount: 2
      })),
      fullTextSearchBlock: vi.fn(async () => ({
        blocks: [docBlock("k1", "r1")],
        matchedBlockCount: 1
      }))
    });
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "workflow",
      "search",
      "--query",
      "会议记录",
      "--group-by",
      "doc",
      "--json"
    ]);

    const payload = parseWritten(write) as {
      data: {
        counts: Record<string, number>;
        results: {
          rootID: string;
          source: string;
          children: { id: string; source: string }[];
        }[];
      };
    };
    expect(payload.data.counts).toEqual({
      merged: 2,
      both: 1,
      semanticOnly: 1,
      keywordOnly: 0
    });
    expect(payload.data.results.map((r) => [r.rootID, r.source])).toEqual([
      ["r1", "both"],
      ["r2", "semantic"]
    ]);
    expect(payload.data.results[0]?.children.map((c) => c.id)).toEqual([
      "s1",
      "k1"
    ]);
  });

  it("degrades to keyword results when the semantic engine exceeds its time budget", async () => {
    const api = {
      getEmbeddingStat: async () => statOver(),
      semanticSearchBlock: () => new Promise<never>(() => {}),
      fullTextSearchBlock: async () => ({
        blocks: [block("k1")],
        matchedBlockCount: 1
      })
    };

    const result = await searchWorkflow(api, {
      query: "会议记录",
      pageSize: 10,
      semanticTimeoutMs: 30
    });

    expect(result.engines.semantic.ok).toBe(false);
    expect(result.engines.semantic.error?.code).toBe("SEMANTIC_ENGINE_TIMEOUT");
    expect(result.engines.keyword.ok).toBe(true);
    expect(result.counts).toEqual({
      merged: 1,
      both: 0,
      semanticOnly: 0,
      keywordOnly: 1
    });
    expect(result.results.every((r) => r.source === "keyword")).toBe(true);
  });

  it("rejects a non-positive semantic time budget", async () => {
    const write = vi.fn(() => true);
    const semanticSearchBlock = vi.fn(async () => ({ blocks: [] }));
    const api = workflowApiOver({ semanticSearchBlock });
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "workflow",
      "search",
      "--query",
      "x",
      "--semantic-timeout",
      "0",
      "--json"
    ]);

    expect(process.exitCode).toBe(1);
    expect(semanticSearchBlock).not.toHaveBeenCalled();
    const payload = parseWritten(write) as { error: { code: string; message: string } };
    expect(payload.error.code).toBe("VALIDATION_INVALID_OPTION");
    expect(payload.error.message).toContain("--semantic-timeout");
  });

  it("maps filters into both engines and explicitly requests flat relevance-ranked hits", async () => {
    const write = vi.fn(() => true);
    const semanticSearchBlock = vi.fn(async () => ({ blocks: [], matchedBlockCount: 0 }));
    const fullTextSearchBlock = vi.fn(async () => ({ blocks: [], matchedBlockCount: 0 }));
    const api = workflowApiOver({ semanticSearchBlock, fullTextSearchBlock });
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "workflow",
      "search",
      "--query",
      "会议记录",
      "--notebook",
      "nb-1",
      "--types",
      "document",
      "--group-by",
      "doc",
      "--json"
    ]);

    expect(semanticSearchBlock).toHaveBeenCalledWith({
      signal: expect.any(AbortSignal),
      groupBy: 0,
      query: "会议记录",
      notebook: "nb-1",
      types: { document: true },
      page: 1,
      pageSize: GROUP_BY_DOC_FETCH_MIN
    });
    expect(fullTextSearchBlock).toHaveBeenCalledWith({
      signal: expect.any(AbortSignal),
      groupBy: 0,
      orderBy: 0,
      searchHPath: true,
      query: "会议记录",
      method: 0,
      notebook: "nb-1",
      types: { document: true },
      page: 1,
      pageSize: GROUP_BY_DOC_FETCH_MIN
    });
  });

  it("reports incomplete embedding confidence from the indexer stat", async () => {
    const write = vi.fn(() => true);
    const api = workflowApiOver({
      getEmbeddingStat: vi.fn(async () => statOver({ pending: 7, failed: 2 }))
    });
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "workflow", "search", "--query", "x", "--json"]);

    const payload = parseWritten(write) as {
      data: { confidence: { indexComplete: boolean; pending: number; failed: number } };
    };
    expect(payload.data.confidence.indexComplete).toBe(false);
    expect(payload.data.confidence.pending).toBe(7);
    expect(payload.data.confidence.failed).toBe(2);
  });

  it("rejects an empty query without calling any engine", async () => {
    const write = vi.fn(() => true);
    const semanticSearchBlock = vi.fn(async () => ({ blocks: [] }));
    const fullTextSearchBlock = vi.fn(async () => ({ blocks: [] }));
    const api = workflowApiOver({ semanticSearchBlock, fullTextSearchBlock });
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "workflow", "search", "--query", " ", "--json"]);

    expect(process.exitCode).toBe(1);
    expect(semanticSearchBlock).not.toHaveBeenCalled();
    expect(fullTextSearchBlock).not.toHaveBeenCalled();
    const payload = parseWritten(write) as { error: { code: string } };
    expect(payload.error.code).toBe("VALIDATION_INVALID_OPTION");
  });

  it("orders merged results by reciprocal rank fusion, not source tiers", async () => {
    const semanticBlocks = Array.from({ length: 9 }, (_, i) => block(`b${i + 1}`));
    semanticBlocks.push(block("x")); // semantic rank 10
    const api = {
      getEmbeddingStat: async () => statOver(),
      semanticSearchBlock: async () => ({
        blocks: semanticBlocks,
        matchedBlockCount: 10
      }),
      fullTextSearchBlock: async () => ({
        blocks: [block("x"), block("k1")], // keyword ranks 1 and 2
        matchedBlockCount: 2
      })
    };

    const result = await searchWorkflow(api, { query: "q", pageSize: 20 });

    // RRF: x (both, ranks 10 + 1) dominates the top; k1 (keyword rank 2,
    // 1/62) rises above b3..b9 instead of trailing the whole semantic tier.
    expect(result.results.map((r) => [r.id, r.source])).toEqual([
      ["x", "both"],
      ["b1", "semantic"],
      ["b2", "semantic"],
      ["k1", "keyword"],
      ["b3", "semantic"],
      ["b4", "semantic"],
      ["b5", "semantic"],
      ["b6", "semantic"],
      ["b7", "semantic"],
      ["b8", "semantic"],
      ["b9", "semantic"]
    ]);
  });

  it("truncates fused results to the requested page and counts only what is returned", async () => {
    const api = {
      getEmbeddingStat: async () => statOver(),
      semanticSearchBlock: async () => ({
        blocks: [block("s1"), block("s2"), block("s3")],
        matchedBlockCount: 3
      }),
      fullTextSearchBlock: async () => ({
        blocks: [block("k1"), block("k2"), block("k3")],
        matchedBlockCount: 3
      })
    };

    const result = await searchWorkflow(api, { query: "q", pageSize: 2 });

    // The fused pool is 6 blocks; --page-size caps the visible results and
    // counts describes exactly those, while engine counts stay per-engine.
    expect(result.results.map((r) => r.id)).toEqual(["s1", "k1"]);
    expect(result.counts).toEqual({
      merged: 2,
      both: 0,
      semanticOnly: 1,
      keywordOnly: 1
    });
    expect(result.engines.semantic.count).toBe(3);
    expect(result.engines.keyword.count).toBe(3);
  });

  it("orders grouped docs by their best member's fused score", async () => {
    const docBlock = (id: string, root: string) => ({
      ...block(id),
      rootID: root
    });
    const api = {
      getEmbeddingStat: async () => statOver(),
      semanticSearchBlock: async () => ({
        blocks: [docBlock("b1", "r1"), docBlock("s2", "r2")],
        matchedBlockCount: 2
      }),
      fullTextSearchBlock: async () => ({
        blocks: [docBlock("k1", "r3")],
        matchedBlockCount: 1
      })
    };

    const result = await searchWorkflow(api, {
      query: "q",
      pageSize: 10,
      groupByDoc: true
    });

    // b1 (semantic rank 1) ties k1 (keyword rank 1): the source tiebreak
    // keeps r1 first, but the fused score lifts the keyword doc above the
    // semantic rank-2 doc — the old source-tier order was r1, r2, r3.
    expect(result.results.map((r) => r.rootID)).toEqual(["r1", "r3", "r2"]);
  });

  it("widens the candidate fetch pool when --group-by doc is enabled to recover long-tail docs", async () => {
    const hotBlocks = Array.from({ length: 35 }, (_, i) => ({
      ...block(`hot-${i}`),
      rootID: "doc-hot"
    }));
    const tailDocs = Array.from({ length: 5 }, (_, i) => ({
      ...block(`tail-${i}`),
      rootID: `doc-tail-${i}`
    }));
    const all = [...hotBlocks, ...tailDocs];
    const fullTextSearchBlock = vi.fn(async ({ pageSize }: { pageSize: number }) => ({
      blocks: all.slice(0, pageSize),
      matchedBlockCount: all.length
    }));
    const api = workflowApiOver({
      semanticSearchBlock: vi.fn(async () => ({ blocks: [], matchedBlockCount: 0 })),
      fullTextSearchBlock
    }) as WorkflowApi;

    const result = await searchWorkflow(api, { query: "q", pageSize: 10, groupByDoc: true });
    expect(fullTextSearchBlock).toHaveBeenCalledWith(expect.objectContaining({ pageSize: GROUP_BY_DOC_FETCH_MIN }));
    expect(result.results.map((r) => r.rootID)).toEqual([
      "doc-hot",
      "doc-tail-0",
      "doc-tail-1",
      "doc-tail-2",
      "doc-tail-3",
      "doc-tail-4"
    ]);
  });

  it("preserves non-empty created, tag, alias, and memo metadata while omitting empty ones", async () => {
    const api = workflowApiOver({
      semanticSearchBlock: async () => ({
        blocks: [{ ...block("s1"), created: "20260101000000", tag: "#AI#", alias: "", memo: "  " }],
        matchedBlockCount: 1
      }),
      fullTextSearchBlock: async () => ({
        blocks: [{ ...block("s1"), alias: "Alpha", memo: "key note" }],
        matchedBlockCount: 1
      })
    }) as WorkflowApi;

    const result = await searchWorkflow(api, { query: "q", pageSize: 10 });
    expect(result.results[0]).toMatchObject({
      id: "s1",
      source: "both",
      created: "20260101000000",
      tag: "#AI#",
      alias: "Alpha",
      memo: "key note"
    });
    const plain = await searchWorkflow(
      workflowApiOver({
        semanticSearchBlock: async () => ({ blocks: [{ ...block("s2"), created: "", tag: "" }], matchedBlockCount: 1 }),
        fullTextSearchBlock: async () => ({ blocks: [], matchedBlockCount: 0 })
      }) as WorkflowApi,
      { query: "q", pageSize: 10 }
    );
    expect(plain.results[0]).not.toHaveProperty("created");
    expect(plain.results[0]).not.toHaveProperty("tag");
  });

  it("supports --keyword-method query and rejects unsupported keyword methods", async () => {
    const write = vi.fn(() => true);
    const fullTextSearchBlock = vi.fn(async () => ({ blocks: [block("k1")], matchedBlockCount: 1 }));
    const api = workflowApiOver({ fullTextSearchBlock });
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "workflow",
      "search",
      "--query",
      "知识库 OR 认知库",
      "--keyword-method",
      "query",
      "--json"
    ]);
    expect(fullTextSearchBlock).toHaveBeenCalledWith(expect.objectContaining({ method: 1 }));

    await cli.parseAsync([
      "node",
      "sy",
      "workflow",
      "search",
      "--query",
      "x",
      "--keyword-method",
      "regex",
      "--json"
    ]);
    expect(process.exitCode).toBe(1);
    expect(parseWritten(write, 1)).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_INVALID_OPTION" }
    });
  });

  it("excludes specified root documents client-side and reports excludedCount in pagination", async () => {
    const write = vi.fn(() => true);
    const docBlock = (id: string, root: string) => ({ ...block(id), rootID: root });
    const api = workflowApiOver({
      semanticSearchBlock: vi.fn(async () => ({
        blocks: [docBlock("s1", "doc-a"), docBlock("s2", "doc-b")],
        matchedBlockCount: 2
      })),
      fullTextSearchBlock: vi.fn(async () => ({
        blocks: [docBlock("k1", "doc-a"), docBlock("k2", "doc-c")],
        matchedBlockCount: 2
      }))
    });
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "workflow",
      "search",
      "--query",
      "x",
      "--group-by",
      "doc",
      "--exclude-docs",
      "doc-a",
      "--json"
    ]);

    const payload = parseWritten(write, 0) as {
      ok: boolean;
      data: {
        pagination: { excludedCount: number; excludedDocs: string[] };
        results: { rootID: string }[];
      };
    };
    expect(payload.ok).toBe(true);
    expect(payload.data.results.map((r) => r.rootID)).toEqual(["doc-b", "doc-c"]);
    expect(payload.data.pagination.excludedCount).toBe(2);
    expect(payload.data.pagination.excludedDocs).toEqual(["doc-a"]);

    await cli.parseAsync([
      "node",
      "sy",
      "workflow",
      "search",
      "--query",
      "x",
      "--exclude-docs",
      " , ",
      "--json"
    ]);
    expect(process.exitCode).toBe(1);
    expect(parseWritten(write, 1)).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_INVALID_OPTION" }
    });
  });

  it("reports semantic disabled, incomplete index, ignored coverage, and semantic-only warnings with object contract", async () => {
    const disabled = await searchWorkflow(
      workflowApiOver({
        getEmbeddingStat: async () => statOver({ enabled: false, indexed: 0, total: 100 }),
        semanticSearchBlock: async () => ({ blocks: [], matchedBlockCount: 0 }),
        fullTextSearchBlock: async () => ({ blocks: [block("k1")], matchedBlockCount: 1 })
      }) as WorkflowApi,
      { query: "alpha", pageSize: 10 }
    );
    expect(disabled.status).toBe("complete");
    expect(disabled.engines.semantic).toMatchObject({ ok: true, enabled: false, status: "disabled" });
    expect(disabled.warnings).toContainEqual(expect.objectContaining({ code: "SEMANTIC_DISABLED" }));

    const incomplete = await searchWorkflow(
      workflowApiOver({
        getEmbeddingStat: async () => statOver({ enabled: true, indexed: 70, pending: 10, failed: 2, ignoredByLen: 18 }),
        semanticSearchBlock: async () => ({ blocks: [block("s1")], matchedBlockCount: 1 }),
        fullTextSearchBlock: async () => ({ blocks: [], matchedBlockCount: 0 })
      }) as WorkflowApi,
      { query: "量子咖啡机 采购负责人", pageSize: 10 }
    );
    expect(incomplete.engines.semantic).toMatchObject({ ok: true, enabled: true, status: "enabled" });
    const codes = incomplete.warnings.map((w) => w.code);
    expect(codes).toContain("SEMANTIC_INDEX_INCOMPLETE");
    expect(codes).toContain("SEMANTIC_INDEX_COVERAGE_PARTIAL");
    expect(codes).toContain("SEMANTIC_ONLY_RESULTS_VERIFY");
    expect(codes).toContain("MULTI_TERM_KEYWORD_ZERO");
    expect(incomplete.suggestedQuery).toBe("量子咖啡机 OR 采购负责人");

    // All warnings keep the { code, message } object shape.
    expect(incomplete.warnings.every((w) => typeof w.code === "string" && typeof w.message === "string")).toBe(true);
  });

  it("emits safe multi-term OR suggestion only for default keyword method and simple terms", async () => {
    expect(buildSafeOrSuggestion("灰度方案 采购审批")).toBe("灰度方案 OR 采购审批");
    expect(buildSafeOrSuggestion("火星烤面包机 飞船保修单？")).toBe("火星烤面包机 OR 飞船保修单");
    expect(buildSafeOrSuggestion("single")).toBeNull();
    expect(buildSafeOrSuggestion("灰度方案 OR 采购审批")).toBeNull();
    expect(buildSafeOrSuggestion('"exact phrase" other')).toBeNull();
    expect(buildSafeOrSuggestion("foo -bar")).toBeNull();
    expect(buildSafeOrSuggestion("foo* bar")).toBeNull();
    expect(buildSafeOrSuggestion("#AI# 笔记")).toBeNull();

    const explicitQuery = await searchWorkflow(
      workflowApiOver({
        semanticSearchBlock: async () => ({ blocks: [], matchedBlockCount: 0 }),
        fullTextSearchBlock: async () => ({ blocks: [], matchedBlockCount: 0 })
      }) as WorkflowApi,
      { query: "灰度方案 采购审批", keywordMethod: "query", pageSize: 10 }
    );
    expect(explicitQuery.suggestedQuery).toBeUndefined();
    expect(explicitQuery.warnings.map((w) => w.code)).not.toContain("MULTI_TERM_KEYWORD_ZERO");
  });

  it("caps children per doc in --group-by doc while preserving totals and doc-level source attribution", async () => {
    const hotKw = Array.from({ length: 12 }, (_, i) => ({
      ...block(`h-${i}`),
      rootID: "doc-hot"
    }));
    const api = workflowApiOver({
      semanticSearchBlock: async () => ({
        blocks: [{ ...block("h-11"), rootID: "doc-hot" }],
        matchedBlockCount: 1
      }),
      fullTextSearchBlock: async () => ({
        blocks: hotKw,
        matchedBlockCount: 12
      })
    }) as WorkflowApi;

    const capped = await searchWorkflow(api, { query: "q", pageSize: 10, groupByDoc: true });
    expect(DEFAULT_CHILDREN_PER_DOC).toBe(5);
    expect(capped.results[0]).toMatchObject({
      rootID: "doc-hot",
      source: "both",
      childrenTotal: 12,
      omittedChildrenCount: 7
    });
    expect((capped.results[0] as { children: unknown[] }).children).toHaveLength(5);

    const uncapped = await searchWorkflow(api, {
      query: "q",
      pageSize: 10,
      groupByDoc: true,
      childrenPerDoc: 0
    });
    expect(uncapped.results[0]).toMatchObject({
      childrenTotal: 12,
      omittedChildrenCount: 0
    });
    expect((uncapped.results[0] as { children: unknown[] }).children).toHaveLength(12);

    const write = vi.fn(() => true);
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();
    await cli.parseAsync([
      "node", "sy", "workflow", "search",
      "--query", "q", "--group-by", "doc", "--children-per-doc", "3", "--json"
    ]);
    const payload = parseWritten(write, 0) as { data: { results: { childrenTotal: number; omittedChildrenCount: number; children: unknown[] }[] } };
    expect(payload.data.results[0].children).toHaveLength(3);
    expect(payload.data.results[0].childrenTotal).toBe(12);
    expect(payload.data.results[0].omittedChildrenCount).toBe(9);
  });

  it("summarizes candidate-window notebook facets without changing fused result order", async () => {
    const semantic = [
      { ...block("a1", "box-a"), rootID: "doc-a1" },
      { ...block("b1", "box-b"), rootID: "doc-b1" },
      { ...block("c1", "box-c"), rootID: "doc-c1" }
    ];
    const keyword = [
      { ...block("a1", "box-a"), rootID: "doc-a1" },
      { ...block("a2", "box-a"), rootID: "doc-a2" },
      { ...block("a3", "box-a"), rootID: "doc-a3" }
    ];
    const api = workflowApiOver({
      semanticSearchBlock: async () => ({ blocks: semantic, matchedBlockCount: 3 }),
      fullTextSearchBlock: async () => ({ blocks: keyword, matchedBlockCount: 3 })
    }) as WorkflowApi;
    const result = await searchWorkflow(api, { query: "x", pageSize: 2, groupByDoc: true });
    expect(result.results.map((item) => item.rootID)).toEqual(["doc-a1", "doc-b1"]);
    expect(result.facets).toMatchObject({
      scope: "candidate-window",
      byNotebook: [
        { box: "box-a", candidateDocs: 3, returnedDocs: 1 },
        { box: "box-b", candidateDocs: 1, returnedDocs: 1 },
        { box: "box-c", candidateDocs: 1, returnedDocs: 0 }
      ]
    });
    expect(result.facets.otherNotebooks).toBeUndefined();

    const many = Array.from({ length: 11 }, (_, i) => ({
      ...block(`n${i}`, `box-${String(i).padStart(2, "0")}`),
      rootID: `doc-${i}`
    }));
    const capped = await searchWorkflow(
      workflowApiOver({
        semanticSearchBlock: async () => ({ blocks: many, matchedBlockCount: 11 }),
        fullTextSearchBlock: async () => ({ blocks: [], matchedBlockCount: 0 })
      }) as WorkflowApi,
      { query: "x", pageSize: 10, groupByDoc: true }
    );
    expect(capped.results.map((item) => item.id)).toEqual(many.slice(0, 10).map((item) => item.id));
    expect(capped.facets.byNotebook).toHaveLength(10);
    expect(capped.facets.otherNotebooks).toBe(1);
  });

  it("labels SiYuan conflict copies without hiding or reranking them", async () => {
    const conflictPath = "/01拆分计划 (Conflicted 2026-10-24 11:41:23)";
    const conflictDoc = {
      ...block("c1"),
      type: "NodeDocument",
      hPath: "/",
      fcontent: "01拆分计划 (Conflicted 2026-10-24 11:41:23)",
      content: "<mark>01拆分计划 (Conflicted 2026-10-24 11:41:23)</mark>"
    };
    const conflictBlock = { ...block("c2"), hPath: conflictPath };
    const feelings = {
      ...block("ok1"),
      type: "NodeDocument",
      hPath: "/journal/",
      fcontent: "Conflicted feelings",
      content: "Conflicted feelings"
    };
    const quoted = {
      ...block("ok2"),
      type: "NodeParagraph",
      hPath: "/notes/sync",
      content: "See 01拆分计划 (Conflicted 2026-10-24 11:41:23) for the stale copy"
    };
    const result = await searchWorkflow(
      workflowApiOver({
        semanticSearchBlock: async () => ({
          blocks: [conflictDoc, conflictBlock, feelings, quoted],
          matchedBlockCount: 4
        }),
        fullTextSearchBlock: async () => ({ blocks: [], matchedBlockCount: 0 })
      }) as WorkflowApi,
      { query: "拆分计划", pageSize: 10 }
    );
    expect(result.results.map((item) => item.id)).toEqual(["c1", "c2", "ok1", "ok2"]);
    expect(result.results[0]).toMatchObject({ id: "c1", conflictCopy: true });
    expect(result.results[1]).toMatchObject({ id: "c2", conflictCopy: true });
    expect(result.results[2].conflictCopy).toBeUndefined();
    expect(result.results[3].conflictCopy).toBeUndefined();
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: "CONFLICT_COPIES_PRESENT" }));
    expect(isConflictCopyBlock({
      type: "NodeDocument",
      hPath: "/09 技术工具/",
      ial: '{: id="x" title="01拆分计划 (Conflicted 2026-10-24 11:41:23)"}',
      content: ""
    })).toBe(true);
    expect(isConflictCopyBlock({
      type: "NodeParagraph",
      hPath: "/notes",
      content: "Conflicted feelings about the merge"
    })).toBe(false);
  });

  it("tightens multi-term and partial-index warning copy without dropping codes or suggestedQuery", async () => {
    const result = await searchWorkflow(
      workflowApiOver({
        getEmbeddingStat: async () => statOver({ indexed: 90, ignoredByLen: 8, ignoredByConfig: 2 }),
        semanticSearchBlock: async () => ({ blocks: [block("s1")], matchedBlockCount: 1 }),
        fullTextSearchBlock: async () => ({ blocks: [], matchedBlockCount: 0 })
      }) as WorkflowApi,
      { query: "量子咖啡机 采购负责人", pageSize: 10 }
    );
    const byCode = Object.fromEntries(result.warnings.map((warning) => [warning.code, warning.message]));
    expect(result.suggestedQuery).toBe("量子咖啡机 OR 采购负责人");
    expect(byCode.MULTI_TERM_KEYWORD_ZERO).toContain("Only retry");
    expect(byCode.MULTI_TERM_KEYWORD_ZERO).toContain("do not cover your question");
    expect(byCode.SEMANTIC_INDEX_COVERAGE_PARTIAL).toContain("Keyword search still covers");
  });
});
