# Interaction Lab

TS-P04 工作项 10–15 的离线参考。登记依据为已签发 P04-C/E 任务书、验收矩阵及批准档案 §2.1、§2.2、§2.4、§2.6、§4、§7、§9。档案 SHA-256 为 `d7316d79372ecd11318e6cfc01c6f7bfab9617008a488de35f58ac9def8b6229`。继承 [Interaction Contract](../../../../design-system/interaction.md)、[Motion Contract](../../../../design-system/motion.md) 和 [Control Contract](../../../../docs/control-contract/specification.md)。

| 登记 | 采用条件与边界 | 参考、降级与验收 |
| --- | --- | --- |
| **IR-03 Focus Feedback** · Pointer · D01/D04/D05 | 靠近吸顶栏的焦点、目录横滚及非模态浮层退出。 | [滚动页](scroll.html)依次核对 Tab、Shift+Tab、Esc、显式关闭、外点和失效触发器回退。焦点环复用现有参数，Forced Colors 使用系统 Highlight。G02、G06。 |
| **IR-04 Intelligent Dropdown** · Pointer · P0 · D03–D07 | 有明确触发器的多级操作菜单，如文件导出或共享。对子菜单应用一套 Safe Polygon。普通 Select 和单级菜单无需路径保护。 | [Native DOM](native.mjs) 使用原生按钮和锁定的 Floating UI 定位。[React 参考](react.jsx)在组件生命周期内挂载同一个 DOM 菜单。两者共用[鼠标路径保护](menu-hover.mjs)。键盘、触屏和触控笔点击使用显式入口。退出立即撤销命中和语义，Reduced Motion 即时呈现。G02、G03、G06。 |
| **IR-05 Intent-based Disclosure** · Pointer · P0 · D06–D07 | 操作密集行的辅助动作可收起；主操作、关键状态和必要动作须持续可见。Pin notes 是辅助动作，Open notes 和当前状态持续可见。 | Native DOM 与 React 各自渲染控件，共用[显隐行为](disclosure.mjs)。鼠标预览、真实键盘聚焦和持续可见的 Toggle pin button 提供入口。隐藏时保留空间并撤销命中、Tab 和 AX。G02、G06。 |
| **IR-06 Sticky Navigation** · Scroll · D03/D04/D05/D09/D11 | 长内容在根或独立阅读视口内保留导航入口。 | 复用 TopNav 的吸顶、横向目录和焦点留白。章节由原生片段定位，页面为吸顶栏和焦点环预留空间。G02、G06。 |
| **IR-07 Smooth Scroll** · Scroll · D03/D04/D05 | 内容目录、深链接和返回顶部。 | 浏览器处理片段、URL、历史和默认焦点。合格锚点使用 CSS 原生平滑滚动，时长由浏览器决定。用户接管时取消本页正在进行的锚点滚动。Reduced Motion 即时定位，运行中启用时落在当前目标。G02、G03。 |
| **IR-08 Scroll Spy** · Scroll · D04/D05 | 标记实际阅读章节，适用长短不等的章节和窄屏。 | 按实际滚动范围和吸顶偏移更新唯一 `aria-current="location"`。从活动章节反向跨过边界时保留少量滞回。G02、G06。 |
| **IR-09 Back to Top** · Scroll · D03/D04/D05 | 长内容超过既有约 900px 规则时提供返回。 | 使用 Lucide 上箭头和 44px 命中框，固定在吸顶栏预留格以保留正文焦点空间。通过原生链接回到页首标题，返回后隐藏。G02、G06。 |
| **IR-10 Scroll Reveal** · Scroll · APPROVED / CONDITIONAL · D01/D03/D04/D05 | 经评估的首屏或章节引导、独立非关键图形。正文、关键状态和操作始终使用静态可读终态。禁止用于长文正文、密集工作台、关键信息、滚动接管、视差和循环。首次进入视口触发需另签契约例外。 | [紧凑阅读参考](reveal.html)的 Overview 引导图仅在初始完整可见、位置和视口保持有效且允许动效时入场一次。正文可直接阅读。深链接、历史恢复、初始视口外、脚本或观察不可用、滚动、卸载及 Reduced Motion 直接呈现最终画面，返回及解除 Reduce 不补播。G02、G03、G06。 |
| **IR-17 Panel Transition** · Spatial · D01/D03/D04/D05 | 辅助笔记在宽屏固定于阅读区域旁，≤1024px 复用 SideToc 的抽屉断点。窄屏需要集中编辑时使用模态；短目录、提示与可并行的辅助操作可继续使用原生非模态 Popover。 | [阅读面板](panel.html)的 Native DOM / React 入口共用同一命名 `dialog`、草稿和状态。只在模态时限制焦点及实际背景滚动范围。开合使用 `--dur-drawer`（350ms）和 `--ease`。退出同步释放交互，Reduced Motion 即时收尾。G01、G02、G03、G06、G07。 |
| **IR-24 Focus + Context** · Information Interaction · APPROVED · D01/D04/D05 | 适用于需要定位相邻关系并同时理解整体的工作流与依赖图。使用 Figure、HTML 关系键与纯 SVG 线形。禁止用全图或标签祖先透明度实现弱化，也禁止给历史 `foreignObject` 的 HTML 加合成属性。 | [审核工作流](context.html)的 Native DOM / React 入口共用[事件绑定](context.mjs)。鼠标和键盘可预览，独立关系按钮可以固定和解除，节点链接打开详情并清除高亮。无脚本时保留同样的关系文字和原生详情链接。G01、G02、G06 及适用 G03、G07。 |
| **IR-25 Interactive Data Visualization** · Information Interaction · APPROVED · D01/D04/D05 | 适用于需要联动系列、数据项和数值的实验图表。复用 Figure、FigKey、BarList、IR-24 的范围内高亮及状态清除，以及稳定项身份的筛选。历史 SV-04（320px 散点触点错派）启发相邻目标边缘的命中验证，原产品裁决和适配在消费仓阶段处理。 | [已完成请求图](chart.html)的两个入口共用[原生图表绑定](chart.mjs)。静态表格驱动几何、图例、可见总计和选中详情。无脚本时完整表格仍可读，Reduced Motion 沿用同步反馈，Forced Colors 使用系统颜色、描边和状态文字。G01、G02、G03、G06 及适用 G07。 |

