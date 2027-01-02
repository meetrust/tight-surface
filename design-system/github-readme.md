# GitHub README 契约

根 [README](../README.md) 供访客选择任务、了解项目并开始使用。优先让文字可选择、复制、搜索与翻译。明暗主题、内容宽度和 HTML 过滤由 GitHub 控制。正文不复刻应用的 Night / Day 样式。

## 适用范围

本契约针对仓库首页。避免在 `.github/` 或 `docs/` 再放一份首页。组件说明、普通手册和代码示例按各自用途核对引用与内容，沿用[图表规范](charts.md)。维护流程和检查细节放入手册。

## 顺序与双语

从上到下按下表组织。没有相应内容的节可省略，保持相对顺序。正文一般在 150 行以内，桌面首屏应能读到项目亮点。

| 位置 | 写法 |
|---|---|
| 标题区 | 用 `<div align="center">` 包裹。先写与项目一致的英文大写短语（`<sub><b>…</b></sub>`），再放唯一 H1。中文名在前，下一行是加粗的英文名。像 Tight Surface 这样的共用品牌保留原名，补一行加粗的中英定位。 |
| 标语与入口 | 中文标语后接 `<br>` 与英文斜体。长标语均衡断行。徽章之后用间隔号分隔最多五个常用章节链接，每个都写短中文和英文。完整目录交给 GitHub 的 Outline。 |
| 亮点区 | 一张原生表格呈现项目结构或关键任务。表下用 `<sub>` 写一两句读表说明，中英各一行。 |
| 概览 · Overview | 中文一到两段，英文对应。接三到五项统计，数字加粗作表头，下一行标出口径。 |
| 页面内容 · Contents | 用章节或功能对照表说明能做什么、在哪里做。 |
| 本地运行 · Run locally | 写清前提、工作目录和可以复制执行的命令。预览、交互示例、已发布的安装方式分开说明。 |
| 项目结构 · Structure | 用代码块列目录，每行包含路径、中文说明和英文说明。 |
| 数据说明 · Data notes | 给出来源、核对日期（`YYYY-MM-DD`）、总数、明细与估算口径。 |
| 同系列 · Companion projects、许可证 · License | 只列有依据的项目关系和实际许可范围。 |

