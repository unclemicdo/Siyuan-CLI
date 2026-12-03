# Embedding

Use this reference when the task is about SiYuan semantic search or the workspace embedding model through `sy`.

Do not use official SiYuan MCP or raw `/api/ai/*` HTTP for these operations. Use `sy embedding ... --json`.

## Fast lookup

- inspect current embedding config: `sy embedding get --json`
- test the configured model: `sy embedding test --json`
- indexer counts: `sy embedding stat --json`
- semantic search: `sy embedding search --query "<text>" --json`
- change config: `sy embedding set ... --json`
- rebuild index: `sy embedding reindex --json`
- retry failed blocks: `sy embedding retry --json`

`get` redacts `apiKey` and returns `apiKeySet` instead. Never print tokens.

`set`, `reindex`, and `retry` change production workspace state. Require explicit user authorization.

## Test the embedding model

### Command

`sy embedding test --json`

SiYuan's kernel returns `code=0` even when the probe fails. The CLI treats `matched !== true` as `EMBEDDING_TEST_FAILED` and exits 1.

Empty `apiKey` is treated by SiYuan as unconfigured, including local llama-server. Use a dummy key such as `local`.

## Semantic search

### Command

`sy embedding search --query "<text>" --json`

### Key parameters

- `--query <text>`: required query
- `--notebook <id>`: optional notebook filter; sent as kernel `paths` (the endpoint has no `notebook` field)
- `--page <n>`: default `1`
- `--page-size <n>`: default `10`

### Example

```bash
sy embedding search --query "富士山" --json
```

## Change embedding config

`embedding set` loads `/api/system/getConf`, merges `ai.embedding`, and posts the full `ai` object to `/api/setting/setAI`. Sending only embedding fields would wipe other AI settings.

### Command

`sy embedding set --enable --api-base-url <url> --model <name> --api-key <key> --json`

### Key parameters

- `--enable` / `--disable`
- `--api-base-url <url>`: OpenAI-compatible embeddings endpoint, for example `http://[REDACTED_IP]:8230/v1`. Not `--base-url`: that root-level flag (passed before the subcommand) points the CLI at the SiYuan kernel.
- `--model <name>`: model name the provider expects
- `--api-key <key>`: required when enabling; dummy `local` is enough for llama-server
- `--dimensions <n>`: `0` means provider default
- `--api-timeout <seconds>`
- `--rerank-candidate-count <n>`: persistent workspace config (confirmation-worthy, affects GUI too). It is both the semantic recall ceiling — every semantic query returns at most this many blocks — and the rerank inference pool, so raising it increases recall and rerank latency roughly linearly. Inspect via `embedding get` (`data.rerank`).
- `--concurrency <n>`
- `--batch-size <n>`

### Example

```bash
sy embedding set --enable --api-base-url http://[REDACTED_IP]:8230/v1 --model granite-embedding-97M-multilingual-r2-Q8_0.gguf --api-key local --dimensions 0 --json
```

## Rerank candidate count

`sy embedding get --json` reports a `rerank` summary: `{enabled, candidateCount, apiKeySet}`. `candidateCount` (workspace default 15) caps semantic search results — `--page-size` or pagination cannot exceed it — and sets the rerank pool, the dominant semantic latency component. Changing it via `embedding set --rerank-candidate-count <n>` is a persistent global config change: authorize explicitly, and do not treat it as a per-query knob.
