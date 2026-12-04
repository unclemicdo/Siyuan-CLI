# Changelog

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