二级标题用 `## 中文 · English`，英文句首大写。段落先中文后英文。表头用“中文 English”，单元格与列表项用 `中文<br><sub>English</sub>`。仓库名、代号、命令和路径保留原文。按[中文排版](README.md#8-中文排版优先新增)留中英文和数字边界，使用全角标点、中文引号和 en dash 范围符。汉字之间不插入普通、不换行或全角空格。

逐项对齐名称、层级、范围、数量、日期和所在章节。可以意译。“八个实验”和“eight experiments”表达相同数量，但只有英文声称有八个实验就须核源补齐。例如中文列出 bigram、MLP、WaveNet 与 Transformer，英文省去中间两项又多出八节视频，就须回到原始清单核对。

## 原生写法

- 优先使用 GitHub Flavored Markdown 标题、段落、列表、表格、代码、链接、引用、任务列表和脚注。影响操作的信息可用 GitHub 提示块，全文最多两个且不相邻。
- HTML 只补足必要结构。除标题区外，可用 `table`、`thead`、`tbody`、`tr`、`th`、`td`（单元格可用 `align`、`rowspan`、`colspan`）、`details` 配 `summary`、`sub`、`br`、`b`、`code`、`kbd`、`a href`、既有 `a name` 锚点及带 `src`、`alt` 的获准 `img`。块前后空行，原始 HTML 块内用 HTML 表达链接和代码。
- 禁用样式、脚本、`class`、`id`、表单、内嵌框架、内联 SVG、`span`、`font` 和其他未列标签。不要用 `&nbsp;`、连串换行或空标题撑开间距。避免 emoji 和字符图标，流程可用箭头。
- 除下述本仓根首页例外，不放截图、横幅、插画、视频、GIF 或 `picture`。行内和引用式图片都适用。`![内容配图][cover]` 配引用定义仍是图片，改成文字或表格。Mermaid、数学公式改为文字、列表或表格。
- 文字表至多四列，纯数字表至多五列。过宽时转为每行一项，或用 `rowspan` 分组。保留完整名称与可读的末列。优先用普通文字作链接，避免在浅色隔行背景上叠加链接内代码底色。
- 围栏标明实际语言。Shell 命令可用 `sh` 和合法续行，目录列表可用 `md`。`text` 可能变为 HTML 的 `lang="text"`，不能据此认定自然语言有效。普通叙述用段落或列表。检查复制后的命令和换行，并给出不依赖横滚的等价路径。

## 徽章与链接

1. 功能徽章限在线访问、部署状态、实际版本与许可，标题区同一行至多三个。部署可用 GitHub Actions 的 `badge.svg`。Shields 统一 `style=flat-square&labelColor=111723`，在线访问右侧用 `ffb347`。表内层级或轨道颜色标签用 `https://img.shields.io/badge/<代号>-%20-<色值>?style=flat-square&labelColor=111723`，放在首列，采用页面对应的 `l1`–`l7`。
2. 每个徽章写明替代文字和旁注，单靠颜色不能传递信息。核徽章用途、目标与实际数据。发布版本对照对应的公开发行记录，源码版本对照仓库清单。研发目标不能代替发布记录。
3. 内部链接从本文件所在目录解析，保留有意义的链接文字。例如 `[按钮](components/Button/README.md#用法)`。丢失的 `./missing.md` 要找回正确路径或删除无效引用。页内和跨文档片段均检查标题或旧命名锚点。标题转小写，保留文字、数字、下划线、连字符和空格，每个空格换一个连字符。`概览 · Overview` 对应 `#概览--overview`。检查百分号编码、大小写及同名标题序号，复杂标题以实际跳转为准。
4. 外链用完整 HTTPS 地址和说明去向的链接文字。分开记格式、能否访问、最终页面是否符合承诺及核对时间。保留失败和未测项。禁止将私有内容交给外部渲染服务。

### 仅限 Tight Surface 根 README

标题区在 `DESIGN SYSTEM` 和文字 H1「Tight Surface」上方直接引用静态日隙 `site/public/favicon.svg`，保留原比例与净空。定位和标语之后，按顺序同行放置三枚直角徽章。版本保留琥珀色，许可使用中性色。每枚都要有替代文字，正文分别说明版本和许可范围。

| 徽章 | 图片 | 目标 |
|---|---|---|
| npm v3.0.0 | [Shields 稳定版徽章](https://img.shields.io/badge/npm-v3.0.0-ffb347?style=flat-square&labelColor=111723) | [@meetrust/tight-surface](https://www.npmjs.com/package/@meetrust/tight-surface) |
| code · MIT | `docs/readme-contract/assets/code-mit.svg` | [代码许可](../LICENSE) |
| docs · CC BY 4.0 | `docs/readme-contract/assets/docs-cc-by-4.0.svg` | [原创说明文字许可](../LICENSE-DOCS.md) |

首枚替代文字为 `npm v3.0.0`。更新前核对 npm 注册表的 `latest` 和固定安装命令，同步更新徽章、替代文字和检查器。仅在本地运行章节说明[私有根包](../package.json) `tight-surface@2.8.0`。

任务表及双语读表说明之后、概览之前仅放一次 `docs/readme-contract/assets/surface-gap.gif`。实录同版首页「量一量周报的留白」，选 `sp-5 → sp-2 → sp-5`，实距为 24 → 8 → 24 CSS px。首帧完整，播放一次停在修复后的 24 px。日隙与动图不计作徽章。其他项目沿用通用规则。

## 数据与仓库信息

用同一快照核对首屏、正文、表格和明细。分别计数并核合计，标明单位、去重规则和变动范围。两种语言同写 12 也可能与 11 条源记录冲突。不能用历史快照代替现场。

在公开 About 核 Description 的中英定位、Website 的实际在线地址和 Topics 的领域、技术与类型。主题词用小写英文和连字符。分别记录公开可见内容和待核项。没有可见 Website 时不推断设置，不编造部署地址。

## 验收

在仓库根使用[锁定的 Python 环境](../tools/surface/requirements.txt)。原始规则与示例见[检查器](../tools/readme_check.py)和[最小回归](../tools/readme_check_test.py)。

```sh
python3 -IB tools/readme_check.py README.md
python3 -IB tools/readme_check_test.py
python3 -IB tools/skill_check.py
```

- 静态检查按行或对象报告，错误退出 1，单独的行数警告仍退出 0。修正后对相同输入复验。解析器按 CommonMark 加表格识别链接、图片和代码，复杂 GitHub 扩展另看原生结果。零错误只覆盖可机械判断的条件。结构顺序、译意、可操作范围、来源、外链和 About 必须逐项复核。
- 用[原预览程序](../tools/readme_preview.py)、匹配的 Chromium 和本地 `github-markdown-css@5.9.0`。`CSS` 指向该包的 `github-markdown.css`，`SVG` 指向已核对网址及字节的真实徽章，`OUT` 指向空输出目录。

```sh
python3 -IB tools/readme_preview.py --css "$CSS" --badge-svg "$SVG" --out "$OUT"
```

- 本地 Light / Dark × 880 / 390 CSS px 各查截图和几何。标语与导航无孤字，表格不挤断中文，徽章清晰，长段落能换行。实测章节跳转与键盘焦点。分记页面和表格的可视宽、内容宽、滚动起止与末列。对超宽代码单独试键盘聚焦、实际滚动、末端可读性与复制路径。
- 本仓离线预览用 `--badge-svg` 仅回放上表 Shields 地址的原始 npm 徽章，核对 SVG 的 `aria-label` 为 `npm: v3.0.0`。四格逐项核实载字节、解码、位置、替代文字和徽章链接。对照实录的面板边缘与提示，按正常速度查看首帧、不足状态、终帧和停止。图片未载或静止时，双语图注仍能解释修复。命令行结果另看同版周报前后的 `run.json` 和原始输出。
- GitHub 原生另核公开对象、时间、README 字节、资源、主题、真实 DOM 与截图。按实际前景和合成背景复算，普通文字至少 4.5:1，4.33:1 不通过。标明内容能修正的部分及宿主限制。未见同内容原生证据时该项受阻。其他版本、脚本退出 0 和本地预览均不能补证。

[入口与版本决策](../docs/readme-contract/ADR-001.md)
