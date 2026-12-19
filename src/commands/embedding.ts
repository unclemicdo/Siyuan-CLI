import { Command } from "commander";
import { SiyuanCliError } from "../core/errors.js";
import { formatFailure, formatSuccess } from "../core/output.js";
import { readTextFile } from "../utils/text-input.js";
import { parseTypesCsv } from "../utils/search-args.js";

export interface SemanticSearchInput {
  query: string;
  notebook?: string;
  types?: Record<string, boolean>;
  page: number;
  pageSize: number;
}

export interface EmbeddingSetInput {
  enable?: boolean;
  disable?: boolean;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  timeout?: number;
  dimensions?: number;
  concurrency?: number;
  batchSize?: number;
  rerankCandidateCount?: number;
}

export interface PublicEmbeddingConfig {
  enabled: boolean;
  baseURL: string;
  name: string;
  timeout: number;
  dimensions: number;
  concurrency: number;
  batchSize: number;
  apiKeySet: boolean;
  rerank: {
    enabled: boolean;
    candidateCount: number;
    apiKeySet: boolean;
  };
}

export interface EmbeddingApi {
  getConf: () => Promise<unknown>;
  setAI: (ai: Record<string, unknown>) => Promise<unknown>;
  testEmbeddingModel: () => Promise<unknown>;
  getEmbeddingStat: () => Promise<unknown>;
  reindexEmbedding: () => Promise<unknown>;
  retryFailedEmbedding: () => Promise<unknown>;
  semanticSearchBlock: (input: SemanticSearchInput) => Promise<unknown>;
}

export interface EmbeddingCommandDeps {
  embeddingApi: EmbeddingApi;
  write: (value: string) => boolean;
}

