import { afterEach, describe, expect, it, vi } from "vitest";
import { createCli } from "../../src/cli.js";
import { SiyuanCliError } from "../../src/core/errors.js";
import type { WorkflowApi } from "../../src/commands/workflow.js";
import { searchWorkflow } from "../../src/workflows/search.js";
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

  it("maps notebook and types filters into both engines without kernel groupBy", async () => {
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
      query: "会议记录",
      notebook: "nb-1",
      types: { document: true },
      page: 1,
      pageSize: 10
    });
    expect(fullTextSearchBlock).toHaveBeenCalledWith({
      query: "会议记录",
      method: 0,
      notebook: "nb-1",
      types: { document: true },
      page: 1,
      pageSize: 10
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
});
