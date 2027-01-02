# 更新记录 · Changelog

版本号遵循语义化版本。v2.3.0 是迁入 GitHub 时的第一个标签；更早的版本按 Design System artifact 的修改记录补记，没有对应的 Git 标签。

## v3.0.1

- 修复 [StatTile 预览](design-system/components/StatTile/preview.html)中四列卡片在窄容器内越界的问题。卡片和数据条按容器宽度重排，数据条只在同一行的相邻项之间显示分隔线。未新增运行时依赖。
- 在源码仓根目录运行 `sh tools/check-and-pack.sh --with-stable`。首行 `Stable output` 后是本次输出目录。检查通过后只生成 `meetrust-tight-surface-3.0.1.tgz`。根包 `tight-surface@2.8.0` 仍为私有。

## v3.0.0

- 2026-12-31（UTC），`@meetrust/tight-surface@3.0.0` 已发布至 npm，当时 `latest` 指向 3.0.0。原包由[公开提交 85efb695186c](https://github.com/meetrust/tight-surface/commit/85efb695186c51ea080c4dff74725b4a80390375) 构建，包含长文换行与周报窄屏修订。当时 `rc` 指向 3.0.0-rc.1，该预发布版本随后已撤回。
- 当时在项目根运行 `npx --yes @meetrust/tight-surface` 默认安装 3.0.0。固定安装或从未改动的公开 RC 升级用 `npx --yes @meetrust/tight-surface@3.0.0`。根包仍是私有的 `tight-surface@2.8.0`。
- 补齐等半径圆角目标的命中测量，校正 Kumo Tabs 的常规和触控尺寸。目录、复制、开合与横向滚动片段可以实际操作。
- 后续官网与双语 README 更新了安装、周报和检查路径。站点适配 `/tight-surface/`，修正复制按钮名称、移动开场误中断与图册定位，技术页先展示示例和结果。源码发布以 [GitHub Releases](https://github.com/meetrust/tight-surface/releases) 为准，官网入口见仓库 About 中实际列出的 Website。

## [2.8.0] · 契约定稿与发布门禁

相邻表面检查重写为一份共享实现。起因是对 v2.7.0 的独立复核：在 v2.7.0 的 `page_check.py` 与 LoopLab `9276888` 的检测器上，用真实旧代码复现了一组缺陷：

- 按类名推断“同一列表”，会把不同的组降级、把带 `selected` 类的同组拆开；
- 只比较“正上方最近的一块”，会漏掉同顶的重叠和被遮挡的重叠；
- `min-height` 等于固定高度 Token、或位于控件组内部的内容卡被整组排除；
- `overflow: hidden; height: 0` 里看不见的盒子报出 −40px 的假重叠；
- 两份手工同步的实现对同一个 `oklch` 边框给出了不同结论。

本版本按 P2 的 D-01–D-14 与 R-01–R-06 定稿。正式发布以 `v2.8.0` Git 标签为准。

### P2

- 声明目标容差与语义下限取交集。声明 `sp-5` 的 23px、声明 `sp-2` 的 7px 现在失败。可聚焦表面和控件行的实测距离仍须严格大于 5px。
- Attached 需要真实同轴邻接、至少 50% 的正交投影及可见迎面边框。透明迎面边框、角部相交和跨过实际布局成员的接缝照常报告。
- 控件扫描记录每个有效配对和执行规则。纯控件两行 6px 的结果为 `pass`，真实键盘焦点仍单独验收。一个原生列表项含多个根表面时进入 `review`。
- `page_check.py --strict-surface` 按主题、视口和作用域执行状态门禁。逐实例节点定位使用实际 DOM 路径。旧 CLI 的默认退出码与 `--json` 列表兼容。
- 引擎 1.1.0、规则集 3、夹具集 3、raw schema 2。187 个共享夹具、80 条数学阈值、10 条颜色检查。Normalized Golden 保留原格式。迁移与取证方式见[候选表面契约](tools/surface/CANDIDATE.md)和 [P2 工程记录](docs/surface-gap-hardening-p2.md)。

### 新增
- `tools/surface/engine.js`：相邻表面规则的唯一实现。page_check 和组件预览检查执行这份字节，消费方可按提交固定并验证同一份实现。契约写在 `tools/surface/README.md`，主要内容：
  - 分类：先看声明，再看推断。声明用 `data-ts-surface` 类型、`data-ts-role` 角色、`data-ts-repeat-group` 重复组、`data-ts-gap` 容器间距、`data-ts-scope` 与对话框作用域。推断不了的候选列为未分类，不静默消失。
  - 二维重叠：任意两块独立表面不得在两个轴上相交（`surface-overlap`）。
  - 纵向与横向间距：`surface-gap`、`surface-inline-gap`。
  - 控件列表的焦点安全：`surface-focus`。
  - 声明契约：`surface-contract`。
  - 可见性与裁剪按可见盒计算，颜色透明度读浏览器实际绘制的像素。
  - 缺扫描根、缺间距 Token 时状态为 `blocked`。
  - 每次扫描输出候选、排除理由、配对、问题与状态。
- `tools/surface/fixtures.json`：PR #3 原候选有 117 个夹具页面，每个都有手写期望和对应的审查编号。另有阈值边界 58 行、颜色 10 行。来源：
  - 独立复核的 20 个场景保留原始 HTML，并加入 12 个声明对照和 1 个原始 Token 缺失对照；
  - v2.7.0 的 20 个夹具页面（LoopLab 旧检测器的 17 条用例与它们一一对应）；
  - 64 个新的边界页面。
- `tools/surface/golden.json`：每个夹具的完整标准化输出，Python 与 TypeScript 两个适配器都必须逐字一致。
- `tools/surface/manifest.json`：记录引擎、规则集、夹具、raw schema 版本与五个契约文件的 SHA-256。
- `tools/surface_engine.py`：Python 适配器。
- `tools/surface_contract_test.py`：检查手写期望、golden、可见性兼容路径、阈值表、颜色表与 manifest。已加入 `npm run check`。
- page_check 新增 `--surface-root`（默认 `main`）和 `--coverage FILE`（写出每次扫描的完整结果）。

### 变更（可能让原先通过的页面失败）
- 同一组重复内容表面的下限从 6px 改为 `sp-2`。6px 只在控件列表（`data-ts-role="control-list"`，导航、排序控件）里合法，判定是“间距大于焦点环外伸的 5px”。
- 重复组不再按类名推断：`ul` / `ol` 的直接列表项自动算一组；其他容器要加 `data-ts-repeat-group`，成员用 `data-ts-surface` 标明类型。未声明的同类卡片按不同表面处理，要求 `sp-5`。
- 三种容差分开：
  - 相接：±1px；
  - 声明的目标值：±1px；
  - 下限：只留 0.1px，7px 过不了 8px 的下限；
  - 焦点安全：严格大于 5px。
- 固定高度 Token 不再是排除依据；控件组只排除自身，后代照常分类。
- 只有底色、或只有上下边框的盒子列为未分类（WARN）；可聚焦元素只有底色时，视为控件的高亮状态（`interactive-fill`），排除并记录。
- 扫描根必须显式给出，不再退回 `body`。
- `data-surface-attached` 只豁免直接成员之间、不超过边框宽度的接缝。
- page_check 的 surface-gap 输出改为引擎的规则编号（`surface-overlap`、`surface-gap`、`surface-inline-gap`、`surface-focus`、`surface-contract`、`surface-classification`）。

### 修正
- 五个组件预览改为声明自己是什么，几何不变：
  - Icon 图标格、ElementTile 课程元素格、ThinkingTrace 的两个示例：声明为重复组；
  - StatTile 的数据条、Cover：声明为表面。
- 引擎去掉两个未使用的 `catch` 绑定。
- 候选独立审查后增加 31 个回归夹具。修复主区外对话框及嵌套扫描、Required 逐实例核验、声明间距和重复组所有权，以及贴合接缝、控件列表和裁剪。共享规则集与夹具集升为 2。

### 文档
- README 收尾：移除标题区的空格占位，整理窄屏设计原则的排版。
- 设计说明“间距与布局”、验收清单“相邻表面”、技能：改写为上述规则，并加一条“重复项要声明”。
- `docs/maintaining.md`：加“表面检测核心”一节，说明改规则的顺序（先夹具、再引擎、审 golden、更新 manifest）与下游同步方式。

### 验收
- 接续分支的 148 个夹具、跨浏览器验证、真实 Red / Green 日志和待批准事项见 [P1 加固记录](docs/surface-gap-hardening-p1.md)。

## [2.7.0] · 2026-11-30

新增一项页面检查。起因是 LoopLab 的三处缺陷（参考资料、结业答辩、学习记录）：最后一块卡片或图与下一块提醒或卡片的边框直接相接，实测间距为 0。三处的成因相同：前一块在一个靠 `gap` 排列的容器里，后一块是容器外的兄弟节点；`gap` 只作用于直接子项，组件本身又不带外边距，于是这条边界没有任何规则提供间距。v2.6.4 的 page_check 在这三个页面上是 0 FAIL、0 WARN，已有检查都量不到同一章节里上下两块之间的净间距。

### 新增
- 设计说明“间距与布局”：上下相邻的独立表面由同一个布局容器的 `gap` 提供间距。页面一级、类型不同或分属不同组的两块之间 `sp-5`；同一列表的重复项按组件内部取值，至少 6px（大于焦点环外伸的 5px）；表面内部类型不同的两块至少 `sp-2`。组件不带外边距，不用 margin、空元素或透明边框补间距；有意贴合的组合加 `data-surface-attached`。原则 2 加一句指向这条。
- page_check `surface-gap`（FAIL）：按计算样式识别独立表面，即上下边框都可见、至少 120 × 32px 的盒子，不依赖类名。检查跨过无边框的包装层，比较同一栏里纵向相邻的两块，报出相接（|间距| ≤ 1px）、重叠，以及小于上述下限的情况。不算表面的有：控件与控件组（`tablist`、`toolbar`、`radiogroup` 等）及其内部，`min-height` 等于固定高度 Token 的芯片、规格条和按钮，表格内部，隐藏或折叠着的内容（用 `checkVisibility()` 判断，Chromium 会为折叠的 `<details>` 里的内容报出布局盒），以及绝对或固定定位的浮层。有 `<main>` 时只查 `<main>`。
- `tools/page_check_test.py`：page_check 的夹具，现有 surface-gap 的 20 个页面，覆盖以下情形：
  - 正确的 `sp-5`、相接、负间距、跨包装层相接；
  - 不同类型只隔 `sp-3`，同一列表的重复项，重复项间距小于焦点环外伸；
  - 合法嵌套与表面内部相接，声明与不声明的贴合组；
  - 并排、隐藏、折叠与展开的 `<details>`，控件、芯片与浮层，标签栏与面板；
  - 窄屏重排、两套主题。
  已加入 `npm run check`。
- 组件预览检查加入 surface-gap。

### 修正（检查器自身）
- 第一版把 SlideTabs 的分段标签栏 `.seg` 当成内容表面，报它与面板相隔 12px 不足 `sp-5`。标签栏是一组控件，现在与按钮、输入框一样排除；夹具里加了这一例。

### 文档
- 验收清单“布局”加“相邻表面”一条：把折叠内容全部展开后再检查一次。页面检查从十三项变为十四项；README 与技能同步。

### 验收
- `npm run check`：151 个类名无冲突；29 个预览（含 surface-gap）0 问题；page_check 夹具 20 / 20；README 0 问题。
- LoopLab 修复后，22 个路由与 404 页 × 两套主题 × 1440 / 390 / 320px，共 46 次运行，全部 0 FAIL、0 WARN。把三个源文件换回修复前的实现后，`/`、`/assessment`、`/references` 在两套主题下各报 1 个 surface-gap FAIL，正好是那三处。

## [2.6.4] · 2026-11-30

TopNav 的同一类问题，以及 page_check 在手册版式上的两处误报。

### 修正
- TopNav 的焦点环被裁掉、压到相邻链接：链接行是横向滚动容器（`overflow-x: auto` 同时让纵向也裁切），高度正好等于 40px 的链接，焦点环（2px 线 + 3px 偏移）伸出的上下两边被裁掉；链接之间只有 2px，焦点环和悬停底色压到相邻链接。链接行改为 6px 间距 + 6px 内边距（60px 导航条里放得下），并加 `scroll-padding-inline: 6px`。
- 窄屏横向滚动的链接行里，键盘聚焦到半露在外的链接时浏览器不一定滚动，焦点环一侧仍被裁掉：预览加 `focusin` → `scrollIntoView({ block: "nearest", inline: "nearest" })` 的写法，组件说明写明。
- page_check 的 section-gap 误报：章节上方的间距原先量到页面上任意位置的内容，手册版式里主栏旁的吸顶 SideToc 也算进去，第一节常被报成 10–20px；卡片自己的 h2 标题也被当成章节标题。现在只量同一栏里的内容，卡片里唯一的 h2 不算章节标题；blank 检查不变。用三个夹具核对：间距均匀的手册页 2 条误报 → 0；有一节挤在一起的页面只剩那一条；有 400px 空白的页面照样报 blank。

### 文档
- TopNav 说明加“不要”：链接间距与链接行内边距不小于 5px；窄屏改成菜单按钮时，显示按钮的规则要写在隐藏它的规则之后，否则页面没有主导航（LoopLab 在 ≤1024px 的地图版式页面上就是这样）。
- 验收清单“尺寸一致”加 TopNav 一条；“章节间距”与设计说明写明新的量法；技能的尺寸与空白两条同步。

### 验收
- `npm run check`：151 个类名无冲突；29 个预览 0 问题；README 0 问题。
- TopNav 预览（Night / Day，1000 / 390px）：链接间距 6px，聚焦链接上下各留 6px，390px 下键盘聚焦后整个链接与焦点环可见。
- LoopLab：顶部导航与菜单抽屉同样修正；page_check 在 22 个路由与 404 页 × 两套主题 × 1440 / 390 / 320px 上 0 FAIL、0 WARN。

## [2.6.3] · 2026-11-30

在交付页面（LoopLab 课程页）上发现的 SideToc 问题。

### 修正
- SideToc 相邻项的高亮贴在一起：列表项间距只有 2px，当前项与它展开的第一个子项之间是 0，琥珀底和悬停底直接相接；键盘焦点环（2px 线 + 3px 偏移）向外伸出 5px，会盖住上下两项。间距改为 6px，`.sub` 前也留 6px。项高、圆角、颜色和焦点环规格不变。
- 当前子项的圆点被拽出行外：一级当前项的竖条与子项的数据色圆点共用 `::before`，子项成为当前项时套上竖条的绝对定位（`left: -10px`），圆点跑到高亮区左侧外面，文字随之左移。当前子项的 `::before` 改回静态定位，竖条只给一级项。
- 悬停当前项会换掉选中底色：悬停规则与当前项规则优先级相同、写在后面。补一条 `.toc a.active:hover`，两套主题下悬停当前项都保留琥珀 9% 底。
- 组件说明、预览（加一个当前子项）、验收清单“尺寸一致”和技能的尺寸一条同步写入间距要求。

### 验收
- `npm run check`：类名检查 151 个类名无冲突；29 个预览 0 问题；README 0 问题。
- SideToc 预览（Night / Day）：相邻项间距都是 6px，两个子项文字起点一致，悬停当前项底色不变。
- LoopLab 课程页（Night / Day，1440 / 390px 抽屉）：同样的测量，逐项 Tab 时焦点环与相邻项之间留 1px。

## [2.6.2] · 2026-11-29

把 Reflow 和 ScrollFade 用到三个交付页面时发现的问题。

### 修正
- Kumo 适配层：`.tbl.sticky-first` 里的 Kumo Table，表头首格不固定。Kumo 的表头单元格带 `relative` 工具类，盖掉了 bundle 的 `position: sticky`，横向滚动时表头首格跟着内容滚走，正文首列却固定着。第 8 节补上 `position: sticky`；“Kumo 适配”里写明首列和表头首格一起固定。
- Reflow 的打断：原来先取消全部动画再重播，仍要离开的元素会闪回原样再淡出一次。逐字输入的搜索框每个字都触发一轮，连续输入时这些元素一直闪。改为这一轮仍要离开、正在淡出的元素接着淡出；淡出到一半又留下的元素，从当前的不透明度淡回；其余动画照旧取消。预览脚本、组件说明和“动效”一节的实现要点同步。
- ScrollFade：尺寸变化同时观察滚动容器和里面的表格。字体加载后表格变宽、外框不变，只观察外框时右侧渐隐不出现。预览脚本和组件说明同步。

### 验收
- `npm run check`：类名检查 151 个类名无冲突；29 个预览 0 问题；README 0 问题。
- Kumo 对照页：`kumo/qa/probe.py` 全部为 0，`tools/page_check.py` 0 FAIL、0 WARN。
- 《大模型 Attention 架构与技术路线对照》：原表在 390px 下横向滚动时表头首格固定，左侧渐隐从首列右边缘开始；搜索框逐字输入“KDA”，淡出中的模型族没有闪回。

## [2.6.1] · 2026-11-28

### 修正
- StatusRing 的类名由 `.ring` 改为 `.status-ring`（`.ring-track`、`.ring-arc`、`.ring-mark`、`.ring-ok`、`.ring-no` 不变）。`ring` 是 Tailwind 的工具类，Kumo 的输入框、分段 Tabs、滑块等元素都带着它：在 Kumo 项目里 `.ring` 的 15px 宽高和 `flex: none` 套到这些元素上，没有用工具类写死宽度的就被压窄，分段标签栏缩成 15px，标签全被挤进滚动区，两侧的滚动按钮挡住点击；Tailwind 也会给 TS 标记里的 `ring` 生成描边阴影。v2.6.0 的 Kumo 对照页里有 5 处这样被压窄：“模型名称”输入框（24px）、“日 / 周 / 月”分段标签（15px）、标签输入框、滑块和它的填充段；`kumo/qa/probe.py` 只查样式值和溢出，没有报出。用过 `.ring` 的页面把类名改成 `.status-ring` 即可。
- Windows 对比度主题（`forced-colors: active`）下 Kumo 控件看不见：边框是 Tailwind 的 ring（box-shadow），选中底色、Radio 圆点、Switch 滑块、Meter 填充靠 background，系统配色把它们全去掉了，按钮、输入框、选择框、勾选框、开关、滑块只剩文字或什么都不剩。适配层加第 10 节：带 `ring` 的元素在强制颜色下画 1px 系统色边框；选中的标签、按下的筛选按钮、勾选、单选、开关、DatePicker 选中日、Sidebar 当前项改为 `Highlight` 实底；Switch 滑块、Radio 圆点、Meter 填充改用系统色。“Kumo 适配”的依赖表和验收表各加一行。
- 同一问题也在 `bundle.css`：`.fbtn` 按下的琥珀实底在强制颜色下被换成页面底色，按下与未按下分不开。改为 `Highlight` 实底配 `HighlightText`，与 SlideTabs 选中的标签一致；设计说明、验收清单和技能同步。

### 新增
- `tools/class_check.mjs`：用 Tailwind 自己的类名表（`tailwindcss` 4.3.5，与“Kumo 适配”锁定的版本一致）检查 `bundle.css` 的每个类名，与工具类同名即失败；`sr-only`，以及只出现在 `.totop.fixed` 里的 `fixed`，声明与 Tailwind 相同，列为例外。`npm run check` 先跑它；对旧的 `bundle.css` 运行会报出 `ring`。“Kumo 适配”和技能写入同一条规则。

### 验收
- `node tools/class_check.mjs`：151 个类名，没有与 Tailwind 工具类同名的。
- Kumo 对照页重新构建：这 5 处恢复到与 v2.5.3 相同的宽度（分段 Tabs 在 1440px 下撑满卡片，1014px），不再出现滚动按钮；强制颜色下整页截图，控件边框、选中、勾选、开关、滑块、Meter、日期和 Sidebar 当前项都分得清；`kumo/qa/probe.py`（Night / Day，1440 / 390px）全部为 0，`tools/page_check.py` 0 FAIL、0 WARN。
- `tools/check_components.py`：29 个预览 0 问题；StatusRing、TaskRow、ToolCall 预览在 Night / Day、1000 / 390px 下与改名前逐像素一致。

## [2.6.0] · 2026-11-27

### 新增
- 原则 11“动效说明变化”和新的“动效”一节（`motion.md`）：动效只用来说明入场、位置、数值、状态的变化和“进行中”；八条规则（只说明变化、退出 → 移动 → 进入 → 连线、布局连续、错峰从焦点开始、默认可读、可以暂停、参数取自 token、减弱动效）；九个标准模式；不采用的动效清单；实现方式与验收。规则来自《大模型 Attention 架构与技术路线对照》三张动态图的实现，以及对 Motion、GSAP、Anime.js、Three.js 和 React Bits 的比较。只借思路，代码自写：不引入 GSAP（Webflow 的专有免费许可），不复制 React Bits 的代码（MIT 加 Commons Clause，不允许以移植形式再分发）。
- 8 个动效 token：`dur-drawer`、`dur-loop`、`enter-shift`、`enter-opacity`、`grow-from`、`stagger`、`stagger-max`、`tick`，写进 `tokens.json` 和 `tokens.css`；脚本从 CSS 读取，不写死数字。
- 7 个组件，归入新的 Motion 分组：Reflow（筛选重排）、PauseMotion（全页暂停）、NumberRoll（数字滚动）、StatusRing（状态环）、SlideTabs（滑动选中块）、StepFlow（分步方向过渡）、ScrollFade（滚动边缘渐隐）。
- 原则 9“原生实现优先”加一条例外：数据本身是三维的（点云、空间轨迹、机械臂姿态）可以用 WebGL 画 3D，条件是文字标签放在 HTML 里、不自动旋转、按需渲染、旁边提供二维视图；平面数据不做 3D 效果。细则写进“图表实现”，“数据可视化”里的“不用 3D”改为同样的说法。
- 图标 `i-pause`（Lucide Pause），用于“暂停动画”。
- `tools/page_check.py` 加四项动效检查：`motion-reduce`、`motion-readable`、`motion-pause`（含脚本循环：按下暂停后 SVG / HTML 属性不再变化）、`motion-token`（WARN）。`tools/check_components.py` 对每个预览跑同样四项，按 FAIL 计。
- Kumo：只有图标的按钮用 Tooltip，同一工具栏包一层 `TooltipProvider`（第一个提示 600ms，400ms 内移到相邻按钮立即出现）；对照页加入图标工具栏，覆盖的组件增至 25 个。

### 变更
- ThinkingTrace、ToolCall 运行中的耗时实时计时，每个 `tick`（100ms）刷新，减弱动效、全页暂停或页面在后台时每秒一次；原来的“每秒最多改一次”作废。
- TaskRow、ToolCall 的状态图标改用 StatusRing；ToolCall 进行中的琥珀点去掉。TaskRow 的进度条宽度过渡一个 `dur`。
- BarList 入场 `grow` 从 1.1s 改为一个 `dur`，每行写 `--i` 时按 `stagger` 依次展开。
- `bundle.css`：所有 `transition` 补上 `var(--ease)`（原来漏写缓动，浏览器用默认的 ease）；`pulse` 周期改用 `dur-loop`；`rise`、`grow` 改读 `enter-*`、`grow-from`。
- `bundle.css`：`.stat span`、`.datastrip span` 改为只选直接子元素，数字里可以放 NumberRoll；全局加上 `[hidden] { display: none !important; }`，组件的 `display` 不再盖过 `hidden`。
- Kumo 适配层 v0.3：Tooltip 底色改用 `pop`，与其他浮层一致；Sidebar 展开收起统一为 `dur-drawer` / `ease`（原为 Kumo 内联的 250ms 和另一条曲线）。
- 设计说明原则 3、5、7，验收清单第 5 组（改名“交互状态与动效”），技能同步加上动效规则、组件和检查。
- `tools/page_check.py` 的 `field-label` 跳过没有渲染的字段（隐藏的分步、收起的面板）；`blank` 和 `section-gap` 不再把被裁掉的内容（NumberRoll 的数位列）和收起的 `<details>` 里的内容算进去，这两处误报是在动效预览页上发现的。

### 修正
- `day-theme.md` 的错字“脚冲光晕”改为“脉冲光晕”。

### 验收
- 29 个预览在 Night / Day、1000 / 390 / 320px 下 0 问题（含 axe-core、图标、页面检查五项和四项动效检查）；在测试页里植入的违例（无暂停按钮的循环、停在透明的文字、0.2s 和默认 ease 的过渡、无视减弱动效的 `el.animate()`、平滑滚动、按下暂停后仍在跑的脚本循环）全部报出。
- 浏览器实测：Reflow 三段依次播放、快速连点后状态正确；NumberRoll 读屏文字与显示一致；StatusRing 画完弧再画对勾，禁用按钮前焦点移到“重新开始”；SlideTabs 方向键与 320px 换行时底块对齐；StepFlow 前进从右、后退从左，焦点移到新的一步；ScrollFade 两侧渐隐随滚动出现和消失，左侧从固定首列右边开始；PauseMotion 停住循环，暂停时新出现的入场照常播完。Day 主题和 `forced-colors: active` 截图检查通过。
- Kumo 对照页：`kumo/qa/probe.py`（Night / Day，1440 / 390px）全部为 0；`tools/page_check.py`（Night / Day）0 FAIL、0 WARN；提示分组实测第一个约 0.6 秒、相邻按钮立即出现。
- 《大模型 Attention 架构与技术路线对照》本地构建跑新的页面检查，13 项全部通过；它的“暂停流动”按钮按下后，脚本对画面的改动从 1.5 秒 858 次降到 0。

## [2.5.3] · 2026-11-27

### 变更
- 原则 2“紧凑”补充一条例外：组件内部 12px 以下的细小间距（图标与文字之间、圆点之间、胶囊和芯片的左右内边距、图内标记之间的缝隙）可以取刻度以外的值，如 2、3、6、10px；组件之间、卡片、图表和章节的间距仍只取 `sp-1`–`sp-9`。原因：组件样式 `bundle.css` 本身就用 2、3、6、7、9、10px 在固定高度里对齐文字和图标，三个已交付页面也照组件这样写，原条文与实现不一致，复核时会把这些值误判为违例。同步写进技能、“间距与布局”一节和 `tokens.json` 的间距说明。

### 修正
- `package-lock.json` 的版本号停在 2.3.1，此后几个版本都没跟着改，现与 `package.json` 一起改为 2.5.3。

## [2.5.2] · 2026-11-26

### 文档
- README 的“同系列”表格补上《大模型 Attention 架构与技术路线对照》（白昼主题，顶部导航）；原来只列了两个暗夜页面。
- 设计说明原则 6 的“同一个系列里的两个页面在页脚互相署名”改为“同一系列的页面在页脚互相署名”：系列现在有三个页面。

## [2.5.1] · 2026-11-25

### 修正
- 设计说明里“555 开头的电话”改为“555-01xx”，与检查脚本、验收清单和技能一致；原写法范围过宽，会误伤真实号码。
- `kumo.md` 基线表里的“占位文字”统一为“占位内容”，与其他文档一致。
- README 与 `tools/check_components.py` 里的 licence 统一为 license。

### 验收
- 本轮新增内容（2.4.0–2.5.0）从 GitHub 重新克隆后全面复查：22 个预览在 Night / Day、1000 / 390 / 320px 下全部通过（含 axe-core、图标检查和页面检查五项），植入违例的副本全部报出；sprite 与 lucide-static 1.71.0 一致；Kumo 对照页 lint、构建、`kumo/qa/probe.py` 与 `tools/page_check.py`（Night / Day）全部为 0；文档相对链接无断链；Artifact、技能与仓库一致；三个已交付页面没有改动，也不引用线上的 Tight Surface 文件。

## [2.5.0] · 2026-11-24

### 新增
- 借鉴 Taste Skill（MIT）的页面检查和 Impeccable（Apache-2.0）的设计规则，补进九条 Tight Surface 自己的规则：按钮文案写明动作，上线前不留占位内容，表单字段有可见标签，每组一个主操作，并排的盒子顶边对齐，正文每行不超过 75ch，手机宽度下文字距屏幕边缘至少 16px，不留 240px 以上的空白带，章节间距一致。规则写进设计说明、验收清单和技能。两者把 eyebrow、编号章节、侧边强调条判为“AI 味”的规则与 Tight Surface 的标志元素冲突，不采用；两个工具本身也不引入。
- `tools/page_check.py`：页面级检查，在 1440 / 390 / 320px 下检查上面九项，接受本地文件或网址。只借规则，代码自写。
- `tools/check_components.py` 对每个组件预览加跑其中适用的五项：占位内容、按钮文案、可见标签、主操作、并排对齐。

### 变更
- ApprovalCard 的主按钮由“确认”改为“采用所选方案”；说明里写明主按钮要写出动作，危险操作写出对象和后果。
- Kumo 对照页：幽灵按钮“更多”改为“跳过”；Combobox 加上可见标签“模型”，占位符改为示例；Tabs、Pagination、Combobox 的无障碍名称改传中文；页脚限宽 75ch。`kumo.md` 补上传中文名称的写法、Breadcrumbs 与 Toast 写死英文名称的已知限制，以及 Pagination 页码框的豁免。

### 验收
- 22 个预览在 Night / Day、1000 / 390 / 320px 下全部通过（含 axe-core、图标检查和新加的五项）；在副本里逐项植入违例，五项全部报出。
- `page_check` 用植入违例的测试页逐项验证；Kumo 对照页在 Night / Day 下 0 FAIL、0 WARN，`kumo/qa/probe.py` 全部为 0。
- 阈值用三个已交付页面校准：最大空白带 105px，各页章节间距一致。这三个页面暂不修改。

## [2.4.1] · 2026-11-24

### 修正
- `tokens.json` 里 `bad` 的用途说明仍写着 `i-cross`，改为 `i-x`。
- React 的描边规则补上 `nonScalingStroke`：lucide-react 1.71.0 里它取代了已弃用的 `absoluteStrokeWidth`，两个都不用。
- 连线图例的 `i-move-right`（裁剪过 viewBox）和 `i-move-right-dashed`（自定义变体）没有对应的 lucide-react 组件，React 页面里也用 sprite 画；Icon 说明、预览、设计说明、sprite 注释和技能都写明了这一点。
- Icon 预览：390px 下 `i-move-right-dashed` 的 id 折成两行，内联间距 10px、6px 也不在 4px 刻度上。改为 8px 间距、id 不换行、列宽至少 164px，320–1000px 下 id 和说明都在一行内。
- 2.4.0 的验收记录改为准确表述：9 个取自官方的图标与 lucide-static 1.71.0 逐字一致，连线图例的两个图标是有意的改动。

### 验收
- 从 GitHub 重新克隆后复查：22 个预览在 Night / Day、1000 / 390 / 320px 下全部通过（含 axe-core 与图标检查），README 检查 0 项；Kumo 对照页 lint、构建与 `kumo/qa/probe.py` 全部为 0，按钮图标实测 15 / 12px、描边 2；Artifact 与仓库文件逐个哈希一致。

## [2.4.0] · 2026-11-24

### 新增
- 默认图标库改为 Lucide，固定在 1.71.0（ISC 许可）：24×24 网格，描边 2，圆头圆角。静态页面从新增的 `icons/sprite.svg` 复制图标，React 项目用 `lucide-react@1.71.0` 并在根节点包 `<LucideProvider className="i">`；许可声明在 `icons/LICENSE-lucide.txt`。
- 图标 id 统一为 `i-` 加 Lucide 名，与 lucide-react 组件一一对应；新增 `i-chevron-right`、`i-download`。
- 操作按钮里的图标统一为 15px，`.act.sm` 里 12px；Kumo 按钮同样处理（`TsButton` 新增 `data-ts-size`）。
- `tools/check_components.py` 检查每个预览的 sprite 与 `icons/sprite.svg` 逐字一致、带 Lucide 许可注释；Kumo 的 ESLint 规则禁止应用代码引入其他图标库。

### 变更
- 旧图标换成 Lucide 图形，部分 id 改名：`i-ext` → `i-arrow-up-right`、`i-up` → `i-arrow-up`、`i-cross` → `i-x`、`i-to` → `i-move-right`、`i-to-opt` → `i-move-right-dashed`；`i-play`、`i-code`、`i-menu`、`i-check` 不改名，`i-play` 从实心变为描边。已交付的页面带着自己的旧 sprite，不受影响，迁移对照见 Icon 组件。
- `.i` 自带 Lucide 的描边样式；ThinkingTrace 的折叠箭头改用 `i-chevron-right`。

### 验收
- 22 个预览在 Night / Day、1000 / 390 / 320px 下全部通过（`tools/check_components.py`，含 axe-core 与新的图标检查）；sprite 里 9 个取自官方的图标与 lucide-static 1.71.0 逐字一致，连线图例的两个图标是有意的裁剪和变体。
- Kumo 对照页加入带图标的按钮后，`kumo/qa/probe.py` 在 Night / Day、1440 / 390px 下全部为 0；ESLint 规则测试通过。

## [2.3.1] · 2026-11-23

### 修正
- ApprovalCard 与 SideToc 的用法说明不再用“+”串联两项，行内代码与引号之间的间距统一。

### 验收
- 22 个预览在 Night / Day、1000 / 390 / 320px 下全部通过（`tools/check_components.py`，含 axe-core 扫描）。

## [2.3.0] · 2026-11-16

### 新增
- Kumo（`@cloudflare/kumo` 2.18.1）适配层：`kumo/` 目录与“Kumo 适配”一节，Kumo 的 54 个语义颜色 token 全部指向 Tight Surface token。
- `warn` 与 `pop` 两个 token；36px 操作按钮 `.act` 与 26px 紧凑版 `.act.sm`。
- 4 个 Agent 组件：ThinkingTrace、ToolCall、TaskRow、ApprovalCard。

### 修正
- 资源链接按钮的标签不换行；TaskRow 在窄屏重排；强调按钮悬停时的对比度；`pulse` 光晕随主题取色。
- Badge 必须写 `variant`；更正 `warn` 淡底与圆角的说明。

### 验收
- 22 个预览在 Night / Day、960 / 390 / 320px 下全部通过。

## [2.2.0] · 2026-11-08

### 新增
- 验收清单加入 320px 重排、axe-core 扫描和 `forced-colors` 截图三项。
- 会横向滚动的表格和代码块可以用键盘滚动；复制按钮在异步剪贴板被拦截时退回 `execCommand("copy")`。
- `i-check` / `i-cross` 图标，以及样式表里的字符图标扫描。

### 修正
- 手机单列网格改为 `minmax(0, 1fr)`，宽表不再在 320px 下撑出横向滚动。
- Windows 对比度主题下保留条形、图例色块和里程碑菱形。
- 视频按钮第二行与节点内虚线标签改用 `dim`，“暂无”胶囊改用 `faint`；用来固定某一项的按钮必须可切换（`aria-pressed`）。

## [2.1.0] · 2026-11-08

### 新增
- 白昼（Day）浅色主题：在 `<html>` 上加 `data-theme="day"` 切换。全部颜色 token 提供 Night / Day 两套取值，组件和尺寸不变，Night 仍是默认主题。

## [2.0.0] · 2026-11-04

### 新增
- 设计原则 v2：原有五条落成可检验的规则，新增“同一系列不同版式”“可验证”“中文排版优先”“原生实现优先”“README 原生可读”五条。
- 交互状态规范、交付验收清单、GitHub README 规则与检查脚本。
- Design System artifact「Tight Surface」。

## [1.0.0] · 2026-09-08

- 初版方向：紧凑、平静、具触感、信息优先、可访问性良好；包含 DESIGN.md、SKILL.md 与 tokens.css。
