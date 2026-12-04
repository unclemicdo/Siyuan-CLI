# Siyuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

에이전트를 위한 SiYuan Note CLI.

[SKILL.md](skills/siyuan-cli/SKILL.md)에서 작업을 선택하고 필요한 참고 문서만 읽으세요.

## 설치 및 연결

Node.js >=22.10.0, 실행 중인 SiYuan 커널, API 토큰이 필요합니다. 최근 읽기 전용 실환경 검증은 SiYuan 3.8.10을 사용했습니다. 실제 토큰은 기존 자격 증명 관리 방식으로 제공하고 공개하거나 명령에 넣지 마세요.

```bash
npm install -g @unclemicdo/siyuan-cli
export SIYUAN_BASE_URL=http://127.0.0.1:6806
export SIYUAN_TOKEN=your-token
sy system version --json
```

[Configuration / profiles](README.md#configuration)

## 에이전트 스킬

npm 패키지에 `skills/siyuan-cli/`가 포함됩니다. 아래는 Codex용이며 Claude Code는 `~/.claude/skills`를 사용합니다. 기본은 링크이고 복사본은 `--mode copy`입니다. 의도한 교체에만 `--force`를 사용하세요.

```bash
sy skill install --target-dir ~/.codex/skills
```

## 작업별 진입점

알려진 ID는 `block get` / `doc export-md`, 경로는 `doc resolve-path`, 제목은 `search block --types document --search-hpath`를 사용합니다. 집계는 `sql query` 또는 AV를 사용하세요.

```bash
sy workflow search --query "project decisions" --group-by doc --json
sy workflow read-context --ids <hit-id-1>,<hit-id-2> --json
sy doc create --notebook <notebook-id> --path /Projects/Alpha --json <<'EOF'
# Alpha

- [ ] Follow-up
EOF
```

주제를 검색한 후 원문 문맥을 일괄 읽고 필요한 증거만 추가 검색합니다. 기본 Markdown 예산은 전체 12000자, 문맥당 6000자입니다. 누락과 이어 읽기 정보를 확인하세요. 완료 상태가 정확성과 전체 범위를 보장하지 않습니다.

- [Search and evidence](skills/siyuan-cli/references/search.md)
- [Writes, templates, files](skills/siyuan-cli/references/writes-files-exports.md)
- [AV databases](skills/siyuan-cli/references/av-rendering.md)
- [Tags, references, graphs](skills/siyuan-cli/references/tags-links-graphs.md)
- [Embedding](skills/siyuan-cli/references/embedding.md)

`sy --help` → `sy <group> <command> --help`

현재 워크스페이스와 등록 경로 확인(읽기 전용):

```bash
sy workspace info --json
sy workspace list --json
```

경로는 연결된 커널의 호스트에 속합니다. `closed:false`는 해당 경로가 열려 있거나 잠겨 있다는 뜻이며 현재 커널의 워크스페이스를 의미하지는 않습니다. 현재 위치는 `info`로 확인하세요. 권한에 따라 목록이 비어 있을 수 있습니다. 워크스페이스 생성, 삭제, 선택, 전환 명령은 제공하지 않습니다.

## JSON 및 복구

API/workflow는 `--json`을 지원하고 `skill install` / `repl`은 대화형 도구입니다. `ok`, 검색 엔진과 개별 결과를 확인하고 [오류 신호에 따라 복구](skills/siyuan-cli/references/error-handling.md)하세요.

## 개발 및 검증

저장소에서 `npm ci`, `npm run verify`로 테스트하고 `dist`를 빌드합니다. 연결된 `sy`는 `dist`를 실행하고 스킬 링크는 문서를 즉시 반영합니다. `npm run dev -- ...`는 저장소 루트에서만 사용하세요.

```bash
npm run skill:install -- --target-dir ~/.codex/skills
node scripts/acceptance-search.mjs --cases /absolute/path/cases.json --out /absolute/path/report.json
```

읽기 전용 실환경 사례는 독립적으로 확인한 원문을 기준으로 합니다. 개인 사례와 보고서는 Git에서 제외된 `docs/internal/` 또는 저장소 밖에 보관하세요. 이는 증거 검색 검증이며 일반적인 에이전트 답변 품질 평가는 아닙니다. 다른 live 스크립트는 데이터를 쓸 수 있으니 범위를 확인하세요.

[Acceptance case schema](README.md#acceptance-case-schema)

## 감사 및 라이선스

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/API.md) · [LICENSE](./LICENSE) (MIT)
