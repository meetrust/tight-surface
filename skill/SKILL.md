---
name: tight-surface-ui
description: 按 Tight Surface 规范开发或审阅页面、数据可视化和界面组件，或编写、检查 GitHub 根 README。纯后端、普通手册和其他品牌的界面无需使用。
---

# Tight Surface UI

先确认要改的页面、组件或仓库首页，保留原技术栈、数据源和用户操作。用简体中文解释取舍，用户另有要求时从其要求。以下链接相对本文件，命令从仓库根执行。按任务选读，最后核对[规则索引](contracts.json)。

<!-- local:start -->
## 页面与组件

读[设计原则](../design-system/README.md#设计原则)、[Token](../design-system/tokens.json) 和[样式变量](../design-system/tokens.css)。Night 默认，切换 [Day](../design-system/day-theme.md) 保持布局。琥珀色标当前项，冰蓝色标链接。按[字体规范](../design-system/README.md#字体)处理中文、等宽数字和单位。汉字间不加空格，汉字与英文或数字之间留空格。

按下节分组。数据先核[来源、合计与日期](../design-system/data-viz.md)。展示摘要数字时参考 [StatTile](../design-system/components/StatTile/README.md) 的[原生片段](../design-system/components/StatTile/preview.html)。

## 用间距表达关系

按[间距与布局](../design-system/README.md#间距与布局)选尺度，按[相邻表面契约](../tools/surface/README.md#规则)量实距。SDS 的语义示例用于选择既有尺度，不新增变量。

- **组内**。标签贴近自己的值（`sp-1`），按钮之间和图形与状态文字之间用 `sp-2`。例如用 `sp-4` 拉开下一组。图标墨迹与字形按视觉中心对齐，内部小于 12 px 的既有 2、3、6、10 px 微调不用于卡片间隔。
- **组间**。父级 Grid 或 Flex 管排列与 `gap`，组件管内边距。页面一级独立表面纵向用 `gap: var(--sp-5)`。给每块独立面板加唯一标识和 `data-ts-surface="panel"`，便于分别量取。重复组、嵌套表面两轴至少 `sp-2`。不要再叠加子项外边距，或为了紧凑把两块独立面板压成按钮间距。章节可用 `sp-8`。
- **适配**。专业表格可紧凑，阅读区留出层级。窄屏让同一组的标签、值、操作与反馈一起重排。实测宽窄、长中英文、缩放、键盘与触控，分别记录实距、遮挡和操作结果。`data-ts-gap` 只管直接布局子项，还要量包装层内的真实表面。可聚焦表面和控件列表行净距严格大于 5 CSS px，另按 Tab 核查实际焦点环。

## 长文与窄屏

首屏样式中让根元素和正文普通换行。移除整页继承的 `text-wrap: pretty`，只在实测过的短段落内使用。长文页在 360 px 复核明暗首屏和后续操作。

```css
html, body { text-wrap: wrap; }
```

例如周报里，明细列用 `minmax(0, 1fr)`，允许明细容器收缩，在备注内折行连续编号。起止日期分别放进带 `datetime` 的 `<time>`，中间保留分隔符和空格，让日期之间可以换行。

```css
.details { min-inline-size: 0; }
.note { overflow-wrap: anywhere; }
.range time { white-space: nowrap; }
```

在 320 px 分别填入短备注和带长英文编号的完整中文说明。核对 `document.documentElement.scrollWidth === innerWidth`，逐行查看完整编号和两个日期。保留所有信息，不能靠裁切或隐藏页面溢出通过。

## Surface 检查

按 [QA](../design-system/qa.md) 运行 `python3 -B tools/page_check.py "$PAGE" --strict-surface --surface-root main --theme night,day`。`PAGE` 是已就绪的本机页面 URL 或 HTML 路径。使用[锁定 Python 依赖](../tools/surface/requirements.txt)和匹配的 Chromium。逐视口看 `surface-gap`、`surface-focus` 与未分类项。严格检查成功退出 0，阻断退出 1。去掉 `--strict-surface` 再核其他 FAIL，人工查看 WARN。

检查页面一级独立表面时，对照[夹具](../tools/surface/fixtures.json)中的 `p2-independent-at-floor`，为必测表面分别传入 `--surface-required`，用 `--json` 核实两端、声明值和实距。
<!-- local:end -->

## 图表、控件与交互

1. 按任务查[组件说明与片段](../design-system/components/)。图表优先用 [HTML、CSS 和 SVG](../design-system/charts.md)，宽度不足时重排，保留文字或表格路径。平面数据不用三维效果。
2. 控件读对应组件说明，如[按钮](../design-system/components/Button/README.md#用法)。一组保留一个主操作，动词写清后果。用真正的按钮执行操作，链接负责导航。React 项目若已采用 [Kumo](../design-system/kumo.md#接入)，沿用封装和 Tailwind 分层，切换主题时同步 `data-mode`。通用[图标](../design-system/components/Icon/README.md)用 Lucide 1.71.0，保留许可和既定内部例外。暂停、继续同时给图标和下一步动作文字。
3. 有状态变化再读[交互](../design-system/interaction.md)和[动效](../design-system/motion.md#生命周期)。对照[六体系的 25 项 IR](../tools/control-contract/reference/interaction-lab/guide/index.html)。例如 [IR-03](../tools/control-contract/reference/interaction-lab/guide/index.html#IR-03) 核对键盘焦点，[IR-21](../tools/control-contract/reference/interaction-lab/guide/index.html#IR-21) 核对加载与真实状态。取消请求不代表已经取消，减弱动效仍要能识别结果。组内排列见[异步报告](../tools/control-contract/reference/interaction-lab/async/index.html)及其[样式](../tools/control-contract/reference/interaction-lab/async/report.css)。

## 选检查与反例

仓内 Agent 需要机器结果时，在仓库根执行 `node tools/contracts.mjs list`，从[索引](contracts.json)选择一类。设 `TASK` 为任务名，`DIR` 为父目录已存在的新目录。例如检查首页并复算原件。

```sh
node tools/contracts.mjs run README "$TASK" "$DIR" README.md
node tools/contracts.mjs verify "$DIR/run.json"
```

`run 契约 任务 新目录` 后接下列原生参数。Surface 先传页面，自动加 `--json`。Interaction 省略第二个参数时日志放在新目录的 `logs/`。该入口只在源码仓可用。

stdout 与 `run.json` 是同一份清单。核对 `repository` 的提交、树和工作区状态，用 `spec.sources` 查工具和规则版本，用 `inputs` 找本次输入。查 `native` 的命令、耗时和原退出码，按 `result` 的位置回读原件，对照 `spec.guide` 修复后换新目录复验。只有 `execution=COMPLETED` 且 `qualityGate=PASS` 才放行。`run` 通过退出 0，拒绝退出 1，执行错误或缺证退出 2，诊断保留原非零码，原本为 0 的非门禁调用退出 3。

`verify` 可传多份清单，核对 `files` 中相对路径的字节数、SHA-256 和原生判定映射。退出 0 仅表示证据相符。交验索引另存清单摘要、实际候选、外部页面及构建输入。仅在相关源码、配置、输入、环境和实载行为等价时引用已有清单，变更项单独复验。独立复核与所有者裁决另记。

- **Content**。按[声明格式](../docs/content-contract/specification.md#声明和调用)准备真实状态和来源。在 `tools/content` 按锁装好 Node 依赖后，用 `node tools/content/cli.mjs --list-rules` 查[规则](../tools/content/rules.json)，再用 `node tools/content/cli.mjs --profile "$PROFILE" --out "$OUT"`。`CC-GEO-03` 页面等宽仍须用 `CC-REACH-01` 核表内末列，数据按 `CC-DATA-01` 对来源。正式门禁通过为 0，阻断或筛选诊断为 1，执行错误为 2。列规则成功只说明可读取规则。
- **Control**。从[规则](../tools/control-contract/rules.json)选 `CTL-GEO-01`、`CTL-HIT-02` 和 `CTL-FOC-01`，量实际操作元素与命中，不能只量外壳。[参考适配器](../tools/control-contract/reference/README.md)构建后，在已装好 `tools/control-contract` 锁定依赖的仓库运行 `node tools/control-contract/cli.mjs --output "$OUT"`。默认只验[参考计划](../docs/control-contract/specification.md)，不自动覆盖业务页面。0 通过、1 阻断、2 错误、3 诊断。能力仍为 PARTIAL。
- **Interaction / Motion**。按[运行说明](../tools/control-contract/reference/interaction-lab/README.md#异步操作与四种-loader)构建、回环启动并执行[异步报告回归](../tools/control-contract/reference/interaction-lab/async/regression.mjs)。核对每份日志的状态，退出非零时查失败与未达。Native DOM 与 React 分开核键盘提交、触摸、焦点、取消、重试、过期响应与减弱动效。检查[四种 Loader](../design-system/async-action.md#选择反馈) 的六态与终态停转，不能按动画结束宣告成功。[AE-05 十项模式](../design-system/agent-ui-patterns.md)另计，示例回放不证明真实服务能力。
- **README**。直接读下节，无需运行页面检查。

Node 示例使用 22.12 及以上版本。Content 与 Control 使用匹配的 Chromium、WebKit，异步报告回归还需 Firefox。`PROFILE` 指向已有声明，`OUT` 为各次单独的输出文件。没有适用 CLI 时，记录操作前后状态、按键或触摸、可见结果与未验证范围。

## GitHub 首页

读 [README 契约](../design-system/github-readme.md)和[根示例](../README.md)。运行 `python3 -IB tools/readme_check.py README.md` 定位错误。例如引用式内容图改用原生表格，失效的目标按文档目录修正。错误退出 1，单独警告仍为 0。对相同输入复验。另核两种语言的条目、统计来源、日期、About、四格预览和 GitHub 实际渲染。

## 完成条件

执行 `python3 -IB tools/skill_check.py` 核入口与版本。记录真实输入、适用规则、反例、修复、复验和未达项。静态片段只说明外观。可操作片段要在原入口实测激活、焦点和结果，按状态与设备条件记录。仓内调用不证明自动发现或可安装。
