# Recovery by observed signal

Inspect `error.code` and `error.details` first. Choose the relevant row; there is no mandatory configuration → connectivity → query diagnostic ladder. Retry only after a justified change. A successful empty search differs from an engine failure or truncated context.

| Signal | Next action |
| --- | --- |
| `CONFIG_INSECURE_HTTP` | Use HTTPS. Only for a known trusted encrypted tunnel, explicitly configure `SIYUAN_ALLOW_INSECURE_HTTP=1` or profile `allowInsecureHttp:true`; do not silently weaken transport. |
| `FILE_UNSAFE_PATH` | Managed storage rejected a name, link, ownership, or directory boundary. Use a new regular managed file; do not retry with `--overwrite` to bypass it. |
| `CONFIG_MISSING_TOKEN`, `CONFIG_INVALID_*` | Check the existing profile/environment configuration. Tokens belong in configuration, not a guessed `--token` flag. Test `system version` once after correction. |
| `API_NETWORK_ERROR` | Check reachability and configured kernel target/timeout. Repeating alternate queries cannot repair a refused connection. |
| `API_RESPONSE_ERROR` | Inspect endpoint and `response_code`; distinguish invalid input, permissions, and kernel compatibility. Do not assume every API error is a network failure. |
| `API_INVALID_RESPONSE` | Treat the result as unavailable, not zero hits. Check target/version and response contract. |
| `SQL_UNSAFE` | Use read-only `SELECT`; never route SQL writes through another command to bypass rejection. |
| SQL `meta.truncated: true` / `data.truncated: true` | Kernel applied its default 64-row cap. Do not treat rows as complete; add an explicit `LIMIT` or use `SELECT count(*)`. See [search.md](search.md#explicit-matching-and-sql). |
| `VALIDATION_INVALID_OPTION`, unknown option/command | Inspect the specific `--help`; check spelling and linked-build freshness. |
| `VALIDATION_MISSING_INPUT`, `VALIDATION_CONFLICTING_OPTIONS`, `VALIDATION_INVALID_JSON` | Supply stdin/file content, remove conflicting inputs, or correct JSON. |
| `VALIDATION_FILE_READ_FAILED` | Check whether the named file exists and is readable by the CLI. If a generated `/tmp`/`$TMPDIR` file is invisible, recreate it at a verified current-directory absolute path or use stdin. Do not presume every file error is sandboxing. |
| `VALIDATION_FILE_DELETE_FAILED` | Use [write recovery](writes-files-exports.md#write-recovery-and-visibility) before repeating a mutation; cleanup did not roll it back. |
| `VALIDATION_MISSING_OPTION`, `VALIDATION_UNSUPPORTED_OPTION` | Inspect the specific command contract; for unsupported template variables use [templates](writes-files-exports.md#templates). Authorization boundaries remain in SKILL.md. |
| `EMBEDDING_TEST_FAILED`, `EMBEDDING_CONFIG_INVALID` | Use [embedding.md](embedding.md) for provider/key/index-specific diagnosis; do not change configuration automatically. |
| `SEARCH_ALL_ENGINES_FAILED`, degraded/timeout/unknown index signals | Follow [search result signals](search.md#hybrid-search-controls-and-result-signals); use surviving evidence when available. |
| `READ_CONTEXT_ALL_FAILED`, `READ_CONTEXT_CHANGED`, partial context | Follow [context recovery and continuation](search.md#batch-context-and-continuation), using per-target diagnostics. |
| `EXPORT_RESOURCES_NOT_FOUND` | Use the [export boundary](writes-files-exports.md#files-assets-and-export-boundaries); retrying transport does not create missing references. |

For stale reads or a failed multi-step mutation, use [write recovery and visibility](writes-files-exports.md#write-recovery-and-visibility).

Specialized command contracts live with their task: [search](search.md), [AV](av-rendering.md), [templates/files](writes-files-exports.md), [tags/refs/graphs](tags-links-graphs.md). Ask for user input when a target or required authorization is unresolved, or when service recovery requires their action; a failure alone is not a reason to ask before continuing independent work.
