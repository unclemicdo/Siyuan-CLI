# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

[![npm version](https://img.shields.io/npm/v/@unclemicdo/siyuan-cli)](https://www.npmjs.com/package/@unclemicdo/siyuan-cli)
[![CI](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml/badge.svg)](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml)
[![Node.js LTS](https://img.shields.io/badge/node-22%20%7C%2024%20%7C%2026%20LTS-339933)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

**에이전트에게 출처를 남길 수 있는 로컬 지식 베이스를 주세요.**

`sy`는 [SiYuan Note](https://github.com/siyuan-note/siyuan)를 위한 에이전트 우선 CLI입니다. 노트를 검색하고, ID와 경로가 붙은 원문 블록을 돌려주며, 질문에 필요한 문맥만 읽고, 같은 JSON 계약으로 다시 씁니다. 패키지에 스킬이 들어 있어 Claude Code, Codex 등 에이전트가 작업에서 곧바로 원문 근거로 이동합니다.

## 설치하는 이유

| 항목 | 직접 HTTP / 얇은 래퍼 | `sy` |
| --- | --- | --- |
| 근거 검색 | 단일 엔드포인트, 추측 오류나 노트북 전체 덤프 위험 | 하이브리드 검색(키워드 + 의미, RRF)과 모든 결과의 `id`, `rootID`, `hPath` |
| 문맥과 한도 | 조용한 잘림 또는 컨텍스트 초과 | `doc outline` + 예산 기반 읽기와 `omitted.nextIds`; SQL 64행 커널 한도 명시 |
| 부분 실패 | 원시 스택 추적 또는 빈 배열 | 엔진 진단, 정직한 경고(예: `SEMANTIC_ONLY_RESULTS_VERIFY`), 구조화된 오류 |
| 에이전트 온보딩 | 긴 프롬프트나 수많은 `--help` 탐색 | 내장 `siyuan-cli` 스킬이 작업을 최단 명령에 매핑하고 필요한 참고 문서만 로드 |

엔드포인트를 추측하거나 `--help`를 맴돌지 않고, 첫 호출부터 출처가 붙은 근거를 찾습니다.

`sy workflow search --json` 출력 예시(합성 데이터, 축약본):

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
        "content": "금요일 API 동결 후 v2를 배포합니다.",
        "source": "both"
      }
    ]
  }
}
```

## 설치

**Node.js 22 / 24 / 26 LTS**(26 권장)와 실행 중인 SiYuan 인스턴스가 필요합니다. 최소 패치는 [package.json](package.json)을 보세요. `sy`는 커널 API를 호출하며 노트를 호스팅하거나 `.sy` 파일을 오프라인으로 직접 편집하지 않습니다.

```bash
npm install -g @unclemicdo/siyuan-cli
```

에이전트가 읽는 디렉터리에 내장 스킬을 등록하세요:

```bash
# Claude Code
sy skill install --target-dir ~/.claude/skills

# Codex
sy skill install --target-dir ~/.codex/skills

# Cursor 및 ~/.agents/skills를 읽는 기타 에이전트
sy skill install --target-dir ~/.agents/skills
```

`--target-dir`을 생략하면 `~/.claude/skills`, `~/.codex/skills` 또는 `~/.agents/skills`를 자동 감지합니다. 기본은 심볼릭 링크(`--mode link`)이며, 독립 복사본은 `--mode copy`, 기존 설치 교체 시에만 `--force`를 추가하세요. 프로젝트 로컬 스킬 폴더는 `--target-dir`로 명시하세요.

SiYuan **설정 → 인증 → API token**에서 토큰을 복사하세요. 설정 파일 없는 한 줄 확인:

```bash
SIYUAN_BASE_URL=http://127.0.0.1:6806 SIYUAN_TOKEN=YOUR_SIYUAN_TOKEN sy system version --json
```

또는 한 번 저장해 계속 사용하세요:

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

이후 에이전트에 이렇게 요청하세요:

> siyuan-cli(`sy`)로 프로젝트 계획 관련 노트를 찾고 원문을 읽은 뒤, 출처와 함께 주요 결정을 정리해 주세요.

노트를 **다루는** 에이전트는 [SKILL.md](skills/siyuan-cli/SKILL.md)에서 시작합니다. 이 저장소를 **수정하는** 에이전트는 [AGENTS.md](./AGENTS.md)에서 시작합니다.

## 사용해 보기

주제 검색 — 에이전트의 기본 경로 — 후 원문 문맥 읽기:

```bash
sy workflow search --query "프로젝트 계획" --group-by doc --json
sy workflow read-context --ids BLOCK_ID --json
```

긴 문서 목차를 먼저 확인하거나, 아는 제목 검색 / 전체 내보내기:

```bash
sy doc outline --id DOCUMENT_ID --json
sy search block --query "프로젝트 계획" --types document --search-hpath --json
sy doc export-md --id DOCUMENT_ID --json
```

노트 만들기 (`notebook list`의 ID로 `NOTEBOOK_ID`를 바꾸세요):

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# CLI 예제

- [ ] 프로젝트 계획 검토
EOF
```

기존 문서에 추가하려면 `block append`, 여러 블록 쓰기는 `workflow block-batch`를 사용하세요.

## `sy`가 다루는 일

| 필요한 작업 | 여기서 시작 |
| --- | --- |
| 주제나 의역된 사실 | `workflow search --group-by doc`, 이어서 `workflow read-context` |
| 긴 구조화 문서 | `doc outline`, 대상 절에 `workflow read-context` |
| 아는 제목, 경로, 블록의 소속 문서 | `search block --types document --search-hpath`, `doc resolve-path`, `path block-doc` |
| 노트 생성·수정 | `doc create`, `block append`, `workflow doc-upsert`, `workflow block-batch` |
| 데이터베이스, 태그, 백링크 | `av`, `attr`, `tag`, `ref`, `graph` |
| 템플릿, 파일, 에셋 | `template`, `asset`, `file`, `export` |
| 집계와 카운트 | `sql query`, `workflow sql-report` |
| 워크스페이스 식별(읽기 전용) | `workspace info`, `workspace list` |
| 임베딩 모델 / 인덱스 | `embedding` |

의미 검색은 SiYuan에 임베딩 서비스가 설정되어 있어야 합니다. 키워드 검색은 없어도 됩니다. 옵션은 `sy --help`에서 확인하세요.

## 안정성 및 보안

- **부분 장애 허용:** 하이브리드 검색은 키워드와 의미 결과를 RRF로 융합하며, 한 엔진이 실패해도 결과를 반환합니다. SiYuan 의미 엔드포인트는 유사도 점수를 주지 않으므로 의미 전용 결과에 `SEMANTIC_ONLY_RESULTS_VERIFY` 경고를 표시합니다.
- **명시적 잘림 처리:** `workflow read-context`는 max-min 공정 예산 배분과 `omitted.nextIds`를 제공하며, `LIMIT` 없는 `sql query`는 `meta.truncated: true`로 커널의 64행 한도를 드러냅니다.
- **강화된 전송과 파일 처리:** 리디렉션 비활성화, 압축 해제 JSON 32 MiB 상한, 원격 HTTPS 필수, 키 출력 차단, 원자적 파일 쓰기, 스킬 교체 실패 시 자동 롤백.
- **검증된 릴리스:** 실제 **SiYuan 3.8.10 및 3.9.0** 검증, Node 22 / 24 / 26 LTS CI 매트릭스(`npm audit` 및 공개 아티팩트 가드 포함), provenance 기반 npm trusted publishing.

## 설정

- 위 설정 파일은 계속 사용할 수 있습니다. `SIYUAN_TOKEN`, `SIYUAN_BASE_URL`, `SIYUAN_TIMEOUT`, `SIYUAN_PROFILE` 환경 변수도 지원합니다. `$XDG_CONFIG_HOME`을 지정하면 설정 디렉터리가 바뀝니다.
- 전역 옵션은 명령 앞에 둡니다: `sy --profile local notebook list --json`. 우선순위는 명령줄 → 환경 변수 → 선택한 프로필 → 기본값이며, API 토큰은 환경 변수나 프로필에서 읽습니다.
- 원격 연결에는 HTTPS를 사용하세요. 신뢰할 수 있는 암호화 터널에서만 `SIYUAN_ALLOW_INSECURE_HTTP=1` 또는 프로필의 `allowInsecureHttp: true`로 HTTP를 명시적으로 허용하세요.
- 지원되는 작업은 SiYuan 커널 API와 권한에 따라 달라집니다.
- API/workflow 명령은 `--json`을 지원하며 `skill install`과 `repl`은 대화형입니다. `ok`, 오류, 항목별 결과를 확인하세요. 실패 시 종료 코드는 0이 아닙니다.

## 문서

런타임 스킬(작업 → 명령): [SKILL.md](skills/siyuan-cli/SKILL.md)

- [검색 및 근거 읽기](skills/siyuan-cli/references/search.md)
- [쓰기, 템플릿, 파일, 내보내기](skills/siyuan-cli/references/writes-files-exports.md)
- [AV 데이터베이스](skills/siyuan-cli/references/av-rendering.md)
- [태그, 참조, 그래프](skills/siyuan-cli/references/tags-links-graphs.md)
- [임베딩 설정 및 비공개 키 입력](skills/siyuan-cli/references/embedding.md)
- [오류 복구](skills/siyuan-cli/references/error-handling.md)

이 저장소에서 작업하기: [AGENTS.md](./AGENTS.md). 빌드, 테스트, 실환경 검증, 릴리스: [CONTRIBUTING.md](CONTRIBUTING.md).

[릴리스 노트](CHANGELOG.md)

## 감사의 말 및 라이선스

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
