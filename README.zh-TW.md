# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

讓 AI Agent 或命令列直接檢索、閱讀和維護你的思源筆記。

## 能幫你做什麼

- 讀取原文與相鄰上下文，保留區塊 ID 和文件路徑，方便核對來源。
- 把重複的筆記更新、資料庫操作和匯出變成可重用的命令。
- 透過結構化 JSON 和內建 Agent Skill，接入腳本及 AI 工作流程。

## 快速開始

支援 **Node.js 22／24／26 LTS**，請使用各主線的最新安全修補，**建議使用 26 LTS**。最低可接受修補版本見 [package.json](package.json)。另需執行中的思源實例及其 API token。

### 1. 從 npm 安裝

```bash
npm install -g @unclemicdo/siyuan-cli
```

### 2. 連線至思源

在思源的**設定 → 鑑權 → API token** 中取得權杖。建立 `~/.config/siyuan-cli/config.json`，將 `YOUR_SIYUAN_TOKEN` 替換為你的權杖：

目錄不存在時先建立：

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

限制設定檔權限，再檢查連線：

```bash
chmod 600 ~/.config/siyuan-cli/config.json
sy system version --json
```

### 3. 尋找並閱讀筆記

將查詢內容換成你自己的筆記標題：

```bash
sy search block --query "專案計畫" --types document --search-hpath --json
```

從結果的 `data.blocks` 中選取一個 `id`，替換下方的 `DOCUMENT_ID`，讀取完整 Markdown：

```bash
sy doc export-md --id DOCUMENT_ID --json
```

## 讓 Agent 使用

npm 套件已內建 `siyuan-cli` Skill。安裝上述 CLI 後，依使用的 Agent 選擇一條命令進行註冊：

```bash
# Codex
sy skill install --target-dir ~/.codex/skills

# Claude Code
sy skill install --target-dir ~/.claude/skills
```

已有安裝時，僅在確認要取代後加入 `--force`。

接著可以這樣向 Agent 提問：

> 請使用 siyuan-cli 尋找專案計畫相關筆記，閱讀原文後整理關鍵決定，並標示來源。

[SKILL.md](skills/siyuan-cli/SKILL.md) 是 Agent 的統一入口：依任務選命令，只載入相關參考文件。

## 建立筆記

先列出筆記本，再用目標筆記本傳回的 ID 替換 `NOTEBOOK_ID`：

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# CLI 範例

- [ ] 檢查專案計畫
EOF
```

結果包含新文件 ID。向既有文件追加內容使用 `block append`；批次處理區塊使用 `workflow block-batch`。

## 能力概覽

| 任務 | 命令入口 |
| --- | --- |
| 檢索與原文上下文 | `search block`, `workflow search`, `doc outline`, `workflow read-context` |
| 文件與區塊操作 | `doc`, `block`, `workflow doc-upsert`, `workflow block-batch` |
| 資料庫與關聯資訊 | `av`, `attr`, `tag`, `ref`, `graph` |
| 範本、檔案與匯出 | `template`, `asset`, `file`, `export` |
| 目前工作區與已登記路徑（唯讀） | `workspace info`, `workspace list` |
| 結構化查詢與嵌入設定 | `sql`, `embedding` |

混合搜尋融合關鍵字（支援可選 `query` 的 AND/OR 語法）與語義結果。語義搜尋需要在思源中設定嵌入服務；未設定時仍可使用關鍵字搜尋。面對較長的結構化文件，可先以 `doc outline` 查看大綱再用 `workflow read-context` 批次讀取目標章節原文。

以 `sy --help` 和 `sy workflow read-context --help` 查看命令與參數。

## 設定與相容性

- 上述設定檔可長期使用，也支援 `SIYUAN_TOKEN`、`SIYUAN_BASE_URL`、`SIYUAN_TIMEOUT` 和 `SIYUAN_PROFILE` 環境變數。設定 `$XDG_CONFIG_HOME` 時，設定目錄跟隨該變數。
- 全域參數放在子命令前，例如 `sy --profile local notebook list --json`。優先順序為命令列參數 → 環境變數 → 所選 profile → 預設值；API token 從環境或 profile 讀取。
- 遠端連線使用 HTTPS。僅在受信任的加密通道中，透過 `SIYUAN_ALLOW_INSECURE_HTTP=1` 或 profile 的 `allowInsecureHttp:true` 明確允許 HTTP。
- 目前真實驗收使用 **SiYuan 3.8.10**；具體操作取決於目標核心的 API 與權限。
- API/workflow 命令支援 `--json`；`skill install` 和 `repl` 面向互動。檢查 `ok`、錯誤詳情與逐項結果；失敗時結束碼非零。

## 文件與開發

- [檢索與原文取證](skills/siyuan-cli/references/search.md)
- [寫入、範本、檔案與匯出](skills/siyuan-cli/references/writes-files-exports.md)
- [AV 資料庫](skills/siyuan-cli/references/av-rendering.md)
- [標籤、雙向連結與關係圖](skills/siyuan-cli/references/tags-links-graphs.md)
- [嵌入設定與安全金鑰輸入](skills/siyuan-cli/references/embedding.md)
- [錯誤復原](skills/siyuan-cli/references/error-handling.md)

建置、測試、真實驗收與貢獻說明：[CONTRIBUTING.md](CONTRIBUTING.md)。

[版本變更](CHANGELOG.md)

## 致謝與授權

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
