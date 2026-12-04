---
name: siyuan-cli
description: Use when an agent needs to operate SiYuan through this repository's `sy` CLI instead of direct HTTP or MCP note writes, or when the user mentions SiYuan CLI, `sy` commands, command selection, `--json`, path/id resolution, AV work, template rendering, managed file staging, resource export, embedding / semantic search, workspace search (keyword, query syntax, SQL, regex, hybrid), or recovering from `CONFIG_*`, `API_*`, `SQL_*`, `EMBEDDING_*`, or other structured CLI failures.
---

# Siyuan CLI

Use this skill when the user wants work done through this repository's `sy` CLI rather than through direct HTTP calls or MCP tools.

## Defaults

- Prefer direct CLI execution over REPL for agent work.
- Prefer `--json` unless the user explicitly wants human-formatted output.
- Validate configuration early when the task depends on a live SiYuan target.
- Prefer the shortest reliable command path.
- If global `sy ...` is installed and available, prefer using it directly. For a linked development checkout, run `npm run build` after source changes; skill symlinks update immediately but `sy` executes `dist`, so stale builds can expose different flags and behavior.
- If global `sy ...` is not available, fall back to `npm run dev -- ...` only when the current working directory is this repository root.
- Prefer workflow commands when they remove orchestration without hiding important behavior.
- Prefer stdin heredoc (`<<'EOF'`) for all content writes — it avoids shell escaping, has no ARG_MAX limit, and requires a single tool call. All write commands (`doc create`, `block append/prepend/insert-before/insert-after/update`, `workflow doc-upsert`, `file put-*`, `template render-sprig`) support stdin input.
- Fall back to `--markdown-file` / `--data-file` / `--content-file` / `--append-file` / `--template-file` when the content exceeds ~256KB or is already stored in a file. Always pair with `--cleanup-input-file` when the input file is temporary.
- If the file was generated just for this run, write it under the current working directory, pass the absolute path to the CLI, and add `--cleanup-input-file` so successful writes remove the temporary file.
- If a mutation target is given as a readable path rather than an id, prefer `doc resolve-path` or `path doc-id` before block-level writes.
- Treat destructive mutations such as `doc remove`, `block remove`, `tag remove`, broad tag renames, and `embedding set` / `embedding reindex` / `embedding retry` as confirmation-worthy unless the user intent is already explicit.

## Boundaries

- Do not use this skill when the user explicitly wants direct SiYuan HTTP requests or MCP note tools.
- For embedding config, indexer status, and semantic search, use `sy embedding ...`. Do not use official SiYuan MCP.
- Do not assume `npm run dev -- ...` is available from arbitrary directories; it is a repository-root fallback, not a global command.

## Fast Routing

- Preflight live connectivity with `system version --json` when connectivity is uncertain; avoid repeating it for every query in a healthy session.
- Use `workflow doc-upsert` for path-based create-or-append writes.
- Use `doc create` with stdin heredoc when creating a new document with Markdown content. Fall back to `--markdown-file` only for content >256KB or already stored in a file.
- Use `block append`, `block update`, `block prepend`, `block insert-before`, or `block insert-after` with stdin heredoc when the target id is already known.
- Use `path doc-id`, `path doc-hpath`, `path doc-path`, `path block-doc`, `path block-root`, and `path block-hpath` for path/id resolution. Do not assume `path block-kramdown` exists.
- Use `av ...` for database or Attribute View reads and schema/cell changes. Do not fall back to SQL writes.
  - `av add-blocks`, `av remove-blocks`, `av add-detached-rows`, `av set-name` are available for AV row and metadata mutations.
  - For full AV creation workflow (document + AV block + columns), read `references/av-rendering.md`.
- Use `template render` only as the official SiYuan template API passthrough. Prefer `--mode preview|editorInsert` for the current contract; `--preview` remains as legacy equivalent of `--mode preview`. Pass `--http-confirm-token` only with `--mode editorInsert` when reusing a preview approval.
- Use `template render-sprig` only for raw sprig template rendering.
- After block/doc writes, call `sql flush --json` before any `sql query` that must observe those writes.
- Use `file ...` only for managed `cache`, `export`, and `report` scopes plus staging under `$TMPDIR/sy-cli/staging`.
- Use `asset upload` for file-to-asset ingestion.
- Use `export resources --id <doc-or-block-id>` to export assets referenced by a document tree.
- Use `av search --keyword` to discover databases globally. Use `av render --query` to filter rows inside one database by primary-key text.
- Use `av filter-sort --id <av-id> --block-id <block-id>` for saved filter/sort rules; `--block-id` is required by the official API.
- Use `ref backlinks` against `/api/ref/getBacklink2` (the legacy `/api/ref/getBacklink` route is gone). Prefer `--sort` / `--mention-sort` over the removed `--before-len`.
- Use `embedding test`, `embedding stat`, and `embedding search --query` for the workspace embedding model. Use `embedding get` to inspect config; it redacts `apiKey`.
- For known ids/paths, read or resolve directly; use title search for known titles and SQL/AV for structured questions. Use `workflow search --query` as the default topic-finding entry: it runs semantic and keyword engines in parallel, merges results with source attribution, and reports embedding index confidence. Use `search block --method keyword|query|sql|regex` for explicit matching and structured filters. Batch selected hits through `workflow read-context --ids <csv> --json` to get section/sibling context with sources and truncation signals. For composite questions, cover the required facts, read evidence, and search again only for concrete gaps; see `references/search.md`.

## High-Risk Gotchas

