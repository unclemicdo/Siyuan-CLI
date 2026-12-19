# Embedding model and index

For general information finding, use `workflow search` and [search.md](search.md). Read this file for semantic-only queries, provider configuration, index state, or diagnosed semantic failures. Use the CLI rather than raw HTTP or official MCP.

| Need | Command |
| --- | --- |
| Semantic-only search | `sy embedding search --query "topic" --json` |
| Index counts | `sy embedding stat --json` |
| Redacted provider/rerank configuration | `sy embedding get --json` |
| Probe the configured model | `sy embedding test --json` |
| Change configuration | `sy embedding set ... --json` |
| Rebuild / retry indexing | `sy embedding reindex --json` / `sy embedding retry --json` |

Do not run every diagnostic for each query. Inspect a specific signal: `stat` for coverage, `get` for settings, `test` for a provider failure. `get` replaces secret values with `apiKeySet`; do not display keys.

## Search and coverage limits

`embedding search` accepts `--notebook`, `--types <csv>`, `--page`, and `--page-size`; verify less common flags with `--help`. Notebook filtering maps to kernel `paths`. The kernel semantic endpoint does **not** return similarity scores: any query returns nearest-neighbor candidates, including irrelevant or non-existent topics. Never use non-empty `embedding search` results as standalone proof that a fact exists — verify with keyword search, SQL, or source reads.

`embedding stat` includes indexed, pending, failed, and ignored counts. Ignored blocks (`ignoredByLen`, `ignoredByConfig`) are excluded from semantic retrieval even when `indexComplete` is `true`. A finished index is not a proof that a query is relevant or exhaustive.

`embedding get` returns `data.rerank: {enabled, candidateCount, apiKeySet}`. The candidate count bounds the kernel's semantic pool; larger page sizes do not remove that ceiling. Raising it can increase recall and processing cost; latency depends on the provider and workload, not a guaranteed linear formula.

## Authorized configuration changes

`set`, `reindex`, and `retry` persist workspace changes. Act only within the user's authorization. Use `embedding set --help` for all settings; relevant distinctions:

- Provider flags are `--api-base-url` / `--api-timeout`; root `--base-url` / `--timeout` configure the CLI's connection to the SiYuan kernel and belong before the subcommand.
- `--enable` needs a configured API key. For a provider that accepts a dummy value, `local` is sufficient; an empty key is treated as unconfigured by SiYuan. Use the user's existing credential mechanism for real keys.
- `--rerank-candidate-count` changes persistent configuration shared with the GUI; it is not a per-query search flag.
- The CLI merges `ai.embedding` into the existing full `ai` configuration before saving. Do not invent a partial raw-HTTP update or manually overwrite other settings.

`embedding test` converts kernel `matched !== true` (even with kernel `code=0`) into `EMBEDDING_TEST_FAILED`, exit 1. Use [recovery](error-handling.md) to distinguish model failure from missing CLI configuration.

For real provider keys, prefer `SIYUAN_EMBEDDING_API_KEY` or `embedding set --api-key-file <private-file>` (trimmed UTF-8, never echoed). The legacy inline `--api-key` remains for compatibility and dummy local keys; real inline keys can enter shell history/process arguments. Do not combine `--api-key` with `--api-key-file`.
