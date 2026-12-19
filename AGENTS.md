# AGENTS.md

For coding agents **working in this repository**. Agents **using `sy` against notes** should read [skills/siyuan-cli/SKILL.md](skills/siyuan-cli/SKILL.md).

## Document roles

| File | Audience | Job |
| --- | --- | --- |
| [README.md](README.md) (+ 4 translations) | Humans & agents deciding whether to install | Value, install, proof, one working path. Keep all five in sync. Not a command encyclopedia. |
| [skills/siyuan-cli/SKILL.md](skills/siyuan-cli/SKILL.md) | Agents operating SiYuan via `sy` | Task → shortest command; load one reference as needed. |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Human contributors | Build, live tests, security boundaries, release steps. |
| This file | Coding agents modifying this repo | Guardrails, architecture boundaries, verification. |

## Architecture & workflow

- Node.js 22 / 24 / 26 LTS (develop and release on 26); floors live in [package.json](package.json).
- Layers: keep `src/commands/*` thin (flags & validation), put multi-step orchestration in `src/workflows/*`, and keep HTTP/config/safety checks in `src/core/*`. Reuse existing commands/workflows over new HTTP wrappers.
- Dual entrypoints: a development skill symlink follows source immediately, while an npm-linked `sy` runs `dist/`. Use `npm run dev -- ...` for source execution; run `npm run verify` (tests + `dist` build) after source changes.
- Verify before shipping: `npm run verify`, `npm run check:public`, and `npm audit --audit-level=moderate` (same gates as CI).
- Do not invent flags; check `sy <command> --help` or the command module. [tests/test_core.spec.ts](tests/test_core.spec.ts) parses `sy ` lines inside ```` ```bash ```` fences across READMEs, `AGENTS.md`, `CONTRIBUTING.md`, and `skills/siyuan-cli/**/*.md` (excluding `CHANGELOG.md`).

## Docs & safety guardrails

- Update all five READMEs together when install, requirements, examples, or capability claims change; keep task routing exclusively in [SKILL.md](skills/siyuan-cli/SKILL.md) and `skills/siyuan-cli/references/`.
- Use synthetic IDs, paths, and text in committed examples. Keep tokens, personal notes, and real workspace paths out of Git (`docs/internal/` is ignored).
- Live kernel/write tests are opt-in (see [CONTRIBUTING.md](CONTRIBUTING.md)); never run write acceptance against a user's real notebooks without authorization covering those resources.
- Pushing a `v*` tag triggers automated npm publishing with provenance; never create or push release tags unless authorized.