IR-04 的保护区域从上一个仍在触发项或面板内的指针坐标，按下一目标的实际渲染矩形计算。去程和回程使用同一个计算，碰撞翻转从实际定位反映。参考开延迟 100ms、普通离开 140ms、路径停驻上限 420ms。CSS 入场复用 `--dur`、`--ease`、`--enter-opacity`。两个参考均使用固定可用的菜单触发器，定位沿用锁定的 Floating UI DOM 1.8.0（MIT）。本地构建使用 Reference 的直接依赖。版权与许可原文位于 `../node_modules/@floating-ui/dom/LICENSE`，对外分发包含该代码的构建时须随附该通知。

IR-05 在同一行内由触控转回精确鼠标移动时恢复预览。Toggle pin button 的 `aria-expanded` 为 true 时，一次有效激活收起次要操作，若焦点原在隐藏的次要操作上，则回到 Toggle pin button。

滚动切片共用[原生行为绑定](scroll.mjs)，[React 参考](scroll-react.jsx)在组件生命周期内绑定静态标记。根与独立容器使用同一份标记。独立容器是可聚焦的组，由页面标题提供描述，页眉和正文保留顶层地标。宽视口内目录与触发器共用吸顶栏，窄视口目录移为第二行并保留横向滚动。辅助面板可用 Tab 离开，默认无滚动锁。退出同步完成，后续动画只呈现新面板入场。目录快捷方式被隐藏后，“Notes”接收原面板的焦点。外部移焦保留新目标。独立容器内按下关闭按钮时保留面板焦点，点击时才关闭。若入口执行时样式尚未就绪，WebKit 可能在后续加载样式时重访片段，甚至在独立容器卸载后重新启动滚动。首次带片段打开面板或在独立容器内激活平滑滚动链接时，使用浏览器的非标准 `window.find` 定位可见的控件文字，命中一次即停止，并同步还原选区。纯图标链接或已收起的面板链接使用吸顶栏的 `#lab-home` 文字。此路径依赖可见的纯文字标签和浏览器支持，可能触发 `selectionchange`。