export function registerEmbeddingCommands(
  program: Command,
  deps: EmbeddingCommandDeps
): void {
  const embedding = program.command("embedding");

  embedding
    .command("get")
    .description("Show redacted embedding and rerank configuration")
    .option("--json")
    .action(async (options: { json?: boolean }) => {
      await executeCommand({
        command: "embedding.get",
        json: options.json,
        action: async () =>
          publicEmbedding(
            await loadEmbedding(deps.embeddingApi),
            await loadRerank(deps.embeddingApi)
          ),
        write: deps.write
      });
    });

  embedding
    .command("set")
    .description("Update embedding or rerank settings (requires user authorization)")
    .option("--enable")
    .option("--disable")
    .option("--api-base-url <url>")
    .option("--model <name>")
    .option("--api-key <key>", "Legacy inline key; prefer --api-key-file or SIYUAN_EMBEDDING_API_KEY")
    .option("--api-key-file <path>", "Read the key from a private local file")
    .option("--api-timeout <seconds>")
    .option("--dimensions <n>")
    .option("--concurrency <n>")
    .option("--batch-size <n>")
    .option("--rerank-candidate-count <n>")
    .option("--json")
    .action(
      async (options: {
        enable?: boolean;
        disable?: boolean;
        apiBaseUrl?: string;
        model?: string;
        apiKey?: string;
        apiKeyFile?: string;
        apiTimeout?: string;
        dimensions?: string;
        concurrency?: string;
        batchSize?: string;
        rerankCandidateCount?: string;
        json?: boolean;
      }) => {
        await executeCommand({
          command: "embedding.set",
          json: options.json,
          action: () =>
            setEmbedding(deps.embeddingApi, {
              enable: options.enable,
              disable: options.disable,
              baseUrl: options.apiBaseUrl,
              model: options.model,
              apiKey: resolveEmbeddingKey(options),
              timeout: parseOptionalInt(options.apiTimeout, "--api-timeout", {
                min: 1
              }),
              dimensions: parseOptionalInt(options.dimensions, "--dimensions", {
                min: 0
              }),
              concurrency: parseOptionalInt(options.concurrency, "--concurrency", {
                min: 1
              }),
              batchSize: parseOptionalInt(options.batchSize, "--batch-size", {
                min: 1
              }),
              rerankCandidateCount: parseOptionalInt(
                options.rerankCandidateCount,
                "--rerank-candidate-count",
                { min: 1 }
              )
            }),
          write: deps.write
        });
      }
    );

  embedding
    .command("test")
    .description("Probe connectivity and model matching of the configured embedding provider")
    .option("--json")
    .action(async (options: { json?: boolean }) => {
      await executeCommand({
        command: "embedding.test",
        json: options.json,
        action: async () => {
          const data = asRecord(await deps.embeddingApi.testEmbeddingModel());
          if (data.matched !== true) {
            throw new SiyuanCliError(
              "EMBEDDING_TEST_FAILED",
              typeof data.msg === "string" && data.msg
                ? data.msg
                : "Embedding model test did not match",
              {
                matched: data.matched === true,
                msg: typeof data.msg === "string" ? data.msg : ""
              }
            );
          }
          return data;
        },
        write: deps.write
      });
    });

  embedding
    .command("stat")
    .description("Show embedding index coverage (indexed, pending, failed, ignored)")
    .option("--json")
    .action(async (options: { json?: boolean }) => {
      await executeCommand({
        command: "embedding.stat",
        json: options.json,
        action: () => deps.embeddingApi.getEmbeddingStat(),
        write: deps.write
      });
    });

  embedding
    .command("search")
    .description("Semantic-only nearest-neighbor search without similarity scores (candidates only; prefer workflow search)")
    .requiredOption("--query <text>", "semantic search query")
    .option("--notebook <id>", "restrict search to one notebook id")
    .option("--types <csv>", "block types, e.g. document,heading")
    .option("--page <n>", "page number", "1")
    .option("--page-size <n>", "page size", "10")
    .option("--json", "wrap output in the standard CLI JSON envelope")
    .action(
      async (options: {
        query: string;
        notebook?: string;
        types?: string;
        page: string;
        pageSize: string;
        json?: boolean;
      }) => {
        await executeCommand({
          command: "embedding.search",
          json: options.json,
          action: () => {
            if (options.query.trim().length === 0) {
              throw new SiyuanCliError(
                "VALIDATION_INVALID_OPTION",
                "--query must be a non-empty string"
              );
            }
            const types = parseTypesCsv(options.types);
            return deps.embeddingApi.semanticSearchBlock({
              query: options.query,
              notebook: options.notebook,
              ...(types !== undefined ? { types } : {}),
              page: parseRequiredInt(options.page, "--page", { min: 1 }),
              pageSize: parseRequiredInt(options.pageSize, "--page-size", {
                min: 1
              })
            });
          },
          write: deps.write
        });
      }
    );

  embedding
    .command("reindex")
    .description("Rebuild the embedding index (requires user authorization)")
    .option("--json")
    .action(async (options: { json?: boolean }) => {
      await executeCommand({
        command: "embedding.reindex",
        json: options.json,
        action: async () => {
          await deps.embeddingApi.reindexEmbedding();
          return { accepted: true };
        },
        write: deps.write
      });
    });

  embedding
    .command("retry")
    .description("Retry failed embedding blocks (requires user authorization)")
    .option("--json")
    .action(async (options: { json?: boolean }) => {
      await executeCommand({
        command: "embedding.retry",
        json: options.json,
        action: async () => {
          await deps.embeddingApi.retryFailedEmbedding();
          return { accepted: true };
        },
        write: deps.write
      });
    });
}

function resolveEmbeddingKey(options: { apiKey?: string; apiKeyFile?: string }): string | undefined {
  if (options.apiKey !== undefined && options.apiKeyFile !== undefined) {
    throw new SiyuanCliError("VALIDATION_CONFLICTING_OPTIONS", "Use either --api-key or --api-key-file");
  }
  const value = options.apiKeyFile !== undefined ? readTextFile(options.apiKeyFile).trim() :
    options.apiKey ?? process.env.SIYUAN_EMBEDDING_API_KEY;
  if (value !== undefined && !value.trim()) throw new SiyuanCliError("EMBEDDING_CONFIG_INVALID", "Embedding API key input must not be empty");
  return value?.trim();
}

