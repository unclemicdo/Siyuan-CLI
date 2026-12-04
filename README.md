# Siyuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

Agent-first SiYuan Note CLI: search, evidence reading, documents/blocks, AV databases, tags/references, templates, assets, and exports.

For agents, start with [SKILL.md](skills/siyuan-cli/SKILL.md). It is the task-routing entry; load only the relevant reference.

## Install and connect

Requires Node.js >=22.10.0, a running SiYuan kernel, and an API token. Recent read-only live acceptance used SiYuan 3.8.10; permissions and compatibility depend on the target. Use your credential mechanism for real tokens; never publish them or put them inline in commands.

```bash
npm install -g @unclemicdo/siyuan-cli
export SIYUAN_BASE_URL=http://127.0.0.1:6806
export SIYUAN_TOKEN=your-token
sy system version --json
```

[Configuration / profiles](README.md#configuration)

## Agent skill

The package bundles `skills/siyuan-cli/`, the single source of truth. Install for Codex below; use `~/.claude/skills` for Claude Code. Link is the default; `--mode copy` makes a copy. Use `--force` only to replace an intended installation, not on every task.

```bash
sy skill install --target-dir ~/.codex/skills
```

## Task entry points

Known ids go directly to `block get` / `doc export-md`; resolve known paths with `doc resolve-path`; find known titles with `search block --types document --search-hpath`. Use `sql query` or AV for structured counts and aggregates.

```bash
sy workflow search --query "project decisions" --group-by doc --json
sy workflow read-context --ids <hit-id-1>,<hit-id-2> --json
sy doc create --notebook <notebook-id> --path /Projects/Alpha --json <<'EOF'
# Alpha

- [ ] Follow-up
EOF
```

For topic/composite questions, search focused topics, batch-read source context, then fill concrete evidence gaps. Context budgets default to 12000 Markdown characters total and 6000 per context. Inspect omissions, errors and continuation; complete status does not guarantee answer correctness or exhaustive recall.

- [Search and evidence](skills/siyuan-cli/references/search.md)
- [Writes, templates, files](skills/siyuan-cli/references/writes-files-exports.md)
- [AV databases](skills/siyuan-cli/references/av-rendering.md)
- [Tags, references, graphs](skills/siyuan-cli/references/tags-links-graphs.md)
- [Embedding](skills/siyuan-cli/references/embedding.md)

`sy --help` → `sy <group> <command> --help`

Workspace identity / registered paths (read-only):

```bash
sy workspace info --json
sy workspace list --json
```

Paths belong to the connected kernel host. `closed:false` indicates an open/locked registered path, not necessarily this kernel’s current workspace; use `info` for current identity. Listing may be empty under restricted permissions. No workspace creation, deletion, selection, or switching commands are provided.

## JSON and recovery

API/workflow commands support `--json`; `skill install` and `repl` are human-oriented. Success includes `ok`, `command`, `data`, `meta.duration_ms`; failure includes `ok:false`, `error:{code,message,details}` and nonzero exit. Inspect engine/context/per-item signals too. Use [signal-based recovery](skills/siyuan-cli/references/error-handling.md).

## Development and verification

Run `npm ci` then `npm run verify` in the checkout to test and rebuild `dist`. Linked `sy` executes `dist`; a skill link follows docs immediately. Rebuild after source changes. Without installed `sy`, `npm run dev -- ...` works only from the repository root.

```bash
npm run skill:install -- --target-dir ~/.codex/skills
node scripts/acceptance-search.mjs --cases /absolute/path/cases.json --out /absolute/path/report.json
```

Read-only acceptance cases should use independently verified facts. The runner records task calls/bytes/time separately from source-verification calls; it does not print note text or credentials. Keep personal cases/reports outside Git, e.g. ignored `docs/internal/`. It checks retrieval/evidence, not general agent answer quality. Other live scripts may mutate data; inspect them before use.

Real kernel/notebook smoke tests explicitly opt in and reuse CLI profile configuration (no environment token required):

```bash
SIYUAN_LIVE_TESTS=1 npm test -- tests/test_full_e2e.spec.ts
```

For an authorized writable end-to-end run, use a fresh output directory:

```bash
node scripts/e2e-isolated.mjs --run --out-dir /absolute/path/fresh-run
```

It creates a uniquely named temporary notebook, waits for metadata readiness, writes known fixtures, verifies real CLI postconditions, and cleans only recorded test resources. The ownership manifest, call trace, and report remain for review. No global embedding settings or existing notebook data are changed.

[Acceptance case schema](README.md#acceptance-case-schema) · [Controlled agent routing check](skills/siyuan-cli/evals/routing.md)

## Configuration

Use environment variables above or `~/.config/siyuan-cli/config.json` (`$XDG_CONFIG_HOME/siyuan-cli/config.json` when configured):

```json
{"defaultProfile":"local","profiles":{"local":{"baseUrl":"http://127.0.0.1:6806","token":"your-token","timeout":15000}}}
```

Root flags `--base-url`, `--timeout`, `--profile` go before the subcommand. Values resolve as flags → environment → selected profile → defaults; token has no root CLI flag. Environment names: `SIYUAN_BASE_URL`, `SIYUAN_TOKEN`, `SIYUAN_TIMEOUT`, `SIYUAN_PROFILE`. `prepare` builds during local install/link and packaging.

Remote connections require HTTPS; loopback HTTP remains supported. For a trusted encrypted tunnel, explicitly set `SIYUAN_ALLOW_INSECURE_HTTP=1` or `allowInsecureHttp:true` in the selected profile. URLs containing credentials, query parameters, or fragments are rejected. Requests do not follow redirects and JSON responses are limited to 32 MiB.

Keep configuration files private (mode `0600`). For embedding keys, prefer `SIYUAN_EMBEDDING_API_KEY` or `embedding set --api-key-file <private-file>`; inline keys can appear in shell history and process arguments. Managed storage creates owner-only directories/files (`0700`/`0600`), rejects links, and uses atomic writes. It is not a sandbox against malicious processes running as the same user.

Before publishing, run `npm run check:public`, `npm audit`, and inspect `npm pack --dry-run`. The publication guard checks current tracked artifacts; it does not remove historical paths or author email addresses. Never publish local `docs/internal/` acceptance data.

## Acceptance case schema

Expected facts must be checked independently before using them as acceptance criteria:

```json
[{"name":"Find evidence","queries":[{"text":"topic"}],"expected":[{"rootID":"<known-document-id>","terms":["supporting phrase"]}]}]
```

A query may set `mode:"title"`; multiple queries cover separate facets. Cases can instead provide `ids`, `kind:"continuation"` with `id`, or `kind:"empty"` with a keyword `query`. Task metrics exclude separately reported source-verification calls.


## Acknowledgements and license

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/API.md) · [LICENSE](./LICENSE) (MIT)
