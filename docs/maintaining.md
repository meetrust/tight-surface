# 维护与同步

这个仓库是 Tight Surface 唯一的修改入口。现行协作以 [AGENTS.md](../AGENTS.md)、[仓内 Skill](../skill/SKILL.md) 和本次授权为准。下表、组件展示页（Design System artifact）的双向同步和 Claude 技能更新卡片仅适用于旧版交接。

## 检查并生成本地试验包

从完整源码仓根目录运行。[预览分支和 PR 工作流](../.github/workflows/check.yml)和本机共用[同一脚本](../tools/check-and-pack.sh)。[实测环境与支持边界](control-contract/cross-platform.md)列出版本、输入和未测项。

首次准备使用隔离的 Python 环境，按[锁定版本](../tools/surface/requirements.txt)安装，并为这个 Python 的 Playwright 准备 Chromium Headless Shell。根目录和[站点及参考示例](../site/README.md)各用自己的锁。准备命令见[共用工作流](../.github/workflows/quality.yml)的 `Prepare dependencies`，`npm ci` 会重建对应的 `node_modules`。离线时使用已核对的同版包和浏览器，npm 缓存齐备时可给安装命令加 `--offline`。依赖已就绪就跳过准备。

```sh
sh tools/check-and-pack.sh
```

脚本先打印本次独立的空目录。按以下顺序执行，任何一步失败即返回该步退出码。修复首个错误后重跑同一命令，只看新目录。

1. [根检查](../package.json)依次核对类名、Surface、组件预览、页面、严格 CLI 和根 README。遇到 `missing relative target`，按报错行从 README 所在目录核对目标路径和大小写，修复引用。外链和 GitHub 实际显示另验。
2. `python3 -IB tools/skill_check.py` 核对 Skill 引用、索引、规则和版本。
3. `npm run build --prefix site` 在关闭 Astro 遥测后生成 `site/dist/`，同次构建包含参考示例。按日志区分 Astro 与 Vite 错误。
4. 前三步均成功后，[打包脚本](../skill/pack.mjs)才在该空目录生成 `meetrust-tight-surface-3.0.0-rc.1.tgz`。核对 npm 输出的文件列表、版本和完整性。根包保留 `tight-surface@2.8.0` 和 `private: true`。

将 `TGZ` 设为本次输出中候选包的绝对路径。在独立项目根运行下列命令，新装或从未改动的本地试验版升级。用 Codex 打开项目，检查技能列表和 `.agents/skills/tight-surface-ui/contracts.json` 中的实际版本。已有外来目录或本地修改时，安装器保留原目录并退出。

```sh
npx --offline --yes --package="$TGZ" tight-surface
```

### 何时还需单独验证

根检查只覆盖上述范围。用 `node tools/contracts.mjs list` 查五类契约，按[仓内指南](../skill/SKILL.md#选检查与反例)选择适用的正式检查。协议 1 只在 `execution=COMPLETED` 且 `qualityGate=PASS` 时放行。发现、普通 findings、诊断、执行错误和缺证都不能放行。`verify` 退出 0 仅说明证据相符，已核验的失败仍然阻断。

PR 只检查和打包。指定预览更新首次运行时，工作流先在独立检出中故意把 MIT 徽章链接改指文档许可。须核实检查失败、没有产物且发布任务跳过。再对原文运行同一流程。发布任务只接收本次检查成功的产物，核对本地实包摘要、npm 身份、作用域权限、版本和标签。唯一目标是 `@meetrust/tight-surface@3.0.0-rc.1`，仅用 `rc` 标签。未取得条件就停止，不能用重跑补发。

预发布的实际结论须核对运行记录和 npm 实物。TS-UP-05 仍阻止正式发布。以下正式门禁、矩阵和授权要求继续适用。

## 对应关系

| 仓库 | 同步到 |
|---|---|
| `design-system/<路径>` | Design System artifact 的 `project/<路径>` |
| `skill/SKILL.md` | tight-surface-ui 技能 |

Artifact 里由类型提供的文件（`SKILL.md`、`artifact-type/`、`index.html`）不进仓库，也不需要同步。

## 发布一个版本

候选验收和正式发布分别批准。v2.8.0 的严格门禁、P2 固定来源及消费方迁移见[候选表面契约](../tools/surface/CANDIDATE.md)。

1. 在 `design-system/` 里修改；新增或改动的规则同时写进 `skill/SKILL.md`。
2. 按语义化版本更新 `package.json` 和 `package-lock.json`（新增或兼容改进升次版本，兼容修正升修订号，删除或重命名公开 Token 升主版本），在 `CHANGELOG.md` 顶部写本次变化，更新 README 的版本徽章与 `design-system/design-system.json` 的 `lastChange`。若共享契约文件有改动，更新契约 manifest，记录与已验收提交的 SHA-256 差异。
3. 运行 `npm ci`、`npm run check`，用固定依赖分别在 Chromium 与 WebKit 跑共享契约，另跑严格 CLI、完整性变异检查和 `git diff --check`。按 [GitHub README 规范](../design-system/github-readme.md)检查 README 与四种预览。需要交付的页面逐主题、视口和作用域通过严格门禁。
4. 记录候选 SHA、检查结果和交验来源。推送独立候选分支和开 Draft PR 须分别获得授权。
5. 正式发布获批后，按授权将通过验收的公开快照合入 `main`，保持内部研发历史隔离，验证发布提交的文件树和契约哈希。打带说明的版本标签、推送标签和创建 GitHub Release 均须取得相应授权。
6. 同步 artifact：把改动的文件发布到 `project/` 下的同名路径，`design-system.json` 最后发布。运行 `python3 tools/manifest.py`，把输出的 SHA-256 与 artifact 文件清单逐行对照。
7. `skill/SKILL.md` 有改动时，通过技能更新卡片保存并核对版本。

## 表面检测核心

相邻表面的规则只有一份实现：`tools/surface/engine.js`。page_check 和组件预览检查共用这份引擎，契约见[表面规则](../tools/surface/README.md)。下游同步须逐仓获准。LoopLab 等消费方是否使用相同字节，须核对各仓固定的上游提交、清单和实际加载的引擎摘要。

1. 先提交手写期望和新夹具，使用固定旧引擎运行 `python3 tools/surface_contract_test.py --expect-only`。记录真实 Red、引擎与夹具哈希。后续用相同字节的夹具复测。
2. 确认期望成立，与逐条 Golden 差异核对授权的规则变化。用 Chromium 的 `--write-golden` 更新 Golden。两种浏览器对冻结 Golden 的运行只读。
3. 运行 `python3 tools/surface_contract_test.py --write-manifest`。判定变化升级规则集，夹具变化升级夹具集，不兼容公共输出变化升级 schema 并附迁移说明。固定发布候选源码后保存原始报告、各命令退出码、引擎哈希与固定提交。
4. 消费方从已批准的固定上游提交导入契约文件，并用自己的适配器跑同一份夹具。核验 `manifest.json`、标准化 Golden 和 raw schema。

## 反向同步

如果直接在 artifact 里改过文件，先把这些文件取回仓库（同样按 sha256 核对），提交之后再开始下一次修改，避免两边分叉。
