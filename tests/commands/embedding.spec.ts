import { afterEach, describe, expect, it, vi } from "vitest";
import type { AxiosResponse } from "axios";
import { createCli } from "../../src/cli.js";
import { SiyuanClient } from "../../src/core/client.js";
import type { EmbeddingApi } from "../../src/commands/embedding.js";

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

const sampleConf = {
  conf: {
    ai: {
      openAI: { apiKey: "openai-secret", apiBaseURL: "https://api.openai.com/v1" },
      embedding: {
        enabled: true,
        apiKey: "embed-secret",
        baseURL: "http://127.0.0.1:8230/v1",
        name: "granite-embedding-97M-multilingual-r2-Q8_0.gguf",
        timeout: 30,
        dimensions: 0,
        concurrency: 1,
        batchSize: 10
      },
      rerank: {
        enabled: true,
        apiKey: "rerank-secret",
        candidateCount: 15,
        endpoint: "http://127.0.0.1:8220/v1/rerank",
        name: "qwen3-reranker-0.6b-q8_0"
      }
    }
  }
};

function stubEmbeddingApi(overrides: Partial<EmbeddingApi> = {}): EmbeddingApi {
  return {
    getConf: vi.fn(async () => sampleConf),
    setAI: vi.fn(async (ai) => ai),
    testEmbeddingModel: vi.fn(async () => ({ matched: true, msg: "" })),
    getEmbeddingStat: vi.fn(async () => ({
      enabled: true,
      indexed: 3,
      pending: 0,
      failed: 0
    })),
    reindexEmbedding: vi.fn(async () => null),
    retryFailedEmbedding: vi.fn(async () => null),
    semanticSearchBlock: vi.fn(async (input) => ({ blocks: [], input })),
    ...overrides
  };
}

function parseWritten(write: ReturnType<typeof vi.fn>, call = 0): unknown {
  const raw = write.mock.calls[call]?.[0];
  expect(typeof raw).toBe("string");
  return JSON.parse(String(raw));
}