普通锚点不写滚动位置或边距。绑定只跟踪本阅读区的目标。可信纵向滚轮、触屏和导航键接管时，同一任务内以一像素往返中止仍在运行的原生运动，保留原生事件。若终点仍未发出 scrollend，指向顶部之外的反向像素滚轮可能丢失，按其边界落在顶部。动态 Reduce 直接落到当前目标。平滑滚动期间，目标标题临时使用固定与滚动混合的透明背景层，避免 Chromium 在同步取消后再提交一步。结束或中断时只移除本次绑定添加的样式表，保留原行内声明和其他样式表。卸载在返回前取消运动并撤销监听，返回后新持有者可立即滚动，旧绑定不得回写。清理检查分别记录 scrollTo 和 scroll 的写入。

优先按 Navigation 条目键、URL 与阅读范围识别已保存的历史。没有可用记录时，仅对可信点击后由 hashchange 确认的同页阅读链接对处理根滚动。用完整地址、历史长度、空状态和方向限制匹配。Back 和 Forward 的默认行为临时使用 auto，第二帧释放。只有离开时已在目标且前进后偏离超过 1px 才校正位置。接管、卸载或其他导航撤销待处理恢复。无 Navigation API 时无法区分所有刻意构造的同 URL、同历史长度和相同空状态条目。目录按实际几何更新，4px 滞回独立于终点检查。

横向表格使用 ScrollFade 的进度提示，以现有透明度 Token 限制渐隐对文字的遮盖，并为聚焦在容器自身的无修饰左右方向键提供局部兼容。原生 Tab、触摸、修饰键和文本编辑沿用浏览器默认行为。WebKit 27.2 的原反例及消费仓 AT-01 仍按[开放依赖](../../../../docs/control-contract/open-dependencies.md)跟踪。

### 复用 Prompt（IR-04）

用 Tight Surface Token 和项目锁定菜单原语实现文件操作菜单。为鼠标斜向访问和返回使用实际布局计算的有界路径保护。保留显式鼠标、键盘和触屏激活。用真实输入核对斜向跨过相邻项、翻转、关闭、焦点回退、快速切换及旧浮层的命中、焦点和 AX 终态。

### 复用 Prompt（IR-05）

实现始终可见主操作和状态的操作行。为精确鼠标悬停、键盘进入上下文及触屏显式入口呈现辅助动作。为辅助动作预留空间，隐藏时移出命中、焦点与 AX。用几何、名称、混合输入、禁用和 Reduced Motion 断言验证终态。

### 复用 Prompt（滚动与焦点）

实现浏览器原生锚点及吸顶阅读导航，用实际容器位置确定唯一当前章节。用真实 Tab、Shift+Tab、Esc、外点、滚轮和触屏入口记录焦点、命中、位移和关闭终态。只在发起锚点的阅读视口内取消过期滚动。用原生非模态浮层呈现辅助内容，恢复到可见且可用的目标。

### 复用 Prompt（IR-17）

给固定面板预留旁栏。窄屏需要阻止背景操作时对同一命名 `dialog` 使用 `showModal()`，持有当前入口和草稿节点。切换模式时保留仍有效的内部焦点及阅读位置。关闭立即解锁实际滚动范围，明确导航优先，其余回到仍可命中的入口或可见后继。使用无 ID、`inert` 且 `aria-hidden` 的退出副本，重新打开、断点切换或启用 Reduce 时清除旧副本。用真实 Esc、Tab、点击、模拟触屏和滚轮核对焦点、命中、滚动及状态；定帧 Golden 单独采集。

