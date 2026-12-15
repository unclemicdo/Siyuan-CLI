# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

让 AI Agent 或命令行直接检索、阅读和维护你的思源笔记。

## 能帮你做什么

- 读取原文及相邻上下文，保留块 ID 和文档路径，方便核对来源。
- 把重复的笔记更新、数据库操作和导出变成可复用的命令。
- 通过结构化 JSON 和内置 Agent Skill，接入脚本及 AI 工作流。

## 快速开始

支持 **Node.js 22／24／26 LTS**，请使用对应主线的最新安全补丁，**推荐 26 LTS**。最低可接受补丁见 [package.json](package.json)。还需要运行中的思源实例及其 API token。

### 1. 从 npm 安装

```bash
npm install -g @unclemicdo/siyuan-cli
```

### 2. 连接思源

在思源的**设置 → 鉴权 → API token** 中获取令牌。创建 `~/.config/siyuan-cli/config.json`，将 `YOUR_SIYUAN_TOKEN` 替换为你的令牌：

目录不存在时先创建：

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

限制配置文件权限，再检查连接：

```bash
chmod 600 ~/.config/siyuan-cli/config.json
sy system version --json
```

### 3. 查找并阅读笔记

将查询内容换成你自己的笔记标题：

```bash
sy search block --query "项目计划" --types document --search-hpath --json
```

从结果的 `data.blocks` 中选一个 `id`，替换下面的 `DOCUMENT_ID`，读取完整 Markdown：

```bash
sy doc export-md --id DOCUMENT_ID --json
```

## 让 Agent 使用

npm 包已内置 `siyuan-cli` Skill。安装上述 CLI 后，按使用的 Agent 选择一条命令进行注册：

```bash
# Codex
sy skill install --target-dir ~/.codex/skills

# Claude Code
sy skill install --target-dir ~/.claude/skills
```

已有安装时，仅在确认要替换后添加 `--force`。

随后可以这样向 Agent 提问：

> 请使用 siyuan-cli 查找项目计划相关笔记，阅读原文后总结关键决定，并标注来源。

[SKILL.md](skills/siyuan-cli/SKILL.md) 是 Agent 的统一入口：按任务选命令，只加载相关参考文档。

## 创建笔记

先列出笔记本，再用目标笔记本返回的 ID 替换 `NOTEBOOK_ID`：

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# CLI 示例

- [ ] 检查项目计划
EOF
```

返回结果包含新文档 ID。向已有文档追加内容使用 `block append`；批量处理块使用 `workflow block-batch`。

## 能力概览

| 任务 | 命令入口 |
| --- | --- |
| 检索与原文上下文 | `search block`, `workflow search`, `doc outline`, `workflow read-context` |
| 文档与块操作 | `doc`, `block`, `workflow doc-upsert`, `workflow block-batch` |
| 数据库与关联信息 | `av`, `attr`, `tag`, `ref`, `graph` |
| 模板、文件与导出 | `template`, `asset`, `file`, `export` |
| 当前工作区与已登记路径（只读） | `workspace info`, `workspace list` |
| 结构化查询与嵌入设置 | `sql`, `embedding` |

混合搜索融合关键词（支持可选 `query` 的 AND/OR 语法）和语义结果。语义搜索需要在思源中配置嵌入服务；未配置时仍可使用关键词搜索。面对较长的结构化文档，可先用 `doc outline` 查看目录再用 `workflow read-context` 批量读取目标章节原文。

用 `sy --help` 和 `sy workflow read-context --help` 查看命令与参数。

## 配置与兼容性

- 上述配置文件可长期使用，也支持 `SIYUAN_TOKEN`、`SIYUAN_BASE_URL`、`SIYUAN_TIMEOUT` 和 `SIYUAN_PROFILE` 环境变量。设置 `$XDG_CONFIG_HOME` 时，配置目录跟随该变量。
- 全局参数放在子命令前，例如 `sy --profile local notebook list --json`。优先级为命令行参数 → 环境变量 → 所选 profile → 默认值；API token 从环境或 profile 读取。
- 远程连接使用 HTTPS。仅在受信任的加密隧道中，通过 `SIYUAN_ALLOW_INSECURE_HTTP=1` 或 profile 的 `allowInsecureHttp:true` 显式允许 HTTP。
- 当前真实验收使用 **SiYuan 3.8.10**；具体操作取决于目标内核的 API 和权限。
- API/workflow 命令支持 `--json`；`skill install` 和 `repl` 面向交互。检查 `ok`、错误详情及逐项结果；失败时退出码非零。

## 文档与开发

- [检索与原文取证](skills/siyuan-cli/references/search.md)
- [写入、模板、文件与导出](skills/siyuan-cli/references/writes-files-exports.md)
- [AV 数据库](skills/siyuan-cli/references/av-rendering.md)
- [标签、双链与关系图](skills/siyuan-cli/references/tags-links-graphs.md)
- [嵌入配置与安全密钥输入](skills/siyuan-cli/references/embedding.md)
- [错误恢复](skills/siyuan-cli/references/error-handling.md)

构建、测试、真实验收与贡献说明：[CONTRIBUTING.md](CONTRIBUTING.md)。

[版本变更](CHANGELOG.md)

## 致谢与许可

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
