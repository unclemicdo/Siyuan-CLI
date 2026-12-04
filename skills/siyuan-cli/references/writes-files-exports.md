# Writes, templates, files, and exports

Use the task routing in [SKILL.md](../SKILL.md). Examples contain placeholder ids; replace them with ids returned by the target. Use `--help` for less common flags instead of inventing options.

## Document and block content

Create a full Markdown document:

```bash
sy doc create --notebook <notebook-id> --path /Projects/Alpha --json <<'EOF'
# Alpha

- [ ] Follow-up
EOF
```

For an existing target given only by path, resolve it first:

```bash
sy doc resolve-path --path /Projects/Alpha --json
sy block append --parent-id <resolved-document-id> --json <<'EOF'
Meeting follow-up
EOF
```

If resolution returns `null`, append must stop. Create only if the task authorizes creation. `doc resolve-path` / `path doc-id` take SiYuan note paths (`/Projects/Alpha`, optionally with a leading notebook name), not filesystem `.sy` paths. Reuse returned ids; `path doc-ids --path <paths...>` resolves multiple paths.

`workflow doc-upsert --notebook <id> --path /Projects/Alpha --json` creates a missing document and appends stdin to the resulting document. Inspect `data.docId` / `data.created`. Resolution is constrained to `--notebook`; a matching leading notebook name is normalized before creation, and a conflicting qualified notebook is rejected. It does not replace existing content or deduplicate appends; retrying with the same content can append twice. Prefer `doc create` for a new full Markdown body.

`block update`, `prepend`, `insert-before`, and `insert-after` also accept stdin. `append` / `prepend` require a container parent (document, list item, quote, etc.); `update` must preserve valid nesting. To read or change a known block, use `block get` / `block update`, not an invented `path block-kramdown` command.

## Write recovery and visibility

After creating or opening a notebook, `notebook status --notebook <id> --json` exposes metadata `indexState` without configuration values. Wait for `ready` before dependent document operations. A metadata-not-ready write error can follow partial effects: inspect the target path before retrying.

After a successful write, call `sql flush --json` once before SQL or keyword reads that must observe it. If a multi-step operation or input cleanup fails, inspect target state and per-item results before retrying: earlier mutations may already have succeeded. A cleanup failure is not a rollback.

## Files as content inputs

| Command | Input-file flag |
| --- | --- |
| `doc create` | `--markdown-file` |
| Block append/prepend/insert/update | `--data-file` |
| `workflow doc-upsert` | `--append-file` |
| `file put-cache`, `put-export`, `put-report`, `stage-put` | `--content-file` |
| `template render-sprig` | `--template-file` |

A file takes precedence over stdin. Files need to be readable by the CLI process; prefer an absolute path. Add `--cleanup-input-file` only to a file generated for this operation and safe to delete after success; preserve user-owned source files. Large stdin is supported without an arbitrary 256KB cutoff. See [recovery](error-handling.md) if file visibility or cleanup fails.

For multiple writes use `workflow block-batch` with `--operations <json>` or JSON on stdin. Operations use `append` / `update` and their kernel payloads (`parentID` / `id`, `data`, `dataType`). It runs sequentially and returns per-item outcomes; it is not an atomic transaction and does not roll back earlier successes. Inspect `data.results` even when the envelope has `ok: true`.

## Templates

- `template render --id <context-id> --path <absolute-template-file> --mode preview --json` calls the official template API. On SiYuan 3.8.1+, the file must be inside the workspace's `data/templates/` directory (resolved symlinks must stay inside). A document's notebook `.sy` path or human-readable note path is not a template-file path.
- Use `--mode editorInsert` for the editor-insert flow; `--http-confirm-token` is only for its preview-approval handoff. Legacy `--preview` is supported; do not combine it with `--mode editorInsert`.
- Raw Sprig rendering accepts stdin or `--template-file`:

```bash
sy template render-sprig --json <<'EOF'
Hello {{ "world" | upper }}
EOF
```

Neither template command supports CLI variable injection through `--var` / `--vars`.

## Files, assets, and export boundaries

| Need | Command / boundary |
| --- | --- |
| Store agent report/cache/export content | `file put-report`, `put-cache`, `put-export` with `--name`; stdin or file input |
| Read/list those artifacts | `file get --scope <scope> --name <name>` / `file list --scope <scope>` |
| Short-lived staging | `file stage-put` / `stage-get --name`; staging lives under `$TMPDIR/sy-cli-<uid>/staging` |
| Ingest a local asset | `asset upload --file <absolute-path>`; reuse the returned asset path in note content |
| Export document Markdown | `doc export-md --id <document-id>`; content is in `data.content` |
| Export referenced assets | `export resources --id <document-or-block-id>`; resolves the root and exports only that tree's referenced assets |

Managed `file` scopes are `cache`, `export`, `report`, stored under `~/.cache/sy-cli/{cache,exports,reports}` (or `$XDG_CACHE_HOME/sy-cli/...`). Directories/files use owner-only permissions (`0700`/`0600`); symbolic/hard links are rejected. Writes publish atomically, and replacing existing content requires `--overwrite`. These safeguards do not sandbox malicious processes running as the same OS user. They are not arbitrary filesystem or SiYuan workspace access. `file remove` requires `--force`. A document without referenced assets yields `EXPORT_RESOURCES_NOT_FOUND`, not a transport failure.

```bash
sy file put-report --name review.md --json <<'EOF'
# Review
EOF
sy file get --scope report --name review.md --json
```

Existing managed files require `--overwrite` for replacement; do not add it by default.

For authorized cleanup, `notebook remove --notebook <exact-id> --force`, `av remove-unused --id <exact-av-id> --force`, and `asset remove-unused --path assets/<file> --force` target one resource, not a global sweep. Verify ownership and remove references before deleting an unused resource.