- `template render` requires both `--id` and `--path`, and `--path` must be a workspace filesystem absolute path such as `/workspace`. It is not an hpath like `/Notebook/Doc`. On SiYuan >= 3.8.1 the path must also live inside `<data>/templates/` (symlinks are resolved and rejected if they escape); any other path fails with "Path [...] is not in templates directory".
- `template render --mode` accepts only `preview` or `editorInsert`. Do not combine `--preview` with a non-preview `--mode`. `--http-confirm-token` is optional and only meaningful for the editor-insert handoff.
- `template render` and `template render-sprig` do not support CLI-side `--var` or `--vars`.
- Block writes can return before the SQL index catches up. If the next step is `sql query`, run `sql flush` first and wait for success.
- `av update-key` and `av set-name` still use `/api/transactions` because no public dedicated endpoints exist. Keep using them when they succeed on the target kernel; treat unexpected transaction failures as compatibility feedback, not as a cue to invent alternate write paths.
- In sandboxed agent environments, avoid `/tmp` and `$TMPDIR` for generated multiline input files. Different processes may resolve them differently. Use a current-working-directory absolute path instead.
- `file` is intentionally not arbitrary filesystem access. It only writes to managed `~/.cache/sy-cli/{cache,exports,reports}` (or `$XDG_CACHE_HOME/sy-cli/...`) and staging under `$TMPDIR/sy-cli/staging`.
- `export resources` is document-centric: it resolves the root document and exports only referenced assets. A document with no asset refs returns a structured not-found style failure instead of an empty success.
- `av set-cell` uses `--item-id` (the row/block id), not `--row-id`. SiYuan >= 3.8.1 rejects the legacy `rowID` request field, so any agent docs or scripts still passing `--row-id` must be migrated. The CLI still wraps plain text into the API value object for text-like fields; pass the correct `--value-type` and value shape for non-text fields.
- `av update-key` updates a field through `/api/transactions` (`updateAttrViewCol` for name/type, `setAttrViewColIcon` for icon). When only one of `--name`/`--type` is given the CLI resolves the other from `av keys` first; if the key cannot be resolved the command fails with a structured error.
- `av search` maps to `/api/av/searchAttributeView` and searches database names, not row contents. Do not pass `--id`/`--query`; use `--keyword` (and optional `--excludes` / `--include-view-matches`).
- `av primary-values` maps to `/api/av/getAttributeViewPrimaryKeyValues`. `av relation-keys` maps to `/api/av/searchAttributeViewRelationKey`.
- `block append`, `block prepend`, and `block insert` (with only `--parent-id`, no `--previous-id`/`--next-id`) require the target parent to be a container block (document root, list item, quote, etc.). SiYuan >= 3.8.1 rejects non-container parents as invalid nesting, where 3.6.x silently allowed them.
- `block update` on SiYuan >= 3.8.1 always rejects updates that would produce invalid parent-child structures (the new optional `lockType` flag defaults to `false`). Updates that previously "worked" into invalid structures now fail.
- `ref refresh` requires an admin token on SiYuan >= 3.8.1 (non-admin and read-only tokens are rejected); the CLI's normal admin configuration is unaffected.
- `graph global` / `graph local` only persist their `--conf` when the token is admin and not read-only on SiYuan >= 3.8.1; non-admin runs still return the graph but the configuration is not saved.
- `doc resolve-path` and `path doc-id` work with SiYuan document paths, not workspace filesystem `.sy` file paths.
- `embedding set` loads `getConf`, merges `ai.embedding`, and posts the full `ai` object. Do not invent a partial-update path. Empty embedding `apiKey` is treated as unconfigured even for local llama-server; use a dummy key such as `local`.
- `embedding test` maps kernel `matched:false` (still `code=0`) to `EMBEDDING_TEST_FAILED` and exit 1.
- `search block --method sql` accepts only a single `SELECT` statement and in practice returns rows only for `SELECT *`; the kernel silently returns empty for partial projections and never executes non-SELECT statements. Both search endpoints have no `notebook` field (the CLI maps `--notebook` to the kernel `paths` filter), and the full-text endpoint's `method=4` does not actually run a semantic search.
- `embedding set` provider flags are `--api-base-url` / `--api-timeout`. The root-level `--base-url` / `--timeout` configure the CLI's kernel connection and must be passed before the subcommand; a provider URL passed as `--base-url` makes every API call target the embedding server instead of the kernel. `--rerank-candidate-count` is persistent workspace config: it caps semantic search results and sizes the rerank pool — confirmation-worthy, never a per-query knob.

## AV (Attribute View) rendering

- AV table rendering requires a child block of type `av` (DOM `data-type="NodeAttributeView"`). Setting block attributes alone (`custom-sy-av-view` or `data-av-id` on the root block) does not trigger AV rendering. See `references/av-rendering.md` for the full creation workflow, sy CLI equivalents, core principles, and row mutations (`add-blocks`, `remove-blocks`, `add-detached-rows`, `set-name`).

## Routing

- Read `references/av-rendering.md` when the task involves AV creation, rendering, AV row/column mutations, or the principles of `data-av-id` vs `custom-sy-av-view`.
- Read `references/command-selection.md` when choosing commands.
- Read `references/knowledge-management.md` when the task is about tags, backlinks, backmentions, graph queries, or block-ref migration.
- Read `references/embedding.md` when the task is about embedding config, indexer status, or semantic search.
- Read `references/search.md` when the task is about finding information in the workspace: keyword, query syntax, SQL, regex, or hybrid semantic search.
- Read `references/recipes.md` when the task spans multiple CLI steps.
- Read `references/error-handling.md` when setup is uncertain or a command fails.
