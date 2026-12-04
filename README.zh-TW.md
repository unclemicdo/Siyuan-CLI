# Siyuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

面向 Agent 的 SiYuan Note CLI。

從 [SKILL.md](skills/siyuan-cli/SKILL.md) 選任務，只讀取相關參考。

## 安裝與連線

需要 Node.js >=22.10.0、運行中的 SiYuan 核心及 API token。近期唯讀實測使用 SiYuan 3.8.10；真實憑證使用既有管理方式，不要公開或內聯到命令。

```bash
npm install -g @unclemicdo/siyuan-cli
export SIYUAN_BASE_URL=http://127.0.0.1:6806
export SIYUAN_TOKEN=your-token
sy system version --json
```

[Configuration / profiles](README.md#configuration)

## Agent skill

npm 包內建 `skills/siyuan-cli/`。下例安裝到 Codex；Claude Code 改用 `~/.claude/skills`。預設軟連結，需要副本用 `--mode copy`；僅在確實要取代時加 `--force`。

```bash
sy skill install --target-dir ~/.codex/skills
```

## 任務入口

已知 ID 直接讀取 `block get` / `doc export-md`；路徑用 `doc resolve-path`；標題用 `search block --types document --search-hpath`；統計用 `sql query` 或 AV。

```bash
sy workflow search --query "project decisions" --group-by doc --json
sy workflow read-context --ids <hit-id-1>,<hit-id-2> --json
sy doc create --notebook <notebook-id> --path /Projects/Alpha --json <<'EOF'
# Alpha

- [ ] Follow-up
EOF
```

主題問題先檢索，再批次讀原文，僅補查證據缺口。預設 Markdown 預算共 12000 字元、每個上下文 6000 字元；檢查遺漏和續讀，完成狀態不保證正確或窮盡資料。

- [Search and evidence](skills/siyuan-cli/references/search.md)
- [Writes, templates, files](skills/siyuan-cli/references/writes-files-exports.md)
- [AV databases](skills/siyuan-cli/references/av-rendering.md)
- [Tags, references, graphs](skills/siyuan-cli/references/tags-links-graphs.md)
- [Embedding](skills/siyuan-cli/references/embedding.md)

`sy --help` → `sy <group> <command> --help`

工作區身分與已登記路徑（唯讀）：

```bash
sy workspace info --json
sy workspace list --json
```

路徑屬於所連線核心的主機。`closed:false` 表示該已登記路徑處於開啟／鎖定狀態，不一定是目前核心的工作區；目前身分以 `info` 為準。權限受限時清單可能為空。不提供工作區建立、刪除、選擇或切換命令。

## JSON 與恢復

API/workflow 使用 `--json`；`skill install` / `repl` 是互動工具。檢查 `ok`、引擎和逐項結果，依[錯誤信號恢復](skills/siyuan-cli/references/error-handling.md)。

## 開發與驗收

倉庫中執行 `npm ci`、`npm run verify` 測試並重建 `dist`。連結的 `sy` 使用 `dist`；skill 連結立即更新文件。`npm run dev -- ...` 只可在倉庫根目錄使用。

```bash
npm run skill:install -- --target-dir ~/.codex/skills
node scripts/acceptance-search.mjs --cases /absolute/path/cases.json --out /absolute/path/report.json
```

唯讀實測用例以已確認原文為基準；個人資料放在 Git 忽略的 `docs/internal/` 或倉庫外。它檢查檢索取證，不代表通用 agent 答案品質。其他 live 腳本可能寫資料，先核對範圍。

[Acceptance case schema](README.md#acceptance-case-schema)

## 致謝與許可

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/API.md) · [LICENSE](./LICENSE) (MIT)
