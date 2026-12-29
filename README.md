<div align="center">

<sub><b>DESIGN SYSTEM</b></sub>

# Tight Surface

**界面设计语言 · Interface design language**

让读者看清数据，找到下一步操作。<br>
*See the data and what to do next.*

[![源码版本 v2.8.0](https://img.shields.io/badge/source-v2.8.0-ffb347?style=flat-square&labelColor=111723)](package.json)
<br><sub>根包版本 · Root package version</sub>

[概览 Overview](#概览--overview) · [内容 Contents](#页面内容--contents) · [运行 Run](#本地运行--run-locally)

</div>

| 任务 Task | 从这里开始 Start here |
|---|---|
| 让 Agent<br>审阅界面<br><sub>Review a UI with an agent</sub> | 指定[仓内 Skill](skill/SKILL.md)<br>和目标文件<br><sub>Select the local skill and the file to review</sub> |
| 设计页面<br><sub>Design a page</sub> | 用[间距与布局](design-system/README.md#间距与布局)组织信息<br><sub>Group related information with spacing</sub> |
| 编写首页<br><sub>Write a README</sub> | [阅读规范](design-system/github-readme.md)：双语与链接<br><sub>Check both languages and links</sub> |

<sub>v3.0.0 研发预览。当前需显式选择仓内 Skill。<br>v3.0.0 development preview. Select the local skill explicitly.</sub>

## 概览 · Overview

Tight Surface 是一套开源设计语言，适用于开发工具、数据页面和 Agent 应用。你和编程助手可以沿用项目的技术栈，按同一套规则构建和审阅界面。

用间距将相关的标签、数值和操作分组。琥珀色标出当前项，冰蓝色标出链接。默认主题是暗夜（Night）。在根元素上设置 `data-theme="day"` 切换到白昼（Day），布局和尺寸保持不变。

Tight Surface is an open-source design language for developer tools, data pages and agent apps. You and your coding agent can build and review interfaces in your existing stack using the same rules.

Use spacing to group labels, values and actions. Amber marks the current item and ice blue marks links. Night is the default theme. Set `data-theme="day"` on the root element to switch to Day without changing layout or sizing.

| **2** | **28** | **29** |
|---|---|---|
| 主题<br><sub>Themes</sub> | 组件说明<br><sub>Component guides</sub> | 预览片段<br><sub>Previews</sub> |

## 页面内容 · Contents

| 需要做什么 Task | 参考资料 Reference |
|---|---|
| 配色、字阶与间距<br><sub>Choose colours, type and spacing</sub> | [设计基础](design-system/README.md)<br>[设计变量](design-system/tokens.css)<br><sub>Foundations and CSS variables</sub> |
| 面板间距与焦点环<br><sub>Check panel gaps and focus rings</sub> | [表面契约](tools/surface/README.md#规则)<br><sub>Surface contract</sub> |
| 发现内容溢出<br>与数据不一致<br><sub>Find overflow and data mismatches</sub> | [内容契约](docs/content-contract/specification.md)<br><sub>Content contract</sub> |
| 核对按钮尺寸<br>与命中区域<br><sub>Check button sizes and hit targets</sub> | [按钮指南](design-system/components/Button/README.md)<br>[控件契约](docs/control-contract/specification.md)<br><sub>Button guide and Control contract</sub> |
| 加载、取消与重试<br><sub>Handle loading, cancellation and retries</sub> | [交互](design-system/interaction.md)、[动效](design-system/motion.md)<br>[异步报告](design-system/async-action.md)<br><sub>Interaction, motion and the async report</sub> |
| 设计任务审批<br>与结果预览<br><sub>Design approvals and result previews</sub> | [Agent 界面模式](design-system/agent-ui-patterns.md)<br><sub>Agent UI patterns</sub> |

## 本地运行 · Run locally

根包 `tight-surface@2.8.0` 标为 `private: true`。v3.0.0 尚未发布，`npx` 安装和升级仍在规划中。已在 Codex 中手动选用仓内 Skill 审阅页面、按钮和首页。尚未验证全局注册或自动发现。

The root package `tight-surface@2.8.0` is marked `private: true`. v3.0.0 is unreleased. Installation via `npx` and upgrades are planned. In Codex, we selected the local skill explicitly to review a page, a button and a README. Global registration and automatic discovery remain unverified.

**试用指南 · Try the skill**

确保编程助手能读取本仓库的[项目说明](AGENTS.md)和 Skill。选中[异步报告页面](tools/control-contract/reference/interaction-lab/async/index.html)，发送下面的指令。审阅自己的项目时，换成实际文件和按钮名称。

Give your coding agent access to this repository, including the [project instructions](AGENTS.md) and skill. Select the [async report page](tools/control-contract/reference/interaction-lab/async/index.html) and send this prompt. For your own project, substitute your file and button labels.

> 先读 `AGENTS.md`，使用 `skill/SKILL.md` 中的 `tight-surface-ui`。审阅所选页面的“生成报告”和“取消”按钮。检查主操作、按钮间距和键盘焦点。给出文件、行号和修正建议，注明哪些行为尚未实测。

> Read `AGENTS.md` and use `tight-surface-ui` from `skill/SKILL.md`. Review the `生成报告` (Generate report) and `取消` (Cancel) buttons on the selected page. Check the primary action, spacing and keyboard focus. Cite files and lines, suggest fixes and flag any untested behaviour.

[示例样式](tools/control-contract/reference/interaction-lab/async/report.css)用父容器的 `gap: var(--sp-2)` 给按钮留出 8 px。若按钮的外边距让间距过大，移除多余的外边距，再量实际间距，用 Tab 检查焦点环。

For example, the [sample styles](tools/control-contract/reference/interaction-lab/async/report.css) set `gap: var(--sp-2)` on the parent to space buttons 8 px apart. If button margins add extra space, remove the redundant margins, measure the gap again and press Tab to check the focus ring.

**运行检查 · Run checks**

在仓库根目录，用已配好[锁定依赖](tools/surface/requirements.txt)的 Python 环境检查首页和 Skill。第一条命令检查 README 格式和仓内链接，第二条核对入口、规则和版本。按报错修正后，重跑对应命令。要保留末尾换行，请打开 README.md 的 Raw 视图，从代码首行的行首选到结束围栏的行首。

From the repository root, use a Python environment with the [pinned dependencies](tools/surface/requirements.txt). The first command checks README formatting and local links. The second checks skill entry points, rules and versions. Fix reported errors and rerun the affected command. To keep the final newline, open README.md in Raw view and select from the start of the first code line to the start of the closing fence.

```sh
python3 -IB \
  tools/readme_check.py \
  README.md
python3 -IB \
  tools/skill_check.py
```

在现有页面中，先加载设计变量，再加载[组件样式](design-system/components/bundle.css)。按[契约索引](skill/contracts.json)选择检查，用[验收清单](design-system/qa.md)核对实际页面。

On an existing page, load the CSS variables before the [component styles](design-system/components/bundle.css). Choose checks from the [contract index](skill/contracts.json) and apply the [QA checklist](design-system/qa.md) to the live page.

预览片段只展示外观。按[运行说明](tools/control-contract/reference/interaction-lab/README.md#异步操作与四种-loader)构建交互示例。控件检查只覆盖部分行为，示例结果仅适用于实测环境和输入方式。

Previews show appearance only. Follow the [lab instructions](tools/control-contract/reference/interaction-lab/README.md#异步操作与四种-loader) to build the interactive example. Control checks cover a subset of behaviours. Example results apply only to the environments and inputs tested.

## 项目结构 · Structure

```md
- design-system/ 规范 · Specs
- skill/ 指南 · Guide
- tools/ 检查 · Checks
- docs/ 契约 · Contracts
```

## 数据说明 · Data notes

2026-12-29 按[主题定义](design-system/tokens.json)和[组件目录](design-system/components/)核对，共 2 个主题、28 份组件说明和 29 个预览片段。按子目录分别计数 `README.md` 和 `preview.html`。`Cover` 只有预览。

Checked on 2026-12-29 against the theme definitions and component directory. There are 2 themes, 28 component guides and 29 previews. Each subdirectory contributes its `README.md` and `preview.html` separately. `Cover` has only a preview.

## 同系列 · Companion projects

- [大模型可视化学习指南](https://github.com/meetrust/llm-visual-guide)<br><sub>A visual guide to large language models</sub>
- [斯坦福 AI 课程地图](https://github.com/meetrust/stanford-ai-courses)<br><sub>Map of Stanford AI courses</sub>
- [大模型 Attention 架构与技术路线对照](https://github.com/meetrust/attention-architectures)<br><sub>Comparing attention architectures and approaches in large language models</sub>

## 许可证 · License

- [MIT](LICENSE) 适用于项目代码、样式、设计变量、配置、脚本和文档中的代码示例<br><sub>Project code, styles, tokens, configuration, scripts and code examples in the docs</sub>
- [CC BY 4.0](LICENSE-DOCS.md) 适用于许可范围内的原创说明文字<br><sub>Original prose covered by the documentation license</sub>
- 第三方材料遵循各自的许可，图标集见 [Lucide 与 Feather 声明](design-system/icons/LICENSE-lucide.txt)<br><sub>Third-party materials retain their own licenses. See the Lucide and Feather notices for the icon sprite.</sub>