### 复用 Prompt（IR-10）

让正文和操作随 HTML 直接呈现。仅为已在视口内的非关键引导图应用一次 CSS 入场，使用 `--dur`、`--ease`、`--enter-shift`、`--enter-opacity`。在适配器加载前检查 Reduced Motion，并监听滚动、视口变化和偏好。待定时的 Reduce 会消耗一次性资格。首个观察回调按当前滚动位置、有效视口及吸顶栏再次校验资格。用被动输入和滚动事件、Reduced Motion 与卸载共用清理路径。核对静态终态、无回播及输入、焦点和命中的连续性。

### 复用 Prompt（IR-24）

用原生链接和独立切换按钮实现关系探索。用实际鼠标移动或键盘 `:focus-visible` 预览，离开后还原固定项。按当前输入同步提交固定或导航，导航先清除高亮。限定图内选择器，测量相关元素的祖先有效透明度，保持标签底色稳定与独立关系文字可读。弱化即时生效，Forced Colors 下保留系统颜色、线宽、描边和固定标记。历史 `foreignObject` 结构只用于隔离的诊断。

### 复用 Prompt（IR-25）

从源数据表生成原生条形、系列筛选和选中详情。图例保留系列总数，主状态显示可见系列合计。只加总有记录的请求，以完整数据最大值固定比例，保留零长度和独立缺失标签。过滤掉当前选中项时清除选中。被过滤的行仍持有焦点，或浏览器在可信手势后将该行焦点移到页面时，焦点回到图例。保留有效的新焦点，以及恢复后的数据项身份和并列顺序。用真实输入点数据项的文字和相邻边缘，并检查实际派发、可访问状态及结果。受控夹具覆盖非负整数计数；其他单位、负值、动态数据和生产适配按各自数据口径交验。

## 运行 · Run locally

使用 Node 22.12 及以上。首次恢复锁定依赖和浏览器需要安装源或已有缓存。构建之后，运行和交互仅依赖本机静态文件。现有 Control Vite 配置与正式构建入口独立。

```sh
npm ci --prefix tools/control-contract
npm ci --prefix tools/control-contract/reference
node tools/control-contract/node_modules/playwright/cli.js install chromium webkit firefox
(cd tools/control-contract/reference && node_modules/.bin/vite build --config interaction-lab/vite.config.mjs)
python3 -m http.server 4180 --bind 127.0.0.1 --directory tools/out/interaction-lab
```