describe("embedding commands", () => {
  it("gets embedding config with the api key redacted", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi();
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "embedding", "get", "--json"]);

    const payload = parseWritten(write) as {
      ok: boolean;
      command: string;
      data: Record<string, unknown>;
    };
    expect(payload.ok).toBe(true);
    expect(payload.command).toBe("embedding.get");
    expect(payload.data).toEqual({
      enabled: true,
      baseURL: "http://127.0.0.1:8230/v1",
      name: "granite-embedding-97M-multilingual-r2-Q8_0.gguf",
      timeout: 30,
      dimensions: 0,
      concurrency: 1,
      batchSize: 10,
      apiKeySet: true,
      rerank: {
        enabled: true,
        candidateCount: 15,
        apiKeySet: true
      }
    });
    expect(JSON.stringify(payload)).not.toContain("embed-secret");
    expect(JSON.stringify(payload)).not.toContain("openai-secret");
    expect(JSON.stringify(payload)).not.toContain("rerank-secret");
  });

  it("merges embedding set onto the full AI object", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi();
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "embedding",
      "set",
      "--enable",
      "--api-base-url",
      "http://127.0.0.1:8230/v1",
      "--model",
      "local-97m",
      "--api-key",
      "local",
      "--dimensions",
      "0",
      "--json"
    ]);

    expect(api.setAI).toHaveBeenCalledWith({
      openAI: { apiKey: "openai-secret", apiBaseURL: "https://api.openai.com/v1" },
      embedding: {
        enabled: true,
        apiKey: "local",
        baseURL: "http://127.0.0.1:8230/v1",
        name: "local-97m",
        timeout: 30,
        dimensions: 0,
        concurrency: 1,
        batchSize: 10
      },
      rerank: {
        enabled: true,
        apiKey: "rerank-secret",
        candidateCount: 15,
        endpoint: "http://127.0.0.1:8220/v1/rerank",
        name: "qwen3-reranker-0.6b-q8_0"
      }
    });

    const payload = parseWritten(write) as { data: Record<string, unknown> };
    expect(payload.data.apiKeySet).toBe(true);
    expect(payload.data).not.toHaveProperty("apiKey");
    expect(JSON.stringify(payload)).not.toContain("embed-secret");
  });

  it("patches rerank candidate count without touching embedding fields", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi();
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "embedding",
      "set",
      "--rerank-candidate-count",
      "8",
      "--json"
    ]);

    expect(api.setAI).toHaveBeenCalledWith({
      openAI: { apiKey: "openai-secret", apiBaseURL: "https://api.openai.com/v1" },
      embedding: {
        enabled: true,
        apiKey: "embed-secret",
        baseURL: "http://127.0.0.1:8230/v1",
        name: "granite-embedding-97M-multilingual-r2-Q8_0.gguf",
        timeout: 30,
        dimensions: 0,
        concurrency: 1,
        batchSize: 10
      },
      rerank: {
        enabled: true,
        apiKey: "rerank-secret",
        candidateCount: 8,
        endpoint: "http://127.0.0.1:8220/v1/rerank",
        name: "qwen3-reranker-0.6b-q8_0"
      }
    });

    const payload = parseWritten(write) as { data: { rerank: { candidateCount: number } } };
    expect(payload.data.rerank.candidateCount).toBe(8);
    expect(JSON.stringify(payload)).not.toContain("rerank-secret");
  });

  it("keeps root-level connection flags out of the embedding provider config", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi();
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "--base-url",
      "http://127.0.0.1:6806",
      "embedding",
      "set",
      "--enable",
      "--api-key",
      "local",
      "--json"
    ]);

    expect(api.setAI).toHaveBeenCalledTimes(1);
    const merged = (api.setAI as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as {
      embedding: { baseURL: string; apiKey: string; enabled: boolean };
    };
    expect(merged.embedding.enabled).toBe(true);
    expect(merged.embedding.apiKey).toBe("local");
    expect(merged.embedding.baseURL).not.toBe("http://127.0.0.1:6806");
  });

  it("rejects enable and disable together", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi();
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "embedding",
      "set",
      "--enable",
      "--disable",
      "--json"
    ]);

    expect(process.exitCode).toBe(1);
    expect(api.setAI).not.toHaveBeenCalled();
    const payload = parseWritten(write) as { error: { code: string } };
    expect(payload.error.code).toBe("VALIDATION_CONFLICTING_OPTIONS");
  });

  it("rejects enabling with an empty api key", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi({
      getConf: vi.fn(async () => ({
        conf: {
          ai: {
            embedding: {
              enabled: false,
              apiKey: "",
              baseURL: "http://127.0.0.1:8230/v1",
              name: "local-97m"
            }
          }
        }
      }))
    });
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "embedding", "set", "--enable", "--json"]);

    expect(process.exitCode).toBe(1);
    expect(api.setAI).not.toHaveBeenCalled();
    const payload = parseWritten(write) as { error: { code: string } };
    expect(payload.error.code).toBe("EMBEDDING_CONFIG_INVALID");
  });

  it("fails embedding test when the kernel reports unmatched", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi({
      testEmbeddingModel: vi.fn(async () => ({
        matched: false,
        msg: "Please configure the embedding API key"
      }))
    });
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "embedding", "test", "--json"]);

    expect(process.exitCode).toBe(1);
    const payload = parseWritten(write) as {
      ok: boolean;
      error: { code: string; message: string };
    };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("EMBEDDING_TEST_FAILED");
    expect(payload.error.message).toContain("embedding API key");
  });

  it("passes search query and pagination to semanticSearchBlock", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi();
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "embedding",
      "search",
      "--query",
      "富士山",
      "--notebook",
      "nb-1",
      "--page",
      "2",
      "--page-size",
      "5",
      "--json"
    ]);

    expect(api.semanticSearchBlock).toHaveBeenCalledWith({
      query: "富士山",
      notebook: "nb-1",
      page: 2,
      pageSize: 5
    });
  });

  it("passes parsed --types to semanticSearchBlock and rejects unknown block types", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi();
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "embedding",
      "search",
      "--query",
      "富士山",
      "--types",
      "document,heading",
      "--json"
    ]);

    expect(api.semanticSearchBlock).toHaveBeenCalledWith({
      query: "富士山",
      notebook: undefined,
      types: { document: true, heading: true },
      page: 1,
      pageSize: 10
    });

    await cli.parseAsync([
      "node",
      "sy",
      "embedding",
      "search",
      "--query",
      "富士山",
      "--types",
      "unknownType",
      "--json"
    ]);
    expect(process.exitCode).toBe(1);
    const errPayload = parseWritten(write, 1) as { error: { code: string } };
    expect(errPayload.error.code).toBe("VALIDATION_INVALID_OPTION");
  });

  it("rejects an empty search query", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi();
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "embedding", "search", "--query", "  ", "--json"]);

    expect(process.exitCode).toBe(1);
    expect(api.semanticSearchBlock).not.toHaveBeenCalled();
    const payload = parseWritten(write) as { error: { code: string; message: string } };
    expect(payload.error.code).toBe("VALIDATION_INVALID_OPTION");
    expect(payload.error.message).toBe("--query must be a non-empty string");
  });

  it("reports indexer stat and accepts reindex/retry", async () => {
    const write = vi.fn(() => true);
    const api = stubEmbeddingApi();
    const cli = createCli({ embeddingApi: api, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "embedding", "stat", "--json"]);
    await cli.parseAsync(["node", "sy", "embedding", "reindex", "--json"]);
    await cli.parseAsync(["node", "sy", "embedding", "retry", "--json"]);

    expect(api.getEmbeddingStat).toHaveBeenCalledTimes(1);
    expect(api.reindexEmbedding).toHaveBeenCalledTimes(1);
    expect(api.retryFailedEmbedding).toHaveBeenCalledTimes(1);

    const reindex = parseWritten(write, 1) as { data: { accepted: boolean } };
    const retry = parseWritten(write, 2) as { data: { accepted: boolean } };
    expect(reindex.data).toEqual({ accepted: true });
    expect(retry.data).toEqual({ accepted: true });
  });
});

