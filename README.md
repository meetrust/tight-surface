<div align="center">

![日隙 · Tight Surface](site/public/favicon.svg)<br>
<sub><b>DESIGN SYSTEM</b></sub>

# Tight Surface

**开源设计语言 · Open-source design language**

用 Agent 生成界面，按契约检查与修复。<br>
*Build UI with your agent. Check it against design rules and fix what fails.*

[![源码版本 v2.8.0](https://img.shields.io/badge/source-v2.8.0-ffb347?style=flat-square&labelColor=111723)](package.json) [![代码 MIT](docs/readme-contract/assets/code-mit.svg)](LICENSE) [![文档 CC BY 4.0](docs/readme-contract/assets/docs-cc-by-4.0.svg)](LICENSE-DOCS.md)
<br><sub>npm 稳定版 v3.0.0 · 私有根包 v2.8.0<br>Stable npm package v3.0.0 · Private root package v2.8.0</sub>

[安装 Install](#本地运行--run-locally) · [检查 Check](skill/SKILL.md#选检查与反例) · [许可 License](#许可证--license)

</div>

| 任务 Task | 从这里开始 Start here |
|---|---|
| 生成周报<br><sub>Build a report</sub> | [安装技能与试用<br><sub>Install and try the skill</sub>](#本地运行--run-locally) |
| 检查间距<br><sub>Check spacing</sub> | [复现并修复间距问题<br><sub>Find and fix the short gap</sub>](#检查与修复--check-and-fix) |
| 查阅规范<br><sub>Read the rules</sub> | [间距与布局<br><sub>Spacing and layout</sub>](design-system/README.md#间距与布局) |

<sub>前两项共用一份周报，第三项解释如何选间距。<br>Use one report for both steps, then look up the rules.</sub>

![周报面板间距 24 → 8 → 24 px · Weekly report panel gap](docs/readme-contract/assets/surface-gap.gif)

两块一级独立面板上下至少间隔 24 CSS px。从 `sp-5` 切到 `sp-2` 后，浏览器量到 8 px，少了 16 px。选回 `sp-5` 恢复到 24 px。<br>
The two top-level panels need at least 24 CSS px of vertical space. Switch from `sp-5` to `sp-2` and the browser measures 8 px, 16 px short. Selecting `sp-5` restores the gap to 24 px.

## 概览 · Overview

Tight Surface 让你和编程助手沿用项目的技术栈，用同一套规则构建和审阅界面。琥珀色标出当前项，冰蓝色标出链接。默认使用暗夜（Night）主题。在根元素上设置 `data-theme="day"` 切换到白昼（Day），布局保持不变。<br>
Tight Surface gives you and your coding agent shared rules for building and reviewing UI in your existing stack. Amber marks the current item and ice blue marks links. Night is the default theme. Set `data-theme="day"` on the root element to switch to Day without changing the layout.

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

在项目根目录安装 npm 稳定版 3.0.0，需 Node.js 22.12 或更高版本。<br>
Run this in your project root with Node.js 22.12 or later to install the stable npm release, 3.0.0.

```sh
npx --yes @meetrust/tight-surface
```

在项目中新开 Codex 任务，确认可用技能中有 `tight-surface-ui`，重读 `.agents/skills/tight-surface-ui/` 下的 `SKILL.md` 和 `contracts.json`，核对版本为 3.0.0。确认 `weekly.html` 未被占用，再发送下列指令。<br>
Start a new Codex task in the project. Look for `tight-surface-ui` and check that `SKILL.md` and `contracts.json` in `.agents/skills/tight-surface-ui/` report 3.0.0. Make sure `weekly.html` does not already exist. Use either prompt.

> `$tight-surface-ui` 用原生 HTML、CSS 和本版 Token 新建 `weekly.html`。在 `main` 里竖排“本周进展”和“下周安排”两个独立面板。用 `sp-5` 设置间距，检查两种主题，报告实距并复验修复。<br>
> `$tight-surface-ui` Create `weekly.html` with native HTML, CSS and the supplied tokens. Stack two independent panels in `main` for this week’s progress and next week’s plans. Use `sp-5` for the gap. Check both themes, report the measured gaps and verify any fixes.

固定安装 3.0.0 或从未改动的公开 RC 升级时，用下方命令。安装器拒绝替换外来或已修改的技能目录。保留原目录，在干净项目试用。升级后重读版本，核对页面与笔记。<br>
To pin 3.0.0 or upgrade an unmodified public RC, use the command below. The installer refuses to replace an unmanaged or modified skill folder. Keep it intact and try a clean project. After upgrading, recheck the version, pages and notes.

```sh
npx --yes @meetrust/tight-surface@3.0.0
```

包内提供原生摘要页指南、StatTile、Token 和 Surface 检查。Content、Control、Interaction（含 Motion）和 README 检查在[完整仓库](tools/contracts.mjs)运行。根包 `tight-surface@2.8.0` 仍为私有。<br>
The package includes the native summary page guide, StatTile, tokens and Surface checks. Run Content, Control, Interaction (including Motion) and README checks in the [full repository](tools/contracts.mjs). The root package `tight-surface@2.8.0` remains private.

### 检查与修复 · Check and fix

官网入口以仓库 About 的 Website 为准，也可[本地预览](site/README.md)。选择「试试空间标尺」。要在完整仓库中复现，请从快速上手（`/tight-surface/start/#generate`）将[周报反例](site/src/pages/start.astro)另存为仓库根目录下的 `weekly.html`，避免覆盖原文件。<br>
Use the Website link in About when available, or [preview locally](site/README.md). Try the spacing ruler. For the full repository check, save the [weekly report counterexample](site/src/pages/start.astro) from Get Started (`/tight-surface/start/#generate`) as `weekly.html` in the repository root. Keep any existing file intact.

在仓库根目录使用 Node.js 24.4.1、[锁定的 Python 依赖](tools/surface/requirements.txt)和匹配的 Chromium。先确认 `check-before` 和 `check-after` 目录都不存在。

Run from the root with Node.js 24.4.1, the [pinned Python dependencies](tools/surface/requirements.txt) and matching Chromium. Make sure `check-before` and `check-after` do not yet exist.

```sh
node tools/contracts.mjs run Surface \
  weekly check-before weekly.html \
  --strict-surface --surface-root main \
  --surface-required section --theme night,day
```

首条命令预期退出 1。在 `check-before/stdout` 中查找 `surface-gap`。组内控件可用 8 px。这里是两个一级独立面板，只把 `main` 的 `gap: var(--sp-2)` 改成 `gap: var(--sp-5)`，然后复验。<br>
Expect exit 1. Find `surface-gap` in `check-before/stdout`. An 8 px gap works for grouped controls. These panels are independent, so change only the gap on `main` from `var(--sp-2)` to `var(--sp-5)` and recheck.

```sh
node tools/contracts.mjs run Surface \
  weekly check-after weekly.html \
  --strict-surface --surface-root main \
  --surface-required section --theme night,day
node tools/contracts.mjs verify \
  check-before/run.json \
  check-after/run.json
```

| 操作<br><sub>Step</sub> | 预期<br><sub>Exit code</sub> | 记录<br><sub>Record</sub> | 实测<br><sub>Observed</sub> |
|---|---|---|---|
| 检查<br><sub>Check</sub> | 1 | `check-before` | 8 px · FAIL |
| 复验<br><sub>Recheck</sub> | 0 | `check-after` | 24 px · PASS |
| 核对<br><sub>Verify</sub> | 0 | 两份清单<br><sub>Both runs</sub> | 相符<br><sub>Match</sub> |

每次检查的输出目录都包含 `run.json`。`verify` 只核对记录，首份清单仍为 FAIL。精确复制时，打开 README.md 的 Raw 视图，从代码首行行首选到结束围栏行首，保留末尾换行。<br>
Each check writes `run.json` in its output directory. `verify` checks the records. The first result remains FAIL. For an exact copy, open README.md in Raw view and select from the start of the first code line to the start of the closing fence to include the final newline.

在 Codex 中已显式选用仓内 Skill 审阅页面、按钮和首页。用 `node tools/contracts.mjs list` 查[契约入口](skill/contracts.json)，按[指南](skill/SKILL.md#选检查与反例)运行所选检查。Control 仅部分覆盖。支持范围见[实测组合](docs/control-contract/cross-platform.md#已测环境与支持范围)，未承诺支持 WebKit 26.0 rev2248。<br>
Explicit selection in Codex has been tested for page, button and README reviews. Use `node tools/contracts.mjs list` to find [contract entry points](skill/contracts.json), then follow the [guide](skill/SKILL.md#选检查与反例) to run a check. Control coverage is partial. Support for WebKit 26.0 rev2248 is unconfirmed. See the [tested combinations](docs/control-contract/cross-platform.md#已测环境与支持范围).

npm 原包由[公开提交 85efb695186c](https://github.com/meetrust/tight-surface/commit/85efb695186c51ea080c4dff74725b4a80390375) 构建。后续源码变更见[更新记录](CHANGELOG.md)，正式版本见 [GitHub Releases](https://github.com/meetrust/tight-surface/releases)。<br>
The npm package was built from [commit 85efb695186c](https://github.com/meetrust/tight-surface/commit/85efb695186c51ea080c4dff74725b4a80390375). See the [changelog](CHANGELOG.md) for later changes and [GitHub Releases](https://github.com/meetrust/tight-surface/releases) for tagged releases.

## 项目结构 · Structure

```md
- design-system/ 规范 · Specs
- skill/ 指南 · Guide
- site/ 官网 · Site
- tools/ 检查 · Checks
- docs/ 契约 · Contracts
```

## 数据说明 · Data notes

2027-01-01 按[主题定义](design-system/tokens.json)和[组件目录](design-system/components/)核对，共 2 个主题、28 份组件说明和 29 个预览片段。按子目录分别计数 `README.md` 和 `preview.html`。`Cover` 只有预览。

Checked on 2027-01-01 against the [theme definitions](design-system/tokens.json) and [component directory](design-system/components/). There are 2 themes, 28 component guides and 29 previews. Each subdirectory contributes its `README.md` and `preview.html` separately. `Cover` has only a preview.

## 同系列 · Companion projects

- [大模型可视化学习指南](https://github.com/meetrust/llm-visual-guide)<br><sub>A visual guide to large language models</sub>
- [斯坦福 AI 课程地图](https://github.com/meetrust/stanford-ai-courses)<br><sub>Map of Stanford AI courses</sub>
- [大模型 Attention 架构与技术路线对照](https://github.com/meetrust/attention-architectures)<br><sub>Comparing attention architectures and approaches in large language models</sub>

## 许可证 · License

- [MIT](LICENSE) 适用于项目代码、样式、设计变量、配置、脚本和文档中的代码示例<br><sub>Project code, styles, tokens, configuration, scripts and code examples in the docs</sub>
- [CC BY 4.0](LICENSE-DOCS.md) 适用于许可范围内的原创说明文字<br><sub>Original prose covered by the documentation license</sub>
- 第三方材料遵循各自的许可，图标集见 [Lucide 与 Feather 声明](design-system/icons/LICENSE-lucide.txt)<br><sub>Third-party materials retain their own licenses. See the Lucide and Feather notices for the icon sprite.</sub>