[Native DOM Night](http://127.0.0.1:4180/index.html?adapter=native&theme=night) · [React Day](http://127.0.0.1:4180/index.html?adapter=react&theme=day)。加 `&edge=end` 并缩至 320px 可验证翻转，加 `&disabled=1` 可检查禁用的 Pin notes。

[滚动与焦点 · Native DOM](http://127.0.0.1:4180/scroll.html?adapter=native&theme=night#benchmarks) · [独立滚动容器 · React](http://127.0.0.1:4180/scroll.html?adapter=react&theme=day&scope=container)。普通页面参加全部原页面检查。章节说明保留既有操作控件和键序。

仅供回归的 [stress.html](stress.html) 逐字节继承 8763fadc01a79402614712df0c435407bbf4d244 的 scroll.html，SHA-256 为 `4fd0e29746fbb651295b3fbd2efff76fc2dd45d4f442fa39361a35d99b44d7a7`。共用当前入口、样式和绑定。Chromium 1440×900 根滚动上限为 1025px，390×844 和 320×844 均为 1038px。独立运行同形历史前进回退、重载、接管、目录与几何检查，不计入普通页面集。

[IR-10 · Native DOM](http://127.0.0.1:4180/reveal.html?adapter=native&theme=night) · [IR-10 独立滚动容器 · React](http://127.0.0.1:4180/reveal.html?adapter=react&theme=day&scope=container)。使用常规页面检查和 Strict Surface 分别验证紧凑参考的 1440、390、320px 日夜主题。

[IR-17 固定面板及窄屏 Drawer · Native DOM](http://127.0.0.1:4180/panel.html?adapter=native&theme=night) · [独立滚动容器 · React](http://127.0.0.1:4180/panel.html?adapter=react&theme=day&scope=container)。保留面板打开并在 1025px 和 1024px 两侧切换，核对同一份草稿和滚动位置。

[IR-24 · Native DOM Night](http://127.0.0.1:4180/context.html?adapter=native&theme=night) · [React Day](http://127.0.0.1:4180/context.html?adapter=react&theme=day)。关闭脚本后页面以静态 Night 主题显示，图谱和关系表仍可用。

[IR-25 · Native DOM Night](http://127.0.0.1:4180/chart.html?adapter=native&theme=night) · [React Day](http://127.0.0.1:4180/chart.html?adapter=react&theme=day)。关闭脚本后用静态 Night 主题阅读全部请求数据。

## 回归和证据 · Regression tests and evidence

在仓库根执行 `node tools/control-contract/reference/interaction-lab/reading-teardown-regression.mjs tools/out/reading-teardown` 单独核对清理矩阵。每个源模块请求都绑定实际服务字节的 SHA-256。repeat 分别记录活跃状态和调用卸载后的状态。

```sh
node tools/control-contract/reference/interaction-lab/regression.mjs --output tools/out/interaction-lab-evidence-replay
```

每次使用空目录。仅不带筛选器的运行可报告整套结果。Runner 按 regression-checkpoints.mjs 的独立场景表写出 checkpoints.json，区分必选截图、结构化 axe、ARIA 文本、CDP AX 与功能终态。失败时另尝试截取 failure。Runner 先展开适用键，按引擎并行执行，再合并核对每个结果、原始 JSON 和截图引用。筛选支持名称或尾部 `*`。空选、重复、缺项、计划外、执行错误及任何非 PASS 均拒绝。Chromium CDP 拖动取消和 WebKit 历史合成诊断的排除理由见 `summary.json`。用 `node --test tools/control-contract/reference/interaction-lab/regression-gate.test.mjs` 单独运行门禁故障注入。

默认输出至 `tools/out/interaction-lab-evidence/`。该目录的 `summary.json` 记录候选 Commit、Tree、命令、退出码、引擎版本和每组结果。逐组 JSON 包含输入、视口、能力、事件坐标与可信标记、控件几何、焦点终态、语义快照及适用的 axe、动效数据。PNG 与 JSON 共用文件名前缀。使用 `--output` 保留多次运行，或用 `--engine`、`--adapter`、`--case` 定向复跑。完整矩阵以 Chromium、WebKit、Firefox 各两个参考入口执行。存在交互失败、axe 违规或执行错误时退出 1。WebKit 的键盘顺序使用 macOS 的 Option+Tab 遍历链接及按钮，事件轨迹保留 Alt 修饰键。触屏使用浏览器触控模拟并记录实际收到的可信事件，桌面混合用例在同一页面交替真实鼠标接口与模拟触控。Chrome、Safari 实体浏览器，实体设备、系统 WebView、触控笔和人工辅助技术属于未验证范围。

事项 10 和 11 的验证报告引用既有 Control 正式计划、CLI 正反门禁、Content、Surface、TS-UP-01 和 `npm run check` 原件。事项 11 的新增场景为 `scroll-motion`、`scroll-reduced`、`scroll-touch`、`scroll-horizontal`、`panel-night`、`panel-day`、`scroll-forced`。`scroll-reduced` 的历史返回通过浏览器历史接口执行，导航和其他输入通过浏览器键盘、指针或触屏接口执行。

事项 12 的 `reveal-*` 用例在三引擎、两个入口上分别测试自然播放、可信滚轮下完全离开及被吸顶栏覆盖、动态 Reduce、根与独立容器的深链接和延迟入口滚轮、待定观察遇视口缩小、模块加载前解除 Reduce 或先开启再解除、短视口初始视口外、初始 Reduce、无观察、无脚本及脚本执行失败。中断用例先准备焦点、指针和播放观测，再释放真实入口模块。播放样本在实际图形动画移除时停止，独立滚动样本继续记录首个滚动帧和返回时的正文命中与焦点。带 `golden-` 的 PNG 由独立用例定帧取得，实际播放 JSON 记录逐帧计算样式和浏览器生命周期。关闭 JS 时由浏览器输入接口激活原生正文锚点，原始结果保留位置和命中。

`--case 'drawer-*'` 定向运行事项 13。实际播放记录 CSS 生命周期、逐帧状态和可信输入；`drawer-golden` 独立暂停并取 0/175/350ms 定帧。角色快照覆盖三个引擎的名称和控件，原生全 AX 树由 Chromium CDP 单独提供。浏览器内的 Tab 循环、背景命中、滚动位置与锁定状态均有独立断言。`drawer-escape-*` 用真实点击再按 Esc，核对可命中入口或可见后继具有 2px 实线焦点环。Strict Surface 分别复测关闭态和真实打开态；打开的 `dialog` 原样按 `sp-2` 检查直属子项间距。

`--case 'context-*'` 定向运行事项 14。原始 JSON 分别保存可信指针和键盘轨迹、模拟触屏轻点的语义突变、原生片段导航前后、命中、焦点、作用域与颜色。弱化文字保留节点 ink 30% 和边标签前景 24%，与主题 `--dim` 混合，并保持原芯片底色和描边权重。图内实际合成底色上的文字与独立的文字等价物均达到至少 4.5:1。初始态、鼠标预览、键盘预览和实际固定态均执行完整 axe 规则。WebKit 的隔离夹具采集逐帧几何、命中和截图，覆盖 SVG 与内部 HTML 的同类名结构，结果限所测构建和采样边界。

### 事项 11 定向整改

对照固定候选 `c7e3adabf8a8cfa87f29b8cd453a1a3d9c83400b`（Tree `a00cad80e060f435e229cee6ef4ef4e6e755f7a6`）。独立干净重建为 101/102，WebKit 的 Native DOM 反向 Option+Shift+Tab 到达 Overview 链接，但等待真实命中超时。追加复测区分了两个现象：浏览器原生 Tab 滚动可能覆盖同步修正，且截图在部分 WebKit 运行中会重定位到原片段。

| 对照 | 固定断言 |
| --- | --- |
| Firefox 历史导航保留滚动位置，焦点落回文档。旧平滑目标还可能在返回后被 Reduced Motion 提交。 | 前进／后退对照 URL、实际位移、活动章节和焦点。浏览器已保留独立可用焦点时继续保留。历史返回后切换 Reduced Motion，再核对终态。 |
| WebKit 反向 Tab 到达链接时仍无可命中几何。 | 浏览器完成原生聚焦后只修正仍被吸顶栏遮住的当前焦点。反向 Tab 与中心命中判据保持原值。失败截图前单独保留原始状态。 |
| Firefox 的鼠标换面板再按 Esc，Notes 获焦却无可辨焦点环。 | 日夜双主题使用真实 Esc，核对焦点、命中和可辨轮廓。 |
| 三引擎靠底从 936px 到 935px 再回到 936px，活动项来回切换。 | 靠底与章节边界使用相同滞回。可信的 1px 滚轮往返后复核实际位移、唯一活动项及当前焦点。 |

滚轮主动接管时浏览器可保留原片段的焦点，即使片段暂时离开视口。随后真实 Tab 的目标必须可见且可命中。滚动页的 axe 使用所有默认启用规则并保留原始对象，面板另外记录打开和关闭状态的 `aria-controls` 实际目标及表格的基础前景／背景色。渐隐覆盖区的逐像素合成对比度仍需验证。

本 Lab 覆盖 AT-01 的上游非模态浮层、可见焦点与命中切片。历史 Attention Architectures 产品反例、P1 裁决与真实生产命中仍按 TS-P03 归档的 `TS-P01.md`、`TS-P01-round-two-ACCEPTED.md` 留在下游。

React 入口演示在 React 生命周期中复用 DOM 菜单，Base UI 生产适配另行验证。前一候选的 Base UI 1.9.0 打开态在 Chromium、Firefox 报告 `aria-hidden-focus`，WebKit 报告 `aria-command-name` 和 `aria-required-children`。保留 `7cfd66e` 及 `271d738` 的证据，复跑写入新目录。axe 使用单独页面复现同一状态，保存 WCAG 标签范围内的完整结果，避免 Firefox 在同一页面连续运行语义快照和 axe 时崩溃。

`--case 'chart-*'` 定向运行事项 15。独立断言逐项核对源表、图例、详情、几何和无脚本等价物。逐步记录 Tab／Shift+Tab、原生激活、鼠标与模拟触屏边界点击、筛选清除与恢复、稳定标尺和节点身份，以及静态、Reduced Motion、Forced Colors、双主题和活动态 axe。

## 异步操作与四种 Loader<a name="异步操作与四种-loader"></a> · Async actions and four loaders

[开发者指南](../../../../design-system/async-action.md) · [本地报告示例](async/index.html) · [真实输入回归](async/regression.mjs)。从仓库根执行。首次准备需有两个锁文件对应的 npm 离线缓存，以及已匹配 Playwright 的三种浏览器。

```sh
npm ci --offline --prefix tools/control-contract --ignore-scripts --no-audit --no-fund
npm ci --offline --prefix tools/control-contract/reference --ignore-scripts --no-audit --no-fund
(cd tools/control-contract/reference && node_modules/.bin/vite build --config interaction-lab/async/vite.config.mjs)
python3 -m http.server 4181 --bind 127.0.0.1 --directory tools/out/async-report
```

打开 `http://127.0.0.1:4181/index.html?adapter=native&theme=night`。将 `native` 换为 `react`，或将 `night` 换为 `day`。另开终端验证，每次回归使用新目录。

```sh
node --test tools/control-contract/reference/interaction-lab/async/*.test.mjs
node tools/control-contract/reference/interaction-lab/async/regression.mjs http://127.0.0.1:4181/index.html tools/out/async-verification
```

## 交互速查 · Interaction Guide
直接打开[交互速查](guide/index.html)即可离线阅读 25 项。Native DOM 和 React 共用同一页。沿用上节两条离线安装命令，在仓库根构建并启动预览。访问 `http://127.0.0.1:4182/index.html?adapter=native&theme=night`。入口可换为 `react`，主题可换为 `day`。

```sh
(cd tools/control-contract/reference && node_modules/.bin/vite build --config interaction-lab/guide/vite.config.mjs)
python3 -m http.server 4182 --bind 127.0.0.1 --directory tools/out/interaction-guide
# 在另一终端执行输入回归，每次使用新目录
node tools/control-contract/reference/interaction-lab/guide/regression.mjs http://127.0.0.1:4182/index.html tools/out/guide-verification
```

## 报告检查与接收 · Agent UI Patterns

[十项模式与操作路径](../../../../design-system/agent-ui-patterns.md)可离线阅读。沿用“异步操作与四种 Loader”的两条离线安装命令和三种浏览器，从仓库根执行。打开 [Native DOM 夜间版](http://127.0.0.1:4183/index.html?adapter=native&theme=night)或 [React 日间版](http://127.0.0.1:4183/index.html?adapter=react&theme=day)。预览后启动检查，允许本次并执行，再展开审查活动。

Both adapters verify the local report bytes. Step through the sample replay before accepting or returning the report. Choose the modified version to reproduce a mismatch.

```sh
(cd tools/control-contract/reference && node_modules/.bin/vite build --config interaction-lab/patterns/vite.config.mjs)
python3 -m http.server 4183 --bind 127.0.0.1 --directory tools/out/agent-patterns
# 另开终端运行回归
node tools/control-contract/reference/interaction-lab/patterns/regression.mjs http://127.0.0.1:4183/index.html
```