async function setEmbedding(
  api: EmbeddingApi,
  input: EmbeddingSetInput
): Promise<PublicEmbeddingConfig> {
  if (input.enable && input.disable) {
    throw new SiyuanCliError(
      "VALIDATION_CONFLICTING_OPTIONS",
      "--enable and --disable cannot be used together"
    );
  }

  const hasPatch =
    input.enable === true ||
    input.disable === true ||
    input.baseUrl !== undefined ||
    input.model !== undefined ||
    input.apiKey !== undefined ||
    input.timeout !== undefined ||
    input.dimensions !== undefined ||
    input.concurrency !== undefined ||
    input.batchSize !== undefined ||
    input.rerankCandidateCount !== undefined;

  if (!hasPatch) {
    throw new SiyuanCliError(
      "VALIDATION_MISSING_OPTION",
      "embedding set requires at least one of --enable, --disable, --api-base-url, --model, --api-key, --api-timeout, --dimensions, --concurrency, --batch-size, or --rerank-candidate-count"
    );
  }

  const current = await loadAi(api);
  const embedding = asRecord(current.embedding);

  if (input.enable) {
    embedding.enabled = true;
  }
  if (input.disable) {
    embedding.enabled = false;
  }
  if (input.baseUrl !== undefined) {
    embedding.baseURL = input.baseUrl;
  }
  if (input.model !== undefined) {
    embedding.name = input.model;
  }
  if (input.apiKey !== undefined) {
    embedding.apiKey = input.apiKey;
  }
  if (input.timeout !== undefined) {
    embedding.timeout = input.timeout;
  }
  if (input.dimensions !== undefined) {
    embedding.dimensions = input.dimensions;
  }
  if (input.concurrency !== undefined) {
    embedding.concurrency = input.concurrency;
  }
  if (input.batchSize !== undefined) {
    embedding.batchSize = input.batchSize;
  }

  if (
    embedding.enabled === true &&
    typeof embedding.apiKey === "string" &&
    embedding.apiKey.length === 0
  ) {
    throw new SiyuanCliError(
      "EMBEDDING_CONFIG_INVALID",
      "SiYuan treats an empty embedding apiKey as unconfigured. Pass --api-key (a dummy value such as local is enough for llama-server)."
    );
  }

  if (embedding.enabled === true && typeof embedding.apiKey !== "string") {
    throw new SiyuanCliError(
      "EMBEDDING_CONFIG_INVALID",
      "SiYuan treats a missing embedding apiKey as unconfigured. Pass --api-key (a dummy value such as local is enough for llama-server)."
    );
  }

  current.embedding = embedding;
  if (input.rerankCandidateCount !== undefined) {
    const rerank = asRecord(current.rerank);
    rerank.candidateCount = input.rerankCandidateCount;
    current.rerank = rerank;
  }
  await api.setAI(current);
  return publicEmbedding(embedding, asRecord(current.rerank));
}

async function loadEmbedding(api: EmbeddingApi): Promise<Record<string, unknown>> {
  const ai = await loadAi(api);
  return asRecord(ai.embedding);
}

async function loadRerank(api: EmbeddingApi): Promise<Record<string, unknown>> {
  const ai = await loadAi(api);
  return asRecord(ai.rerank);
}

async function loadAi(api: EmbeddingApi): Promise<Record<string, unknown>> {
  const envelope = asRecord(await api.getConf());
  const conf = asRecord(envelope.conf);
  return asRecord(conf.ai);
}

function publicEmbedding(
  embedding: Record<string, unknown>,
  rerank: Record<string, unknown>
): PublicEmbeddingConfig {
  const apiKey = typeof embedding.apiKey === "string" ? embedding.apiKey : "";
  const rerankKey = typeof rerank.apiKey === "string" ? rerank.apiKey : "";
  return {
    enabled: Boolean(embedding.enabled),
    baseURL: typeof embedding.baseURL === "string" ? embedding.baseURL : "",
    name: typeof embedding.name === "string" ? embedding.name : "",
    timeout: typeof embedding.timeout === "number" ? embedding.timeout : 0,
    dimensions: typeof embedding.dimensions === "number" ? embedding.dimensions : 0,
    concurrency: typeof embedding.concurrency === "number" ? embedding.concurrency : 0,
    batchSize: typeof embedding.batchSize === "number" ? embedding.batchSize : 0,
    apiKeySet: apiKey.length > 0,
    rerank: {
      enabled: rerank.enabled === true,
      candidateCount:
        typeof rerank.candidateCount === "number" ? rerank.candidateCount : 0,
      apiKeySet: rerankKey.length > 0
    }
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

function parseOptionalInt(
  value: string | undefined,
  flag: string,
  bounds: { min: number }
): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  return parseRequiredInt(value, flag, bounds);
}

function parseRequiredInt(
  value: string,
  flag: string,
  bounds: { min: number }
): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < bounds.min) {
    throw new SiyuanCliError(
      "VALIDATION_INVALID_OPTION",
      `${flag} must be an integer >= ${bounds.min}`
    );
  }
  return parsed;
}

async function executeCommand(input: {
  command: string;
  json?: boolean;
  action: () => Promise<unknown>;
  write: (value: string) => boolean;
}): Promise<void> {
  try {
    const started = Date.now();
    const data = await input.action();
    const payload = formatSuccess(input.command, data, Date.now() - started);
    const output = input.json ? JSON.stringify(payload) : JSON.stringify(payload.data);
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
