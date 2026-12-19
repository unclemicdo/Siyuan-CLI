# Changelog

## 0.5.1 — 2026-12-19

Safer search evidence for agents, without changing default ranking or hiding results.

### Added

- `workflow search` reports `facets.byNotebook` (candidate-window unique documents vs the returned page, cap 10 notebooks) without extra kernel requests or RRF changes.
- Hits matching a SiYuan `(Conflicted YYYY-MM-DD HH:mm:ss)` sync suffix set `conflictCopy: true` and emit `CONFLICT_COPIES_PRESENT`; copies stay in results.

### Fixed and improved

- `workflow read-context` skips empty non-requested context blocks instead of emitting false `READ_CONTEXT_NOT_FOUND`, and adds `errors[].details.phase`.
- Topic/composite skill routing prefers `--group-by doc`; `MULTI_TERM_KEYWORD_ZERO` no longer pushes an automatic OR retry.
- Skill install auto-detects `~/.agents/skills` after Claude Code and Codex directories.

### Documentation and verification

- All five READMEs document Cursor/other `--target-dir ~/.agents/skills` and grouped topic search.
- Live-checked on SiYuan 3.9.0 in addition to the 3.8.10 baseline; CI still runs Node 22 / 24 / 26 LTS.

## 0.5.0 — 2026-12-15

Strengthen agent retrieval recall, multi-turn evidence gathering, document navigation, and CLI self-description.

### Added

- `doc outline --id <id> [--max-depth <n>]` to inspect a lightweight heading tree (with heading block IDs) before reading targeted sections with `workflow read-context`.
- `workflow search --keyword-method <keyword|query>` for `AND`/`OR` keyword queries alongside semantic retrieval, and `--exclude-docs <csv>` for client-side multi-turn document exclusion with explicit `pagination.excludedCount` reporting.
- `search block --compact` to project compact agent-friendly fields while keeping default responses backward compatible.
- `embedding search --types <csv>` to filter semantic-only retrieval by block type.

### Fixed and improved

- `workflow read-context` now reports siblings outside the ±2 window for headingless documents (`scope: "siblings"`) as omitted (`truncated: true`, `status: "partial"`, nearest-first `omitted.nextIds`) instead of silently marking the read complete.
- `workflow search --group-by doc` widens the candidate fetch pool (minimum 60 blocks, 4x page window) to prevent a single hot document from starving cross-document recall.
- `workflow search` preserves non-empty `created`, `tag`, `alias`, and `memo` metadata on returned hits while omitting empty fields.
- Expanded `--help` descriptions across `search`, `doc`, `block`, `sql`, `workflow`, and `embedding` subcommands, including verified `--order-by` enum meanings (0–4) and SQLite `blocks` schema hints.

### Documentation and verification

- Updated the bundled `siyuan-cli` skill and references with `doc outline`, new hybrid/compact/type-filtering options, and a `blocks` SQLite schema quick reference (`type` single-letter codes and 14-digit timestamps).
- Refreshed all five READMEs (English, Simplified Chinese, Traditional Chinese, Spanish, Korean) to reflect `doc outline` and search improvements.
- Verified with full unit/contract tests, public-artifact checks, real SiYuan 3.8.10 A/B acceptance checks, and isolated agent routing benchmarks.

## 0.4.0 — 2026-12-04

Search and read supporting notes with their original context, then automate updates through the CLI or the bundled agent skill.

### Added

- Keyword, query-language and regex search through `search block`; semantic search and embedding configuration through `embedding`.
- Hybrid `workflow search` with reciprocal rank fusion, source attribution, bounded engine timeouts and usable results when one engine fails.
- Batch `workflow read-context` with heading or sibling context, deduplication, source paths, explicit omissions and revision-checked continuation.
- Read-only `workspace info` and `workspace list`, plus notebook readiness reporting.

### Fixed and hardened

- Notebook-scoped path resolution and document upserts no longer select a same-named document from another notebook.
- Managed files reject symbolic and hard links, use private permissions, and publish writes atomically without unintended overwrites.
- Skill installation validates before replacement, stages changes and restores the previous installation if publishing the replacement fails.
- API requests reject credential-bearing base URLs, disable redirects and limit decompressed JSON responses to 32 MiB.
- Embedding keys can come from a private file or environment variable without being echoed in command output.
- Updated runtime dependencies and removed environment-specific paths and note identifiers from distributed examples.

### Documentation and verification

- Refreshed English, Simplified Chinese, Traditional Chinese, Spanish and Korean READMEs with the same installation and task structure.
- Skill setup uses the npm CLI package and `sy skill install`; detailed agent routing remains in `SKILL.md`.
- Added isolated real-instance acceptance and public-artifact checks. Release publishing waits for Node 22, 24 and 26 compatibility checks.

### Upgrade notes

- Supported Node.js versions: `^22.23.5 || ^24.22.3 || ^26.13.1`. Use the latest security patch on your chosen line; Node 26 LTS is recommended.
- Remote connections require HTTPS. Only for a trusted encrypted tunnel, explicitly allow HTTP using `SIYUAN_ALLOW_INSECURE_HTTP=1` or profile `allowInsecureHttp:true`.
- Semantic search requires a configured embedding service in SiYuan. Keyword search remains available without it.
- Temporary staging now uses a per-user directory. Use the `file stage-*` commands to resolve its location.
