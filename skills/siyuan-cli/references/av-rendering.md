# Attribute View databases (AV)

## Read or update an existing database

| Need | Command |
| --- | --- |
| Discover databases by name | `sy av search --keyword "project" --json` |
| Read/render rows in one database | `sy av render --id <av-id> --query "row text" --json` |
| Inspect fields / saved views when their ids are needed | `sy av keys --id <av-id> --json` / `sy av views --id <av-id> --json` |
| Read saved filters/sort for a displayed database | `sy av filter-sort --id <av-id> --block-id <av-block-id> --json` |
| Set one cell | `sy av set-cell --av-id <av-id> --key-id <field-id> --item-id <row-id> --value "ready" --value-type text --json` |
| Add/change/remove a field | `av add-key`, `update-key`, `remove-key` (removal requires `--force`) |
| Add existing blocks as rows | `sy av add-blocks --av-id <av-id> --block-ids <csv> --json` |
| Remove rows from the database | `sy av remove-blocks --av-id <av-id> --src-ids <csv> --json` |
| Add detached rows | `sy av add-detached-rows --av-id <av-id> --row-ids <csv> --content "row text" --json` |
| Remove one confirmed-unused database | `sy av remove-unused --id <av-id> --force --json` |
| Rename the database | `sy av set-name --av-id <av-id> --name "Projects" --json` |

- `av search` searches database names; it does not accept `--id` / `--query`. `av render --query` filters primary-key text inside one AV, not arbitrary columns or SQL expressions. Use its paging options for more rows.
- `av primary-values` reads primary-key values; `av relation-keys` discovers relation fields. Use their `--help` for filters.
- `set-cell` uses `--item-id`, not `--row-id`. Text-like values are wrapped by the CLI; for other field types inspect the schema and supply the correct `--value-type` and JSON value shape.
- `update-key` / `set-name` use kernel transactions internally. When a name/type is omitted from `update-key`, the CLI resolves the existing field. Do not invent an alternate HTTP endpoint or use SQL writes.

## IDs and rendering

| ID | Meaning |
| --- | --- |
| Document id | The note containing the database display block |
| AV id | Database metadata and rows; passed to `av render --id` and `--av-id` |
| View id | One saved table/card/etc. layout within that database; `--view-id` |
| AV block id | The note's `NodeAttributeView` block; `--block-id` where required |
| Item id / key id | A database row / field |

The display block's DOM must include `data-type="NodeAttributeView"` and `data-av-id="<av-id>"`. Setting attributes on the document root alone does not create that block. AV id is not inherently the document id or the view id; do not substitute them. Multiple display blocks may refer to the same AV.

`custom-sy-av-view` is not required by this CLI. Conventions from a separate Python gateway are not part of the `sy` contract.

## Create a displayed AV using current CLI primitives

Only perform this for an authorized database-creation task. The CLI has no `av create` command. Create a document if needed, then insert an AV display block and initialize metadata:

```bash
sy doc create --notebook <notebook-id> --path /Projects --json
```

Use the returned document id. For a fresh database, reusing that fresh id as the AV id is one explicit naming choice, not a kernel requirement. For an existing AV, use its actual AV id instead.

```bash
SY_DOC_ID="<returned-document-id>"
SY_AV_ID="$SY_DOC_ID"
sy block prepend --parent-id "$SY_DOC_ID" --data-type dom --json <<EOF
<div data-type="NodeAttributeView" data-av-id="$SY_AV_ID"></div>
EOF
SY_AV_BLOCK_ID="<returned-av-block-id>"
sy av render --id "$SY_AV_ID" --block-id "$SY_AV_BLOCK_ID" --create-if-not-exist --json
sy av set-name --av-id "$SY_AV_ID" --name "Projects" --json
```

This heredoc deliberately expands the known id. Pass the inserted AV block id during initial render: the kernel uses it to register the display/database relationship for discovery. Omitting it can leave a readable database undiscoverable by `av search`. Inspect `av keys` / `av views` when adding columns or setting cells. There is no need to delete the document's initial empty paragraph or write additional root attributes to make the AV display. `--create-if-not-exist` can create metadata and must not be added to a read-only discovery call.
