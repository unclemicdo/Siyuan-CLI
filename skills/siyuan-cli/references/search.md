# Search

Use this reference when the task is about finding information in the workspace: keyword, query-syntax, SQL, or regex block search, or the hybrid semantic + keyword workflow.

Do not use raw `/api/search/*` HTTP or official SiYuan MCP for these. Use `sy search ...` / `sy workflow search ... --json`.

## Routing: pick the entry point

| Task | Command |
|---|---|
| Any "find information" question (default) | `sy workflow search --query "<text>" --json` |
| Composite questions (compare, aggregate across docs) | `sy workflow search --query "<text>" --group-by doc --json` |
| Exact doc title / name lookup | `sy search block --query "<title>" --types document --search-hpath --json` |
| Known regex shape | `sy search block --query "<regex>" --method regex --json` |
| SQL-shaped block search | `sy search block --query "SELECT * FROM blocks WHERE ..." --method sql --json` |
| Semantic-only search | `sy embedding search --query "<text>" --json` |
| Arbitrary read-only SQL analysis | `sy sql query --stmt "<sql>" --json` |

`workflow search` is the first call to make: it runs the semantic and keyword engines in parallel, merges by block id, and attributes each result's source. One response is enough to decide relevance — no retry loop.

## workflow search

### Command

`sy workflow search --query "<text>" --json`

- `--query <text>`: required, must be non-empty
- `--notebook <id>`: optional notebook filter (both engines)
- `--semantic-timeout <seconds>`: semantic engine time budget, default `10`. On timeout the engine degrades to `ok:false` with error code `SEMANTIC_ENGINE_TIMEOUT` and keyword results still return — the kernel's own embedding timeout defaults to 30s, which would otherwise stall the whole call.
- `--group-by doc`: group results by root document — the CLI groups flat engine results client-side into `{rootID, box, hPath, source, children[]}` per doc (kernel grouping is inconsistent across engines, so it is never relied upon).
- `--page-size <n>`: per-engine page size, default `10`

### Output

- `engines.semantic` / `engines.keyword`: `{ok, count, matchedBlockCount, error}`. One engine failing (e.g. embedding unconfigured) does not fail the call — the other engine still returns.
- `confidence`: embedding index completeness from `embedding stat` (`indexComplete` false means semantic coverage is partial; treat low recall accordingly).
- `counts`: `{merged, both, semanticOnly, keywordOnly}`.
- `results[]`: `id, box, rootID, hPath, type, content (with <mark>), updated, source` where `source` is `both` / `semantic` / `keyword`, ordered both → semantic → keyword.

## search block (escape hatch)
### Command

`sy search block --query "<text>" [--method keyword|query|sql|regex] --json`

### Key parameters

- `--method`: `keyword` (default), `query` (SiYuan query syntax like `会议 OR 纪要`), `sql`, `regex`. There is no `--method semantic`: the kernel's full-text endpoint claims method 4 is semantic but it does not run an embedding search — use `workflow search` or `embedding search`.
- `--notebook <id>`: both search endpoints have no `notebook` field; the CLI maps it to the kernel `paths` filter.
- `--types <csv>`: explicit block-type filter. Omitted means the kernel falls back to this workspace's search settings, which differ per workspace — pass `--types document` when you need deterministic doc-title search.
- `--search-hpath`: include document title matching.
- `--group-by doc`: group by document.
- `--order-by <n>`: kernel sort enum 0-4 (0 = default relevance; 1 and 3 reorder).
- `--page` / `--page-size`: pagination, defaults 1 / 10.

## Gotchas

- `--method sql` only accepts a single `SELECT` statement, and in practice only `SELECT * ...` returns rows: partial projections (`SELECT id, ...`) return a silent empty success on SiYuan 3.8.x. For arbitrary projections use `sql query`.
- An invalid regex returns a silent empty success from the kernel; the CLI pre-validates and exits 1 with `VALIDATION_INVALID_OPTION`.
- After recent writes, run `sql flush` before relying on keyword search freshness.
- `--group-by doc` results carry matched blocks under `children` of each document block.
