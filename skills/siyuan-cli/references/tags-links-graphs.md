# Tags, references, and graphs

Choose by intent. Optional flags are discoverable with the specific command's `--help`; resolve target ids once and reuse them.

## Tags

| Need | Command |
| --- | --- |
| List indexed tag labels | `sy tag list --json` |
| Replace tags on one document | `sy tag set-doc --id <document-id> --tags "AI,PDCA" --json` |
| Use variadic tag values | `sy tag set-doc --id <document-id> --tag "AI" "PDCA" --json` |
| Clear tags on one document | `sy tag set-doc --id <document-id> --clear --json` |
| Rename a label globally | `sy tag rename --old-label <label> --new-label <label> --json` |
| Remove a label globally | `sy tag remove --label <label> --json` |

`set-doc` writes the document root `tags` attribute; it takes a document id, not a tag id. Verify that write with `attr get --id <document-id>`. Use `tag list` when index visibility matters; it is not necessary after every attribute read.

`tag list` accepts `--sort` and `--app` (default `sy-cli`). Its default bypasses the maximum-list hint; `--no-ignore-max-list-hint` restores normal maximum-list handling.

## Backlinks, mentions, and migration

| Need | Command |
| --- | --- |
| Backlinks and backmentions for a block | `sy ref backlinks --id <block-id> --json` |
| Backlinks from one reference tree to a definition document | `sy ref doc-backlinks --def-id <document-id> --ref-tree-id <reference-document-id> --json` |
| Backmentions in that tree | `sy ref doc-backmentions --def-id <document-id> --ref-tree-id <reference-document-id> --json` |
| Refresh computed backlinks | `sy ref refresh --id <block-id> --json` |
| Move existing references to a different definition | `sy ref transfer --from-id <old-id> --to-id <new-id> --json` |

- `backlinks` uses `getBacklink2`; filter with `--keyword` / `--mention-keyword`, sort with `--sort` / `--mention-sort` (integer strings). There is no `--before-len`.
- `doc-backlinks` / `doc-backmentions` accept `--keyword`, `--contain-children`, `--no-highlight`.
- `refresh` requires an admin, non-read-only token on SiYuan 3.8.1+. Do not refresh speculatively before every read.
- `transfer --ref-id <ids...>` limits the operation to those referencing blocks; omitting it transfers all references to the definition. Establish the authorized scope before changing links.

## Graphs

```bash
sy graph local --id <document-or-block-id> --query "topic" --json
sy graph global --query "topic" --json
```

Both accept `--conf <json>`, `--conf-file <path>`, and `--req-id`. Passing graph configuration may persist it for admin tokens on SiYuan 3.8.1+; a query with configuration is not necessarily read-only. Omit configuration for a plain inspection.

`graph reset --scope global|local --json` changes stored configuration. Use graph commands for relationship structure; use topic search and context reads when the question needs note text or factual evidence.
