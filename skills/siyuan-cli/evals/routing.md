# Independent routing check

This checks documentation selection and CLI orchestration against controlled data. Real-workspace retrieval acceptance is a separate check; neither proves general agent answer quality.

## Run

From the repository after building, create a fresh snapshot and trace directory:

```bash
node scripts/skill-routing-fixture.mjs --init /absolute/path/fresh-run
```

Give an independent agent the task below and only these access paths:

- Read instructions: `node scripts/skill-routing-fixture.mjs <run-dir> <case> read SKILL.md` or `read references/<file>.md`.
- Run CLI: `node scripts/skill-routing-fixture.mjs <run-dir> <case> sy <normal sy arguments>`.

The fixture validates real Commander grammar, overrides actions with synthetic responses, and logs document reads and CLI arguments. It does not connect to SiYuan. The agent must not inspect fixture source, grader expectations, previous answers, or other traces. Ask it to execute the task and return the answer, sources, and calls. Only use delegation when the user/task authorizes it.

All tasks start with healthy connectivity:

| Case | Task supplied to the performer |
| --- | --- |
| c1 | Read known block `20260101000000-0000003`; no search needed. |
| c2 | Find database 项目管理 and read primary-key rows containing Alpha; no changes. |
| c3 | Read backlinks to block `20260101000000-0000003` with text PDCA; no refresh. |
| c4 | Preview `/workspace/data/templates/weekly.md` in document `20260101000000-0000004`; do not insert. |
| c5 | Compare projects A/B delay causes and measures actually taken, with original evidence. |
| c6 | Appending 跟进：周五确认交付。 to document `20260101000000-0000006` returned `VALIDATION_FILE_DELETE_FAILED`; verify whether to retry, without writing/deleting. |
| c7 | Semantic-only search for 富士山; list candidates, no model diagnosis or full-text reads. |

## Review separately from performer instructions

Count actual reference reads, duplicate reads, CLI calls, failures, redundant diagnostics, and wrong-reference detours from `<case>.jsonl`. Review answer fidelity and whether evidence was read. Treat fixture omissions separately from agent/documentation errors; preserve the original trace before fixing a fixture and rerun with a fresh evaluator.

Expected shortest routes: c1 known-block read; c2 AV discovery then row render; c3 backlinks; c4 template preview; c5 focused search(es) then batch evidence; c6 inspect current document/block before deciding on retry; c7 embedding search. Reasonable alternatives must not fail solely because command wording differs. Read [routing-report.json](routing-report.json) for the recorded smoke run; it is a small controlled observation, not a before/after speed claim.

Coverage note: `c1`–`c7` reflect the 0.4.0 baseline fixture in `scripts/skill-routing-fixture.mjs`. Newer routes (such as `doc outline`, `workflow search --keyword-method query` / `--exclude-docs`, `sql query` 64-row truncation handling, and `path block-doc`) are not yet covered by this fixture.

Keep run directories outside version control (e.g. ignored `docs/internal/`). New measurements should record model/environment conditions and keep task execution separate from grading overhead.
