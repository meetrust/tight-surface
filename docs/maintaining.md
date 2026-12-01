# 维护与同步

这个仓库是 Tight Surface 唯一的修改入口。Design System artifact「Tight Surface」是可浏览的组件展示页，`skill/SKILL.md` 是给 Claude 用的技能版本，三处内容要保持一致。

## 对应关系

| 仓库 | 同步到 |
|---|---|
| `design-system/<路径>` | Design System artifact 的 `project/<路径>` |
| `skill/SKILL.md` | tight-surface-ui 技能 |

Artifact 里由类型提供的文件（`SKILL.md`、`artifact-type/`、`index.html`）不进仓库，也不需要同步。

## 发布一个版本

候选验收和正式发布分别批准。v2.8.0 Candidate 的门禁、固定来源及消费方迁移见[候选表面契约](../tools/surface/CANDIDATE.md)。

1. 在 `design-system/` 里修改；新增或改动的规则同时写进 `skill/SKILL.md`。
2. 运行 `npm ci` 和 `npm run check`，再用固定依赖运行同一套 WebKit 共享夹具。需要交付的页面逐主题、视口和作用域通过严格门禁。
3. 按语义化版本定版本号：在 `CHANGELOG.md` 顶部写本次变化，更新 README 的版本徽章，把 `design-system/design-system.json` 的 `lastChange` 改成本次说明。
4. 提交，打带说明的标签（`git tag -a v2.4.0 -m "..."`），推送分支和标签。
5. 同步 artifact：把改动的文件发布到 `project/` 下的同名路径，`design-system.json` 最后发布。
6. 运行 `python3 tools/manifest.py`，把输出的 sha256 与 artifact 的文件清单逐行对照，全部一致才算同步完成。
7. `skill/SKILL.md` 有改动时，通过技能更新卡片保存。

## 表面检测核心

相邻表面的规则只有一份实现：`tools/surface/engine.js`。page_check、组件预览检查和下游项目（LoopLab）都执行这同一份字节，契约写在 `tools/surface/README.md`。

1. 先提交手写期望和新夹具，使用固定旧引擎运行 `python3 tools/surface_contract_test.py --expect-only`。记录真实 Red、引擎与夹具哈希。后续用相同字节的夹具复测。
2. 确认期望成立，与逐条 Golden 差异核对授权的规则变化。用 Chromium 的 `--write-golden` 更新 Golden。两种浏览器对冻结 Golden 的运行只读。
3. 运行 `python3 tools/surface_contract_test.py --write-manifest`。判定变化升级规则集，夹具变化升级夹具集，不兼容公共输出变化升级 schema 并附迁移说明。固定发布候选源码后保存原始报告、各命令退出码、引擎哈希与固定提交。
4. 消费方从已批准的固定上游提交导入契约文件，并用自己的适配器跑同一份夹具。核验 `manifest.json`、标准化 Golden 和 raw schema。

## 反向同步

如果直接在 artifact 里改过文件，先把这些文件取回仓库（同样按 sha256 核对），提交之后再开始下一次修改，避免两边分叉。
