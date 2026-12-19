# Contributing

Public install and product copy live in the [README](README.md) (keep all five languages in sync). Agents using `sy` against notes start at [SKILL.md](skills/siyuan-cli/SKILL.md). Agents working in this repository start at [AGENTS.md](AGENTS.md).

## Build and verify

Development and release builds use Node.js 26 LTS. `.nvmrc` records the recommended local patch; keep it current with security releases. Supported runtime lines are 22, 24 and 26, using their latest security patches. Current minimum accepted versions are 22.23.5, 24.22.3 and 26.13.1; these are supported-version floors, not a claim that every older patch is technically incompatible. `npm audit` checks packages, not the Node.js runtime. From the repository root:

```bash
npm ci
npm run verify
npm run check:public
npm audit
```

`npm run verify` runs tests and builds `dist`. For source execution, use `npm run dev -- ...` from the repository root. An npm-linked `sy` executes `dist`, so rebuild after code changes. `prepare` builds during local installation and packaging.

CI tests and builds on the latest patches of all three supported lines. The release workflow waits for that matrix to pass, checks the tag against `package.json`, then builds and publishes on Node.js 26.

Keep examples aligned with the real CLI grammar. Update all five READMEs together when installation, requirements, examples or capabilities change. The documentation contract tests check links and command syntax without executing write examples.

## Live verification

Offline tests use fixtures. Real kernel/notebook smoke tests opt in and reuse the existing CLI profile configuration:

```bash
SIYUAN_LIVE_TESTS=1 npm test -- tests/test_full_e2e.spec.ts
```

For read-only retrieval acceptance, supply locally verified cases:

```bash
node scripts/acceptance-search.mjs --cases /absolute/path/cases.json --out /absolute/path/report.json
```

The runner measures task calls, response bytes and time separately from independent source-verification calls. It does not print note text or credentials. It checks retrieval and source fidelity, not general agent answer quality. Keep personal cases and reports outside Git; `docs/internal/` is ignored.

For a real write acceptance run, obtain authorization for the temporary test resources and choose a fresh output directory:

```bash
node scripts/e2e-isolated.mjs --run --out-dir /absolute/path/fresh-run
```

This creates a uniquely named notebook, waits for readiness, writes known fixtures and verifies CLI postconditions. Cleanup targets only recorded test-owned resources; the ownership manifest, call trace and report remain for review. It does not change existing notebook data or global embedding settings. Inspect any other live script before running it.

## Acceptance case schema

Verify expected facts against the original notes before treating them as acceptance criteria:

```json
[
  {
    "name": "Find evidence",
    "queries": [{"text": "topic"}],
    "expected": [
      {"rootID": "DOCUMENT_ID", "terms": ["independently verified phrase"]}
    ]
  }
]
```

A query may set `mode:"title"`; multiple queries cover separate facets. Cases can instead provide `ids`, `kind:"continuation"` with `id`, or `kind:"empty"` with a keyword `query`. Task metrics exclude separately reported source-verification calls.

The [controlled routing evaluation](skills/siyuan-cli/evals/routing.md) checks command/reference selection with synthetic fixtures. Its results do not establish performance on every real workspace or correctness of arbitrary agent answers.

## Security boundaries

- Use synthetic IDs, paths and text in committed examples. Keep tokens, personal notes and real acceptance reports out of Git and npm packages.
- HTTP requests do not follow redirects. Decompressed JSON responses are capped at 32 MiB. Remote plaintext HTTP requires an explicit trusted-tunnel exception.
- Managed files use private owned directories and regular files, reject links, and publish writes atomically. Staging lives under the per-UID temporary root. These checks do not sandbox malicious processes running as the same OS user.
- Use `SIYUAN_EMBEDDING_API_KEY` or `embedding set --api-key-file` for real embedding keys. CLI arguments may appear in shell history and process listings.
- The public-artifact guard checks current tracked files. It does not remove historical private data or audit author email metadata.

## Release checks

Before an authorized release, run the verification commands above and inspect the actual package:

```bash
npm pack --dry-run
```

Install the packed artifact in a fresh directory and verify the executable and bundled skill. Confirm the version, release notes, registry target and repository refs before pushing a release tag; a `v*` tag triggers npm publishing. The workflow uses npm trusted publishing with provenance. Published versions are immutable, so verify the replacement package before withdrawing an older version.

## Documentation sources

[SiYuan API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [API contracts](https://github.com/siyuan-note/siyuan/blob/master/docs/API-CONTRACTS.md) · [MIT license](LICENSE)
