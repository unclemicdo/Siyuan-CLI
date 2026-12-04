# Recovery by observed signal

Inspect `error.code` and `error.details` first. Choose the relevant row; there is no mandatory configuration → connectivity → query diagnostic ladder. Retry only after a justified change. A successful empty search differs from an engine failure or truncated context.

| Signal | Next action |
| --- | --- |
| `CONFIG_MISSING_TOKEN`, `CONFIG_INVALID_*` | Check the existing profile/environment configuration. Tokens belong in configuration, not a guessed `--token` flag. Test `system version` once after correction. |
| `API_NETWORK_ERROR` | Check reachability and configured kernel target/timeout. Repeating alternate queries cannot repair a refused connection. |
| `API_RESPONSE_ERROR` | Inspect endpoint and `response_code`; distinguish invalid input, permissions, and kernel compatibility. Do not assume every API error is a network failure. |
| `API_INVALID_RESPONSE` | Treat the result as unavailable, not zero hits. Check target/version and response contract. |
| `SQL_UNSAFE` | Use read-only `SELECT`; never route SQL writes through another command to bypass rejection. |
| `VALIDATION_INVALID_OPTION`, unknown option/command | Inspect the specific `--help`; check spelling and linked-build freshness. |
| `VALIDATION_MISSING_INPUT`, `VALIDATION_CONFLICTING_OPTIONS`, `VALIDATION_INVALID_JSON` | Supply stdin/file content, remove conflicting inputs, or correct JSON. |
| `VALIDATION_FILE_READ_FAILED` | Check whether the named file exists and is readable by the CLI. If a generated `/tmp`/`$TMPDIR` file is invisible, recreate it at a verified current-directory absolute path or use stdin. Do not presume every file error is sandboxing. |
| `VALIDATION_FILE_DELETE_FAILED` | The write may already have succeeded. Verify the target before retrying; repeating an append may duplicate content. Clean only the intended disposable file. |
| `VALIDATION_MISSING_OPTION`, `VALIDATION_UNSUPPORTED_OPTION` | Supply the required supported flag; `--force` does not grant authorization. Sprig rendering rejects `--var` / `--vars`. |
| `EMBEDDING_TEST_FAILED`, `EMBEDDING_CONFIG_INVALID` | Use [embedding.md](embedding.md) for provider/key/index-specific diagnosis; do not change configuration automatically. |
| `SEARCH_ALL_ENGINES_FAILED` | Inspect `error.details.engines`. Both failed; this is not “no information exists.” |
| Search `status: degraded` or an engine timeout | Continue with usable results; retry/diagnose the missing engine only if needed for the question. |
| `SEARCH_STAT_TIMEOUT` or unknown `confidence` | Results can still be used; do not claim known index coverage. |
| `READ_CONTEXT_ALL_FAILED` | Inspect per-target `error.details.errors`; correct stale ids or the underlying API problem. |
| `READ_CONTEXT_CHANGED` | The continuation revision is stale. Restart that block at offset 0. |
| Context `status: partial` | Inspect errors, `uncoveredIds`, omissions, and continuation. Read missing material only as needed; do not restart every successful read. |
| `EXPORT_RESOURCES_NOT_FOUND` | The document has no referenced assets; no transport retry is needed. |

For successful mutations followed by stale SQL/keyword results, call `sql flush --json` once before the dependent read. For failed multi-step/batch writes, inspect existing state and per-item results before repeating them.

Specialized command contracts live with their task: [search](search.md), [AV](av-rendering.md), [templates/files](recipes.md), [tags/refs/graphs](knowledge-management.md). Ask for user input when a target or required authorization is unresolved, or when service recovery requires their action; a failure alone is not a reason to ask before continuing independent work.