describe("siyuan client embedding operations", () => {
  it("posts embedding payloads to official kernel endpoints", async () => {
    const post = vi.fn(async (_endpoint: string, _body: unknown) => {
      const response: AxiosResponse<{
        code: number;
        msg: string;
        data: { ok: boolean };
      }> = {
        data: {
          code: 0,
          msg: "ok",
          data: { ok: true }
        },
        status: 200,
        statusText: "OK",
        headers: {},
        config: { headers: {} }
      };
      return response;
    });
    const client = new SiyuanClient({ post } as never);

    await client.getConf();
    await client.setAI({ embedding: { enabled: true } });
    await client.testEmbeddingModel();
    await client.getEmbeddingStat();
    await client.semanticSearchBlock({
      query: "富士山",
      notebook: "nb-1",
      page: 1,
      pageSize: 10
    });
    await client.reindexEmbedding();
    await client.retryFailedEmbedding();

    expect(post).toHaveBeenNthCalledWith(1, "/api/system/getConf", {});
    expect(post).toHaveBeenNthCalledWith(2, "/api/setting/setAI", {
      embedding: { enabled: true }
    });
    expect(post).toHaveBeenNthCalledWith(3, "/api/ai/testEmbeddingModel", {});
    expect(post).toHaveBeenNthCalledWith(4, "/api/ai/embeddingStat", {});
    expect(post).toHaveBeenNthCalledWith(5, "/api/search/semanticSearchBlock", {
      query: "富士山",
      paths: ["nb-1"],
      page: 1,
      pageSize: 10
    });
    expect(post).toHaveBeenNthCalledWith(6, "/api/ai/reindexEmbedding", {});
    expect(post).toHaveBeenNthCalledWith(7, "/api/ai/retryFailedEmbedding", {});
  });
});
