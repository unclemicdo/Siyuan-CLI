# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

Search, read, and manage your SiYuan notes from AI agents or the command line.

## What you can do

- Read supporting text with nearby context, source IDs, and document paths.
- Automate recurring note updates, database tasks, and exports.
- Connect agents and scripts through structured JSON and a bundled agent skill.

## Quick start

Supports **Node.js 22 / 24 / 26 LTS**. Use the latest security patches; **26 LTS is recommended**. Minimum accepted patches are declared in [package.json](package.json). You also need a running SiYuan instance and its API token.

### 1. Install from npm

```bash
npm install -g @unclemicdo/siyuan-cli
```

### 2. Connect to SiYuan

Find the token in SiYuan **Settings → Authentication → API token**. Create `~/.config/siyuan-cli/config.json`, replacing `YOUR_SIYUAN_TOKEN` with your token:

Create the configuration directory if needed:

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

Keep the file private, then verify the connection:

```bash
chmod 600 ~/.config/siyuan-cli/config.json
sy system version --json
```

### 3. Find and read a note

Replace the query with a title from your own notes:

```bash
sy search block --query "project plan" --types document --search-hpath --json
```

Take an `id` from `data.blocks` in the result and replace `DOCUMENT_ID` below to read the full Markdown:

```bash
sy doc export-md --id DOCUMENT_ID --json
```

## Use with an AI agent

The npm package includes the `siyuan-cli` skill. After installing the CLI above, register it for your agent; choose one command:

```bash
# Codex
sy skill install --target-dir ~/.codex/skills

# Claude Code
sy skill install --target-dir ~/.claude/skills
```

For an existing installation, add `--force` only when you intend to replace it.

Then ask your agent, for example:

> Use siyuan-cli to find the project planning notes, read the sources, and summarize the key decisions with source references.

[SKILL.md](skills/siyuan-cli/SKILL.md) is the agent entry point. It maps tasks to commands and loads only the relevant reference.

## Create a note

List notebooks, then replace `NOTEBOOK_ID` with the destination notebook’s returned ID:

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# CLI demo

- [ ] Review the project plan
EOF
```

The response contains the new document ID. Use `block append` for additions to an existing document and `workflow block-batch` for multiple block operations.

## Capability overview

| Task | Commands |
| --- | --- |
| Search and source context | `search block`, `workflow search`, `doc outline`, `workflow read-context` |
| Documents and blocks | `doc`, `block`, `workflow doc-upsert`, `workflow block-batch` |
| Databases and relationships | `av`, `attr`, `tag`, `ref`, `graph` |
| Templates, files, and exports | `template`, `asset`, `file`, `export` |
| Workspace identity and registered paths (read-only) | `workspace info`, `workspace list` |
| Structured queries and embedding settings | `sql`, `embedding` |

Hybrid search combines keyword (including optional `query` AND/OR syntax) and semantic results. Semantic search needs an embedding service configured in SiYuan; keyword search remains usable without it. For long structured documents, inspect `doc outline` before batch context reading with `workflow read-context`.

Discover flags with `sy --help` and `sy workflow read-context --help`.

## Configuration and compatibility

- The configuration above is persistent. You can also use `SIYUAN_TOKEN`, `SIYUAN_BASE_URL`, `SIYUAN_TIMEOUT`, and `SIYUAN_PROFILE`. `$XDG_CONFIG_HOME` overrides the default configuration directory.
- Root flags go before the command, for example `sy --profile local notebook list --json`. Flags override environment values, then the selected profile, then defaults; the API token comes from the environment or profile.
- Use HTTPS for remote connections. For a trusted encrypted tunnel only, allow HTTP explicitly with `SIYUAN_ALLOW_INSECURE_HTTP=1` or profile `allowInsecureHttp:true`.
- Current live verification used **SiYuan 3.8.10**. Available operations depend on the kernel API and permissions.
- API/workflow commands support `--json`; `skill install` and `repl` are interactive utilities. Check `ok`, error details and per-item results; failures exit nonzero.

## Documentation and development

- [Search and evidence](skills/siyuan-cli/references/search.md)
- [Writes, templates, files, and exports](skills/siyuan-cli/references/writes-files-exports.md)
- [AV databases](skills/siyuan-cli/references/av-rendering.md)
- [Tags, references, and graphs](skills/siyuan-cli/references/tags-links-graphs.md)
- [Embedding setup and private key input](skills/siyuan-cli/references/embedding.md)
- [Error recovery](skills/siyuan-cli/references/error-handling.md)

Build, tests, live acceptance, and contribution guidance: [CONTRIBUTING.md](CONTRIBUTING.md).

[Release notes](CHANGELOG.md)

## Acknowledgements and license

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
