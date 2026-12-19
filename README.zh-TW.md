# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

[![npm version](https://img.shields.io/npm/v/@unclemicdo/siyuan-cli)](https://www.npmjs.com/package/@unclemicdo/siyuan-cli)
[![CI](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml/badge.svg)](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml)
[![Node.js LTS](https://img.shields.io/badge/node-22%20%7C%2024%20%7C%2026%20LTS-339933)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

**給 Agent 一套能檢索、引用、回寫思源筆記的本地知識庫。**

`sy` 是面向 Agent 的 [思源筆記](https://github.com/siyuan-note/siyuan) 命令列。它按區塊檢索原文並帶上 ID 與路徑，只讀取問題需要的上下文，再用同一套 JSON 契約寫回。安裝包內含 Skill，Claude Code、Codex 等 Agent 能直接從任務走到原文出處。

## 為什麼要裝

| 關注點 | 直接呼叫 HTTP / 薄封裝 | `sy` |
| --- | --- | --- |
| 檢索取證 | 單一介面，容易猜錯參數或整本塞進上下文 | 混合搜尋（關鍵字 + 語意，RRF 融合），每筆命中都帶 `id`、`rootID`、`hPath` |
| 上下文與上限 | 靜默截斷，或直接撐爆上下文視窗 | `doc outline` + 章節/相鄰區塊按預算讀取，帶 `omitted.nextIds`；SQL 顯式揭露核心 64 列上限 |
| 局部失敗 | 拋出堆疊或只給空陣列 | 引擎診斷、誠實警告（如 `SEMANTIC_ONLY_RESULTS_VERIFY`）、結構化錯誤 |
| Agent 上手 | 靠提示詞硬塞，或先翻二十條 `--help` | 內建 `siyuan-cli` Skill 將任務對應到最短命令，一次只載入一份參考文件 |

不猜介面、不反覆翻 `--help`——Agent 第一次呼叫就能直接取證並標註出處。

`sy workflow search --json` 輸出範例（合成資料，已精簡）：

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
        "content": "週五 API 凍結後發佈 v2。",
        "source": "both"
      }
    ]
  }
}
```

## 安裝

需要 **Node.js 22／24／26 LTS**（建議 26）以及正在執行的思源實例。最低修補版本見 [package.json](package.json)。`sy` 直連你的核心 API，不託管筆記，也不直接離線讀寫 `.sy` 檔案。

```bash
npm install -g @unclemicdo/siyuan-cli
```

把內建 Skill 裝進 Agent 會讀取的目錄：

```bash
# Claude Code
sy skill install --target-dir ~/.claude/skills

# Codex
sy skill install --target-dir ~/.codex/skills

# Cursor 及其他讀取 ~/.agents/skills 的 Agent
sy skill install --target-dir ~/.agents/skills
```

省略 `--target-dir` 會自動偵測 `~/.claude/skills`、`~/.codex/skills` 或 `~/.agents/skills`。預設以符號連結安裝（`--mode link`）；需要獨立副本時加 `--mode copy`，僅在確認取代既有安裝時加 `--force`。專案內 skill 目錄請顯式傳入 `--target-dir`。

從思源 **設定 → 鑑權 → API token** 複製權杖。單行快速驗證（無須設定檔）：

```bash
SIYUAN_BASE_URL=http://127.0.0.1:6806 SIYUAN_TOKEN=YOUR_SIYUAN_TOKEN sy system version --json
```

或者儲存一次長期使用：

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

接著可以這樣向 Agent 提問：

> 請用 siyuan-cli（`sy`）尋找專案計畫相關筆記，閱讀原文後整理關鍵決定，並標示來源。

**使用** `sy` 操作筆記的 Agent 從 [SKILL.md](skills/siyuan-cli/SKILL.md) 進入。**改這個倉庫**的 Agent 從 [AGENTS.md](./AGENTS.md) 進入。

## 先試一下

主題搜尋（Agent 預設路徑），再讀原文上下文：

```bash
sy workflow search --query "專案計畫" --group-by doc --json
sy workflow read-context --ids BLOCK_ID --json
```

長文先看大綱再按節讀取，或依已知標題尋找／匯出整篇文件：

```bash
sy doc outline --id DOCUMENT_ID --json
sy search block --query "專案計畫" --types document --search-hpath --json
sy doc export-md --id DOCUMENT_ID --json
```

建立筆記（用 `notebook list` 傳回的 ID 替換 `NOTEBOOK_ID`）：

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# CLI 範例

- [ ] 檢查專案計畫
EOF
```

向既有文件追加使用 `block append`；批次改區塊使用 `workflow block-batch`。

## `sy` 能做什麼

| 你要做的事 | 從這裡開始 |
| --- | --- |
| 查一個主題或轉述過的事實 | `workflow search --group-by doc`，然後 `workflow read-context` |
| 讀一篇長的結構化文件 | `doc outline`，再對目標章節 `workflow read-context` |
| 已知標題、路徑，或由區塊 ID 反查所屬文件 | `search block --types document --search-hpath`，`doc resolve-path`，`path block-doc` |
| 建立或更新筆記 | `doc create`，`block append`，`workflow doc-upsert`，`workflow block-batch` |
| 資料庫、標籤、反向連結 | `av`，`attr`，`tag`，`ref`，`graph` |
| 範本、檔案、資源 | `template`，`asset`，`file`，`export` |
| 計數與聚合 | `sql query`，`workflow sql-report` |
| 目前工作區（唯讀） | `workspace info`，`workspace list` |
| 嵌入模型 / 索引 | `embedding` |

語意搜尋需要在思源中設定嵌入服務；未設定時仍可使用關鍵字搜尋。以 `sy --help` 查看命令與參數。

## 可靠性與安全

- **單引擎降級仍可用：** 混合搜尋以 RRF 融合關鍵字與語意結果，任一引擎失敗仍回傳可用結果。由於思源語意介面不回傳相似度分，純語意命中會發出 `SEMANTIC_ONLY_RESULTS_VERIFY` 警告。
- **全鏈路顯式截斷：** `workflow read-context` 採用 max-min 公平預算分配並回傳 `omitted.nextIds`；不帶 `LIMIT` 的 `sql query` 會透過 `meta.truncated: true` 揭露核心的 64 列預設上限。
- **傳輸與檔案加固：** 停用重新導向、32 MiB 解壓回應上限、遠端連線強制 HTTPS、金鑰永不回顯、託管檔案原子寫入，Skill 取代失敗自動回滾。
- **發佈經真實驗證：** 基於真實 **SiYuan 3.8.10 與 3.9.0** 驗收；CI 於 Node 22／24／26 LTS 矩陣執行測試、`npm audit` 與公開產物守衛；使用 npm trusted publishing（含 provenance）發佈。

## 設定

- 上述設定檔可長期使用，也支援 `SIYUAN_TOKEN`、`SIYUAN_BASE_URL`、`SIYUAN_TIMEOUT` 和 `SIYUAN_PROFILE`。設定 `$XDG_CONFIG_HOME` 時，設定目錄跟隨該變數。
- 全域參數放在子命令前，例如 `sy --profile local notebook list --json`。優先順序為命令列參數 → 環境變數 → 所選 profile → 預設值；API token 從環境或 profile 讀取。
- 遠端連線使用 HTTPS。僅在受信任的加密通道中，透過 `SIYUAN_ALLOW_INSECURE_HTTP=1` 或 profile 的 `allowInsecureHttp: true` 明確允許 HTTP。
- 具體操作取決於目標思源核心的 API 與權限。
- API / workflow 命令支援 `--json`；`skill install` 和 `repl` 面向互動。檢查 `ok`、錯誤詳情與逐項結果；失敗時結束碼非零。

## 文件

執行時 Skill（任務 → 命令）：[SKILL.md](skills/siyuan-cli/SKILL.md)

- [檢索與原文取證](skills/siyuan-cli/references/search.md)
- [寫入、範本、檔案與匯出](skills/siyuan-cli/references/writes-files-exports.md)
- [AV 資料庫](skills/siyuan-cli/references/av-rendering.md)
- [標籤、雙向連結與關係圖](skills/siyuan-cli/references/tags-links-graphs.md)
- [嵌入設定與安全金鑰輸入](skills/siyuan-cli/references/embedding.md)
- [錯誤復原](skills/siyuan-cli/references/error-handling.md)

在本倉庫裡改程式：[AGENTS.md](./AGENTS.md)。建置、測試、真實驗收與發佈：[CONTRIBUTING.md](CONTRIBUTING.md)。

[版本變更](CHANGELOG.md)

## 致謝與授權

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
