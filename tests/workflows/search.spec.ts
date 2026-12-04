import { afterEach, describe, expect, it, vi } from "vitest";
import { createCli } from "../../src/cli.js";
import { SiyuanCliError } from "../../src/core/errors.js";
import type { WorkflowApi } from "../../src/commands/workflow.js";
import { FUSION_FETCH_MIN, searchWorkflow } from "../../src/workflows/search.js";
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
      pageSize: FUSION_FETCH_MIN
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
      pageSize: FUSION_FETCH_MIN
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
});
