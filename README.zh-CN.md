# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

[![npm version](https://img.shields.io/npm/v/@unclemicdo/siyuan-cli)](https://www.npmjs.com/package/@unclemicdo/siyuan-cli)
[![CI](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml/badge.svg)](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml)
[![Node.js LTS](https://img.shields.io/badge/node-22%20%7C%2024%20%7C%2026%20LTS-339933)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

**给 Agent 一套能检索、引用、回写思源笔记的本地知识库。**

`sy` 是面向 Agent 的 [思源笔记](https://github.com/siyuan-note/siyuan) 命令行。它按块检索原文并带上 ID 与路径，只读取问题需要的上下文，再用同一套 JSON 契约写回。安装包内含 Skill，Claude Code、Codex 等 Agent 能直接从任务走到原文出处。

## 为什么要装

| 关注点 | 直接调 HTTP / 薄封装 | `sy` |
| --- | --- | --- |
| 检索取证 | 单接口，容易猜错参数或把整本塞进上下文 | 混合检索（关键词 + 语义，RRF 融合），每条命中都带 `id`、`rootID`、`hPath` |
| 上下文与上限 | 静默截断，或直接撑爆上下文窗口 | `doc outline` + 章节/相邻块按预算读取，带 `omitted.nextIds`；SQL 显式暴露内核 64 行上限 |
| 局部失败 | 抛出堆栈或只给空数组 | 引擎诊断、诚实告警（如 `SEMANTIC_ONLY_RESULTS_VERIFY`）、结构化错误 |
| Agent 上手 | 靠提示词硬塞，或先翻二十条 `--help` | 内置 `siyuan-cli` Skill 把任务映射到最短命令，一次只加载一个参考文档 |

不猜接口、不循环翻 `--help`——Agent 第一次调用就能直接取证并标注出处。

`sy workflow search --json` 输出示例（合成数据，已精简）：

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
        "content": "周五 API 冻结后发布 v2。",
        "source": "both"
      }
    ]
  }
}
```

## 安装

需要 **Node.js 22／24／26 LTS**（推荐 26）以及正在运行的思源实例。最低补丁版本见 [package.json](package.json)。`sy` 直连你的内核 API，不托管笔记，也不直接离线读写 `.sy` 文件。

```bash
npm install -g @unclemicdo/siyuan-cli
```

把内置 Skill 装进 Agent 会读取的目录：

```bash
# Claude Code
sy skill install --target-dir ~/.claude/skills

# Codex
sy skill install --target-dir ~/.codex/skills

# Cursor 及其他读取 ~/.agents/skills 的 Agent
sy skill install --target-dir ~/.agents/skills
```

省略 `--target-dir` 会自动探测 `~/.claude/skills`、`~/.codex/skills` 或 `~/.agents/skills`。默认以符号链接安装（`--mode link`）；需要独立副本时加 `--mode copy`，仅在确认替换已有安装时加 `--force`。项目内 skill 目录请显式传入 `--target-dir`。

从思源 **设置 → 鉴权 → API token** 复制令牌。单行快速验证（无需配置文件）：

```bash
SIYUAN_BASE_URL=http://127.0.0.1:6806 SIYUAN_TOKEN=YOUR_SIYUAN_TOKEN sy system version --json
```

或者保存一次长期使用：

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

随后可以这样向 Agent 提问：

> 请用 siyuan-cli（`sy`）查找项目计划相关笔记，阅读原文后总结关键决定，并标注来源。

**使用** `sy` 操作笔记的 Agent 从 [SKILL.md](skills/siyuan-cli/SKILL.md) 进入。**改这个仓库**的 Agent 从 [AGENTS.md](./AGENTS.md) 进入。

## 先试一下

主题检索（Agent 默认路径），再读原文上下文：

```bash
sy workflow search --query "项目计划" --group-by doc --json
sy workflow read-context --ids BLOCK_ID --json
```

长文先看大纲再按节读取，或按已知标题查找／导出整篇文档：

```bash
sy doc outline --id DOCUMENT_ID --json
sy search block --query "项目计划" --types document --search-hpath --json
sy doc export-md --id DOCUMENT_ID --json
```

创建笔记（用 `notebook list` 返回的 ID 替换 `NOTEBOOK_ID`）：

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# CLI 示例

- [ ] 检查项目计划
EOF
```

向已有文档追加用 `block append`；批量改块用 `workflow block-batch`。

## `sy` 能做什么

| 你要做的事 | 从这里开始 |
| --- | --- |
| 查一个主题或转述过的事实 | `workflow search --group-by doc`，然后 `workflow read-context` |
| 读一篇长的结构化文档 | `doc outline`，再对目标章节 `workflow read-context` |
| 已知标题、路径，或由块 ID 反查所属文档 | `search block --types document --search-hpath`，`doc resolve-path`，`path block-doc` |
| 创建或更新笔记 | `doc create`，`block append`，`workflow doc-upsert`，`workflow block-batch` |
| 数据库、标签、反向链接 | `av`，`attr`，`tag`，`ref`，`graph` |
| 模板、文件、资源 | `template`，`asset`，`file`，`export` |
| 计数与聚合 | `sql query`，`workflow sql-report` |
| 当前工作区（只读） | `workspace info`，`workspace list` |
| 嵌入模型 / 索引 | `embedding` |

语义搜索需要在思源中配置嵌入服务；未配置时仍可使用关键词搜索。用 `sy --help` 查看命令与参数。

## 可靠性与安全

- **单引擎降级仍可用：** 混合检索用 RRF 融合关键词与语义结果，任一引擎失败仍返回可用结果。由于思源语义接口不返回相似度分，纯语义命中会给出 `SEMANTIC_ONLY_RESULTS_VERIFY` 告警。
- **全链路显式截断：** `workflow read-context` 采用 max-min 公平预算分配并返回 `omitted.nextIds`；不带 `LIMIT` 的 `sql query` 会通过 `meta.truncated: true` 暴露内核的 64 行默认上限。
- **传输与文件加固：** 禁用重定向、32 MiB 解压响应上限、远程连接强制 HTTPS、密钥永不回显、托管文件原子写入，Skill 替换失败自动回滚。
- **发布经真实验证：** 基于真实 **SiYuan 3.8.10 与 3.9.0** 验收；CI 在 Node 22／24／26 LTS 矩阵运行测试、`npm audit` 与公开产物守卫；使用 npm trusted publishing（含 provenance）发布。

## 配置

- 上述配置文件可长期使用，也支持 `SIYUAN_TOKEN`、`SIYUAN_BASE_URL`、`SIYUAN_TIMEOUT` 和 `SIYUAN_PROFILE`。设置 `$XDG_CONFIG_HOME` 时，配置目录跟随该变量。
- 全局参数放在子命令前，例如 `sy --profile local notebook list --json`。优先级为命令行参数 → 环境变量 → 所选 profile → 默认值；API token 从环境或 profile 读取。
- 远程连接使用 HTTPS。仅在受信任的加密隧道中，通过 `SIYUAN_ALLOW_INSECURE_HTTP=1` 或 profile 的 `allowInsecureHttp: true` 显式允许 HTTP。
- 具体操作取决于目标思源内核的 API 和权限。
- API / workflow 命令支持 `--json`；`skill install` 和 `repl` 面向交互。检查 `ok`、错误详情及逐项结果；失败时退出码非零。

## 文档

运行时 Skill（任务 → 命令）：[SKILL.md](skills/siyuan-cli/SKILL.md)

- [检索与原文取证](skills/siyuan-cli/references/search.md)
- [写入、模板、文件与导出](skills/siyuan-cli/references/writes-files-exports.md)
- [AV 数据库](skills/siyuan-cli/references/av-rendering.md)
- [标签、双链与关系图](skills/siyuan-cli/references/tags-links-graphs.md)
- [嵌入配置与安全密钥输入](skills/siyuan-cli/references/embedding.md)
- [错误恢复](skills/siyuan-cli/references/error-handling.md)

在本仓库里改代码：[AGENTS.md](./AGENTS.md)。构建、测试、真实验收与发版：[CONTRIBUTING.md](CONTRIBUTING.md)。

[版本变更](CHANGELOG.md)

## 致谢与许可

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
