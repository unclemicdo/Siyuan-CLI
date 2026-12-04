# Siyuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

面向 Agent 的 SiYuan Note CLI：检索取证、文档与块、AV 数据库、标签双链、模板、资源及导出。

Agent 从 [SKILL.md](skills/siyuan-cli/SKILL.md) 开始选任务，只读取相关参考；README 负责安装和开发。

## 安装与连接

需要 Node.js >=22.10.0、运行中的思源内核和 API token。近期只读实体验收使用 SiYuan 3.8.10，权限和兼容性取决于目标内核。真实凭证使用已有管理方式，不内联到命令或公开内容。

```bash
npm install -g @unclemicdo/siyuan-cli
export SIYUAN_BASE_URL=http://127.0.0.1:6806
export SIYUAN_TOKEN=your-token
sy system version --json
```

[Configuration / profiles](README.md#configuration)

## Agent skill

npm 包内置 `skills/siyuan-cli/`，它是维护源。下面安装到 Codex；Claude Code 使用 `~/.claude/skills`。默认软链接，需要副本才用 `--mode copy`；仅在确实要替换已有安装时加 `--force`，有效链接无需重装。

```bash
sy skill install --target-dir ~/.codex/skills
```

## 按任务选入口

已知 ID 直接用 `block get` / `doc export-md`；路径用 `doc resolve-path`；标题用 `search block --types document --search-hpath`；结构化筛选、统计和汇总用 `sql query` 或 AV。

```bash
sy workflow search --query "project decisions" --group-by doc --json
sy workflow read-context --ids <hit-id-1>,<hit-id-2> --json
sy doc create --notebook <notebook-id> --path /Projects/Alpha --json <<'EOF'
# Alpha

- [ ] Follow-up
EOF
```

主题和综合问题先聚焦检索，再批量读取原文，只针对具体缺口补搜。上下文 Markdown 预算默认总计 12000 字符、每个上下文 6000 字符。检查遗漏、错误和续读位置；完成状态不表示答案正确或资料穷尽。

- [Search and evidence](skills/siyuan-cli/references/search.md)
- [Writes, templates, files](skills/siyuan-cli/references/writes-files-exports.md)
- [AV databases](skills/siyuan-cli/references/av-rendering.md)
- [Tags, references, graphs](skills/siyuan-cli/references/tags-links-graphs.md)
- [Embedding](skills/siyuan-cli/references/embedding.md)

`sy --help` → `sy <group> <command> --help`

工作区身份与已登记路径（只读）：

```bash
sy workspace info --json
sy workspace list --json
```

路径属于所连接内核的主机。`closed:false` 表示该已登记路径处于打开／锁定状态，不一定是当前内核的工作区；当前身份以 `info` 为准。权限受限时列表可能为空。不提供工作区创建、删除、选择或切换命令。

## JSON 与恢复

API/workflow 命令支持 `--json`；`skill install` 和 `repl` 面向交互。成功包含 `ok`、`command`、`data`、`meta.duration_ms`；失败包含 `ok:false`、`error:{code,message,details}`，退出码非零。同时查看引擎、上下文及逐项结果，按[实际信号恢复](skills/siyuan-cli/references/error-handling.md)。

## 开发与验收

在仓库内运行 `npm ci`、`npm run verify`，执行测试并构建 `dist`。链接的 `sy` 执行构建产物，skill 链接直接跟随文档；修改源码后需要重建。无全局命令时，仅在仓库根目录使用 `npm run dev -- ...`。

```bash
npm run skill:install -- --target-dir ~/.codex/skills
node scripts/acceptance-search.mjs --cases /absolute/path/cases.json --out /absolute/path/report.json
```

只读实体验收以独立确认的原文事实为基准，分别记录任务调用、字节、耗时和额外校验调用，不打印原文或凭证。个人用例及报告放在 Git 忽略的 `docs/internal/` 或仓库外。它检查检索取证，不等同于通用 agent 回答质量评测。其他实体验收脚本可能写数据，先核对范围。

真实内核及笔记本冒烟测试需显式启用，直接复用 CLI 的配置文件或环境配置，无需把 token 导出到测试环境：

```bash
SIYUAN_LIVE_TESTS=1 npm test -- tests/test_full_e2e.spec.ts
```

获准执行临时写入验收时，使用全新的输出目录：

```bash
node scripts/e2e-isolated.mjs --run --out-dir /绝对路径/新目录
```

脚本建立唯一命名的临时笔记本，等待元数据就绪，写入已知数据，检查真实 CLI 的读回结果，最后仅清理本次记录的测试资源。保留资源清单、调用轨迹和报告供复核，不改全局嵌入设置或原有笔记本数据。

[Acceptance case schema](README.md#acceptance-case-schema) · [Controlled agent routing check](skills/siyuan-cli/evals/routing.md)

## 致谢与许可

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/API.md) · [LICENSE](./LICENSE) (MIT)
