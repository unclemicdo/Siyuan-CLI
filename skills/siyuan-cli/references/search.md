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
- `--page-size <n>`: returned result count, default `10`. Engines are internally fetched deeper (max(n, 30)) so rank fusion has a pool to work over; fused results are truncated back to n. The semantic engine is still capped by the rerank candidate count.

### Output

- `engines.semantic` / `engines.keyword`: `{ok, count, matchedBlockCount, error}`. One engine failing (e.g. embedding unconfigured) does not fail the call — the other engine still returns.
- `confidence`: embedding index completeness from `embedding stat` (`indexComplete` false means semantic coverage is partial; treat low recall accordingly).
- `counts`: `{merged, both, semanticOnly, keywordOnly}` — describes the returned (truncated) results; `engines.*.count` is the per-engine return count.
- `results[]`: `id, box, rootID, hPath, type, content (with <mark>), updated, source` where `source` is `both` / `semantic` / `keyword`, ordered by reciprocal rank fusion (RRF, K=60) over both engines' ranks — agreement (`both`) dominates naturally; ties fall back to `both` → `semantic` → `keyword`. With `--group-by doc`, documents order by their best member's fused score and `children` keep the fused order.

## Signals and recovery

Every `workflow search` response carries the signals needed to decide the next step without guessing:

| Signal | Meaning | Next move |
|---|---|---|
| `engines.semantic.error.code = SEMANTIC_ENGINE_TIMEOUT` | embedding/rerank server slower than the budget | Proceed with the returned keyword results, or retry once with a higher `--semantic-timeout`; diagnose with `sy embedding test --json` |
| `engines.semantic.ok = false` (API error) | embedding unconfigured, dead, or unauthorized | Use the keyword results; confirm with `sy embedding get --json` / `sy embedding test --json` |
| `confidence.indexComplete = false` | semantic index still building or has failed blocks | Weight keyword hits higher; `sy embedding stat --json` shows pending/failed counts; `embedding reindex`/`retry` need explicit user authorization |
| `keywordOnly = 0` and `semanticOnly > 0` | the literal term does not appear verbatim; only the concept matched | Trust the semantic hits; narrow with `--notebook`/`--types` if too broad |
| `engines.semantic.count` stuck at a low ceiling | semantic results are capped by the rerank candidate count (workspace config, default 15) | Inspect with `sy embedding get --json` (`data.rerank.candidateCount`); raising it via `embedding set --rerank-candidate-count` is a persistent, confirmation-worthy change |
| both engines return 0 | nothing matched either way | In order: drop `--types`/`--notebook` filters → widen with `--method query` OR terms → `search block --method regex` on a looser pattern → `sql query` LIKE over name/alias/content → after recent writes, `sql flush` first |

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
