# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

AI 에이전트나 명령줄에서 SiYuan 노트를 검색하고 읽고 관리하세요.

## 할 수 있는 일

- 주변 문맥, 블록 ID, 문서 경로와 함께 원문을 읽고 출처를 확인합니다.
- 반복되는 노트 업데이트, 데이터베이스 작업, 내보내기를 자동화합니다.
- 구조화된 JSON과 내장 스킬로 에이전트 및 스크립트를 연결합니다.

## 빠른 시작

**Node.js 22 / 24 / 26 LTS**를 지원합니다. 각 주 버전의 최신 보안 패치를 사용하고 **26 LTS를 권장**합니다. 허용되는 최소 패치 버전은 [package.json](package.json)을 확인하세요. 실행 중인 SiYuan 인스턴스와 해당 API 토큰도 필요합니다.

### 1. npm에서 설치

```bash
npm install -g @unclemicdo/siyuan-cli
```

### 2. SiYuan 연결

SiYuan의 **설정 → 인증 → API token**에서 토큰을 확인하세요. `~/.config/siyuan-cli/config.json`을 만들고 `YOUR_SIYUAN_TOKEN`을 자신의 토큰으로 바꾸세요:

디렉터리가 없으면 먼저 만드세요:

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

파일 접근 권한을 제한하고 연결을 확인하세요:

```bash
chmod 600 ~/.config/siyuan-cli/config.json
sy system version --json
```

### 3. 노트 검색 및 읽기

검색어를 자신의 노트 제목으로 바꾸세요:

```bash
sy search block --query "프로젝트 계획" --types document --search-hpath --json
```

결과의 `data.blocks`에서 `id` 하나를 골라 아래 `DOCUMENT_ID`를 바꾸면 전체 Markdown을 읽을 수 있습니다:

```bash
sy doc export-md --id DOCUMENT_ID --json
```

## AI 에이전트에서 사용

npm 패키지에는 `siyuan-cli` 스킬이 포함되어 있습니다. 위 CLI를 설치한 뒤 사용하는 에이전트에 맞춰 명령 하나를 선택해 등록하세요:

```bash
# Codex
sy skill install --target-dir ~/.codex/skills

# Claude Code
sy skill install --target-dir ~/.claude/skills
```

기존 설치를 교체하려는 경우에만 `--force`를 추가하세요.

이후 에이전트에 다음과 같이 요청할 수 있습니다:

> siyuan-cli로 프로젝트 계획 관련 노트를 찾고 원문을 읽은 뒤, 출처와 함께 주요 결정을 정리해 주세요.

[SKILL.md](skills/siyuan-cli/SKILL.md)는 에이전트의 공통 진입점입니다. 작업에 맞는 명령을 선택하고 필요한 참고 문서만 불러옵니다.

## 노트 만들기

노트북 목록을 확인하고 대상 노트북의 ID로 `NOTEBOOK_ID`를 바꾸세요:

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# CLI 예제

- [ ] 프로젝트 계획 검토
EOF
```

응답에 새 문서 ID가 포함됩니다. 기존 문서에 내용을 추가하려면 `block append`, 블록을 일괄 처리하려면 `workflow block-batch`를 사용하세요.

## 기능 개요

| 작업 | 명령 |
| --- | --- |
| 검색 및 원문 문맥 | `search block`, `workflow search`, `doc outline`, `workflow read-context` |
| 문서와 블록 | `doc`, `block`, `workflow doc-upsert`, `workflow block-batch` |
| 데이터베이스와 관계 | `av`, `attr`, `tag`, `ref`, `graph` |
| 템플릿, 파일, 내보내기 | `template`, `asset`, `file`, `export` |
| 현재 워크스페이스와 등록 경로(읽기 전용) | `workspace info`, `workspace list` |
| 구조화된 쿼리와 임베딩 설정 | `sql`, `embedding` |

하이브리드 검색은 키워드(선택적 `query` AND/OR 문법 포함)와 의미 검색 결과를 결합합니다. 의미 검색에는 SiYuan에 설정된 임베딩 서비스가 필요하며 키워드 검색은 해당 서비스 없이도 사용할 수 있습니다. 긴 구조화 문서는 `doc outline`으로 목차를 먼저 확인한 뒤 `workflow read-context`로 필요한 절만 일괄 읽을 수 있습니다.

`sy --help`와 `sy workflow read-context --help`에서 명령과 옵션을 확인하세요.

## 설정 및 호환성

- 위 설정 파일을 계속 사용할 수 있습니다. `SIYUAN_TOKEN`, `SIYUAN_BASE_URL`, `SIYUAN_TIMEOUT`, `SIYUAN_PROFILE` 환경 변수도 지원합니다. `$XDG_CONFIG_HOME`을 지정하면 설정 디렉터리가 바뀝니다.
- 전역 옵션은 명령 앞에 둡니다: `sy --profile local notebook list --json`. 우선순위는 명령줄 옵션 → 환경 변수 → 선택한 프로필 → 기본값이며 API 토큰은 환경 변수나 프로필에서 읽습니다.
- 원격 연결에는 HTTPS를 사용하세요. 신뢰할 수 있는 암호화 터널에서만 `SIYUAN_ALLOW_INSECURE_HTTP=1` 또는 프로필의 `allowInsecureHttp:true`로 HTTP를 명시적으로 허용하세요.
- 현재 실환경 검증에는 **SiYuan 3.8.10**을 사용했습니다. 지원되는 작업은 커널 API와 권한에 따라 달라집니다.
- API/workflow 명령은 `--json`을 지원하며 `skill install`과 `repl`은 대화형 도구입니다. `ok`, 오류, 항목별 결과를 확인하세요. 실패 시 종료 코드는 0이 아닙니다.

## 문서 및 개발

- [검색 및 근거 읽기](skills/siyuan-cli/references/search.md)
- [쓰기, 템플릿, 파일, 내보내기](skills/siyuan-cli/references/writes-files-exports.md)
- [AV 데이터베이스](skills/siyuan-cli/references/av-rendering.md)
- [태그, 참조, 그래프](skills/siyuan-cli/references/tags-links-graphs.md)
- [임베딩 설정 및 비공개 키 입력](skills/siyuan-cli/references/embedding.md)
- [오류 복구](skills/siyuan-cli/references/error-handling.md)

빌드, 테스트, 실환경 검증, 기여 안내: [CONTRIBUTING.md](CONTRIBUTING.md).

[릴리스 노트](CHANGELOG.md)

## 감사의 말 및 라이선스

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
