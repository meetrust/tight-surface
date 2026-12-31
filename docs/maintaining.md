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
4. 前三步均成功后，[打包脚本](../skill/pack.mjs)才在该空目录生成 `meetrust-tight-surface-3.0.0-rc.1.tgz`。用 `sh tools/check-and-pack.sh --with-stable` 复现 CI，同一轮检查通过后还会从源码单独生成 `meetrust-tight-surface-3.0.0.tgz`，用于稳定版安装、升级和发布前核验。分别核对文件列表、版本和完整性。根包保留 `tight-surface@2.8.0` 和 `private: true`。

本地验证时，将 `TGZ` 设为本次输出中稳定版原包的绝对路径。在隔离项目根运行下列命令，新装或从未改动的公开 RC 升级。用 Codex 打开项目，检查技能列表和 `.agents/skills/tight-surface-ui/contracts.json` 中的实际版本。已有外来目录或本地修改时，安装器保留原目录并退出。

```sh
npx --offline --yes --package="$TGZ" tight-surface
```

### 何时还需单独验证

根检查只覆盖上述范围。用 `node tools/contracts.mjs list` 查五类契约，按[仓内指南](../skill/SKILL.md#选检查与反例)选择适用的正式检查。协议 1 只在 `execution=COMPLETED` 且 `qualityGate=PASS` 时放行。发现、普通 findings、诊断、执行错误和缺证都不能放行。`verify` 退出 0 仅说明证据相符，已核验的失败仍然阻断。

PR 只检查和打包。预览分支推送及故障恢复先在隔离检出中把 MIT 徽章改指文档许可。原生检查须仅报该错误，输出目录须为空，两个版本都不能上传或进入下游。恢复原文后用同一工作流在干净检出中构建。每次尝试单独上传两个原包组成的产物。只有获准快照的检查通过后，`publish` 任务才能按产物 ID 取回两包，逐一核对本地已测摘要、包名、版本、访问级别和标签。运行器没有 npm 发布身份。

### 核验受检包与发布授权

在同树的干净源码仓使用已登录的 GitHub CLI 和 npm 11.21.3。将 `RUN` 设为预览快照的 push 运行号，`STABLE_TGZ` 指向本地检查的稳定版原包。执行只读预检。

```sh
python3 -IB tools/publish-rc.py "$RUN" "$STABLE_TGZ" --stable
```

入口核对最新尝试、远端尖端、唯一父、同树、拒绝及放行任务、核准工件 ID、ZIP 摘要和稳定包字节。随后核对 npm 官方源、作用域所有者、写权限、双因素认证、3.0.0 未占用、现有标签及公开 RC 的完整性。入口从原包解出目录，禁用脚本并离线重打，要求逐字节相同。见到 `Preflight passed` 后仍以非零码停在授权前。普通 PR、错包和本地 RC 对照包均无发布资格。

仅在同版综合独立验收通过、所有者另行明确批准该运行、唯一工件及稳定包 SHA-256，且确认尚未尝试写入后，才可在原命令末尾加 `--publish-once`。所有者须在交互终端确认 `APPROVE 包名@版本 latest 运行号 工件ID SHA-256`，并亲自完成 npm 官方认证。开关本身不授权。入口只从核过的目录向官方源公开发布 3.0.0，指定 `latest`，保留 `rc`。尝试记录仅保护当前副本。任何结果不明时只读核对完整标签集、默认选版、元数据和实物，禁止重试或换副本补发。

2026-12-31 核到 `rc` 和 `latest` 均指向已发布的 `3.0.0-rc.1`。试用须固定 `npx --yes @meetrust/tight-surface@3.0.0-rc.1`。该原包 SHA-256 为 `d1765e99e291bd42cdfe55a8f50daa59ea2cbba7827117b5bc0f9e4197c45cba`，与同版本号的本地对照包不同，禁止补发。公开 RC 的 `_resolved` 仍含临时路径，不要直接用 TGZ 路径作为发布输入。

3.0.0 发布后，匿名核对默认、固定版本和两个标签的解析、完整性、公开字段及下载字节。再分别用 `npx --yes @meetrust/tight-surface` 新装和用 `npx --yes @meetrust/tight-surface@3.0.0` 从公开 RC 升级。

2026-12-31，TS-V3-D67 解除了 TS-UP-05 的独立 P1 发布阻断。受控检查、拒绝与恢复、产物核验和所有者授权继续生效。稳定版未获发布授权。

## 对应关系

| 仓库 | 同步到 |
|---|---|
| `design-system/<路径>` | Design System artifact 的 `project/<路径>` |
| `skill/SKILL.md` | tight-surface-ui 技能 |

Artifact 里由类型提供的文件（`SKILL.md`、`artifact-type/`、`index.html`）不进仓库，也不需要同步。

## 源码版本与历史同步流程

以下是源码仓的历史流程。项目级 Skill 发布按上节执行，根包仍为私有的 2.8.0。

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
