# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

[![npm version](https://img.shields.io/npm/v/@unclemicdo/siyuan-cli)](https://www.npmjs.com/package/@unclemicdo/siyuan-cli)
[![CI](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml/badge.svg)](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml)
[![Node.js LTS](https://img.shields.io/badge/node-22%20%7C%2024%20%7C%2026%20LTS-339933)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

**Give your agent a local knowledge base it can actually cite.**

`sy` is an agent-first CLI for [SiYuan Note](https://github.com/siyuan-note/siyuan). It searches your notes, returns original blocks with IDs and paths, reads only the context a question needs, and writes back through a structured JSON contract. The package ships a skill so Claude Code, Codex, and other agents work straight from task to source.

## Why install this

| Concern | Raw HTTP / thin wrapper | `sy` |
| --- | --- | --- |
| Retrieval | Single endpoint, easy to guess wrong or dump whole notebooks | Hybrid keyword + semantic search (RRF) with `id`, `rootID`, and `hPath` on every hit |
| Context & limits | Silent truncation or blown context windows | `doc outline` + bounded section/sibling reads with `omitted.nextIds`; SQL surfaces the kernel's 64-row cap |
| Partial failure | Raw stack trace or empty array | Engine diagnostics, honest warnings (e.g. `SEMANTIC_ONLY_RESULTS_VERIFY`), structured errors |
| Agent onboarding | Prompt engineering or browsing dozens of `--help` pages | Bundled `siyuan-cli` skill maps tasks to the shortest command and loads one reference at a time |

No guessing endpoints, no `--help` loops — agents start retrieving cited evidence on the first call.

Example `sy workflow search --json` output (synthetic, trimmed):

```json
{
  "ok": true,
  "command": "workflow.search",
  "data": {
    "status": "complete",
    "engines": {
      "semantic": { "ok": true, "enabled": true, "status": "enabled", "count": 4, "matchedBlockCount": 4, "error": null },
      "keyword": { "ok": true, "count": 2, "matchedBlockCount": 2, "error": null }
    },
    "warnings": [],
    "pagination": { "page": 1, "pageSize": 10, "candidateCount": 5, "truncated": false, "nextPage": null, "scope": "candidate-window", "orderingStable": false },
    "results": [
      {
        "id": "20260101000000-0000012",
        "rootID": "20260101000000-0000001",
        "hPath": "/Projects/Alpha",
        "type": "NodeParagraph",
        "content": "Ship v2 after API freeze on Friday.",
        "source": "both"
      }
    ]
  }
}
```

## Install

Requires **Node.js 22 / 24 / 26 LTS** (26 recommended) and a running SiYuan instance. Patch floors are in [package.json](package.json). `sy` talks to your kernel API and does not host notes or edit `.sy` files offline.

```bash
npm install -g @unclemicdo/siyuan-cli
```

Register the bundled skill in the directory your agent reads:

```bash
# Claude Code
sy skill install --target-dir ~/.claude/skills

# Codex
sy skill install --target-dir ~/.codex/skills

# Cursor and other agents that load ~/.agents/skills
sy skill install --target-dir ~/.agents/skills
```

Omitting `--target-dir` auto-detects `~/.claude/skills`, `~/.codex/skills`, or `~/.agents/skills`. Installation defaults to a symlink (`--mode link`); pass `--mode copy` for a standalone copy, and add `--force` only when replacing an existing install. For a project-local skill folder, pass that directory explicitly.

Copy the token from SiYuan **Settings → Authentication → API token**. Quick one-line check (no config file):

```bash
SIYUAN_BASE_URL=http://127.0.0.1:6806 SIYUAN_TOKEN=YOUR_SIYUAN_TOKEN sy system version --json
```

Or save it once for persistent use:

```bash
mkdir -p ~/.config/siyuan-cli
```

```json
{
  "defaultProfile": "local",
  "profiles": {
    "local": {
      "baseUrl": "http://127.0.0.1:6806",
      "token": "YOUR_SIYUAN_TOKEN"
    }
  }
}
```

```bash
chmod 600 ~/.config/siyuan-cli/config.json
sy system version --json
```

Then ask the agent:

> Use siyuan-cli (`sy`) to find the project planning notes, read the sources, and summarize the key decisions with source references.

Agents **using** `sy` against notes start at [SKILL.md](skills/siyuan-cli/SKILL.md). Agents **changing this repository** start at [AGENTS.md](./AGENTS.md).

## Try it

Topic search — the default agent path — then read original context:

```bash
sy workflow search --query "project plan" --group-by doc --json
sy workflow read-context --ids BLOCK_ID --json
```

Long document outline before reading a section, or a known title / full export:

```bash
sy doc outline --id DOCUMENT_ID --json
sy search block --query "project plan" --types document --search-hpath --json
sy doc export-md --id DOCUMENT_ID --json
```

Create a note (replace `NOTEBOOK_ID` from `notebook list`):

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# CLI demo

- [ ] Review the project plan
EOF
```

Append to an existing document with `block append`; batch several block writes with `workflow block-batch`.

## What `sy` covers

| You need | Start here |
| --- | --- |
| A topic or paraphrased fact | `workflow search --group-by doc`, then `workflow read-context` |
| A long structured document | `doc outline`, then targeted `workflow read-context` |
| A known title, path, or block's document | `search block --types document --search-hpath`, `doc resolve-path`, `path block-doc` |
| Create or update notes | `doc create`, `block append`, `workflow doc-upsert`, `workflow block-batch` |
| Databases, tags, backlinks | `av`, `attr`, `tag`, `ref`, `graph` |
| Templates, files, assets | `template`, `asset`, `file`, `export` |
| Counts and aggregates | `sql query`, `workflow sql-report` |
| Workspace identity (read-only) | `workspace info`, `workspace list` |
| Embedding model / index | `embedding` |

Semantic search needs an embedding service configured in SiYuan; keyword search works without it. Discover flags with `sy --help`.

## Reliability and security

- **Degrades gracefully:** hybrid search merges keyword and semantic results (RRF) and stays usable when one engine fails. Because SiYuan's semantic endpoint returns no similarity scores, semantic-only hits emit `SEMANTIC_ONLY_RESULTS_VERIFY`.
- **Explicit truncation everywhere:** `workflow read-context` uses max-min fair budgets and returns `omitted.nextIds`; `sql query` without `LIMIT` exposes the kernel's 64-row cap via `meta.truncated: true`.
- **Hardened transport & files:** redirects disabled, 32 MiB decompressed JSON cap, HTTPS required for remote hosts, provider keys never echoed, atomic managed writes, and automatic rollback if replacing an installed skill fails.
- **Verified releases:** live-verified against **SiYuan 3.8.10 and 3.9.0**, tested in CI on Node 22 / 24 / 26 LTS with `npm audit` and a public-artifact guard, and published via npm trusted publishing with provenance.

## Configuration

- The config file above is persistent. You can also set `SIYUAN_TOKEN`, `SIYUAN_BASE_URL`, `SIYUAN_TIMEOUT`, and `SIYUAN_PROFILE`. `$XDG_CONFIG_HOME` overrides the configuration directory.
- Root flags go before the command, for example `sy --profile local notebook list --json`. Flags override environment values, then the selected profile, then defaults; the API token comes from the environment or profile.
- Use HTTPS for remote connections. For a trusted encrypted tunnel only, allow HTTP with `SIYUAN_ALLOW_INSECURE_HTTP=1` or profile `allowInsecureHttp: true`.
- Available operations depend on your SiYuan kernel API and permissions.
- API and workflow commands support `--json`. `skill install` and `repl` are interactive. Check `ok`, error details, and per-item results; failures exit nonzero.

## Documentation

Runtime skill (task → command): [SKILL.md](skills/siyuan-cli/SKILL.md)

- [Search and evidence](skills/siyuan-cli/references/search.md)
- [Writes, templates, files, and exports](skills/siyuan-cli/references/writes-files-exports.md)
- [AV databases](skills/siyuan-cli/references/av-rendering.md)
- [Tags, references, and graphs](skills/siyuan-cli/references/tags-links-graphs.md)
- [Embedding setup and private key input](skills/siyuan-cli/references/embedding.md)
- [Error recovery](skills/siyuan-cli/references/error-handling.md)

Working in this repository: [AGENTS.md](./AGENTS.md). Build, tests, live acceptance, and releases: [CONTRIBUTING.md](CONTRIBUTING.md).

[Release notes](CHANGELOG.md)

## Acknowledgements and license

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
