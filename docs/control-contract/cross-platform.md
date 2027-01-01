# 输入能力与跨端支持范围

## 已测环境与支持范围

[仓内检查与本地试验打包](../maintaining.md#检查并生成本地试验包)和站点实测使用 macOS 27.3.1 arm64、Node.js 24.4.1、npm 11.21.3、Python 3.13.3。支持范围仅限下列系统、驱动、引擎、适配器与功能的实测组合。版本记录不代表最低版本或后续版本承诺。

| 入口 | 已验证的操作 | 限制 |
| --- | --- | --- |
| 仓内 CLI | 协议 1 可发现五类契约并按各自参数执行。根检查包括 README 静态断链检测，Skill 另查引用和版本 | 各类正式计划独立。Control 参考计划 234 项通过，能力仍为 PARTIAL |
| 项目级 Skill | macOS 上的 Codex CLI 0.180.0 已列出并重读默认安装的 3.0.0 和从未改动的公开 3.0.0-rc.1 升级后的 3.0.0。两个目录均实测 Surface，升级保留用户页面、笔记及邻近技能 | 限原生摘要页和 Surface 子集。中文周报的自主选用在公开 RC 实测，稳定版的枚举和读取未复测自主选用。按[来源与摘要](../maintaining.md#核验受检包与发布授权)区分包与后续文档 |
| 官网 | Astro 7.5.5、React 19.3.1，八组文档和八页示例。Night / Day，宽窄布局、键盘与焦点、指针、模拟点触、Reduced Motion | 本机回环。双倍模拟缩放和强制色按 Chromium 记录限定 |
| 交互示例 | 同版 Vite 8.4.0 构建。三引擎分测 Native DOM 与 React 的异步六态、取消、重试、过期响应及减弱动效 | 25 项 IR 仅限实测场景。十项 Agent UI 模式共用本地交互示例。浏览器按用户操作实际计算样本摘要。R1 的三个片段为合成回放。 |

### 按驱动和引擎查证

| Playwright 驱动 | 引擎与修订 | 直接覆盖 | Native DOM 历史项 | React 历史项 |
| --- | --- | --- | ---: | ---: |
| Python 1.65.1 | Chromium 158.0.8127.18 rev1254 | 根检查使用无头 Shell，含 Surface、组件、页面和 CLI | — | — |
| Node 1.65.1 | Chromium 159.0.8154.6 rev1255 | 站点布局 388 组，含首页 40 组。有界面首页及文档实测后台切换 | 62 | 62 |
| Node 1.65.1 | Firefox 159.0 rev1572 | 同样 388 组。附加沙箱下建页崩溃，常规回环路径有结果 | 62 | 62 |
| Node 1.65.1 | WebKit 27.2 rev2388 | 同样 388 组。Playwright WebKit 不代表真实 Safari | 64 | 64 |

本版按项目路径逐个引擎检查 388 组布局，含 244 组站点页面和 144 组示例。早期站点的 302 组（首页 32 组）单列，不累加。

历史 376 项只沿用原挂载和显式主题参数，含 panel 在 `scroll.html`、drawer 在 `panel.html`。默认主题时序、新首页和其他入口不在该矩阵内。历史 48 次分类往返覆盖键盘、指针和模拟点触，原链接恢复焦点，纵向偏差为 0 CSS px。本版首页在 320 / 390 px 下图册两列、画廊单列，在 1280 / 1440 px 下图册四列、画廊三列。

- **可访问性**。Chromium axe 初始 64 组、打开 5 组、筛选 6 组未报违规。初始有 20 组属性引用、12 组对比度未判，可能重合。首页有补查，其余未判保留。axe、AX 和自动化键盘输入不能证明真人读屏、语音控制或实体设备体验。
- **性能与释放**。早期站点首页 1440 / 390 双主题单次首载 90–103 ms，量尺点击到下一帧约 9–16.2 ms。Chromium 首页观测窗位移和最大约 0.0003175，Firefox、WebKit 位移未知。数据仅限本地样本。四种 Loader 查过暂停、离屏、恢复与终态，24 个 Worker 有关闭记录。有界面 Chromium 159 和 WebKit 27.2 关闭自动化强制聚焦后，分别切换标签或隐藏窗口。Firefox rev1572 的两个标签均保持可见，另用 Mozilla Firefox 159.0（构建 20261022150525）和原生 WebDriver BiDi 切换标签。三者均观察到真实隐藏与返回，覆盖光圈、筛选重排、四种 Loader 和两种适配器的异步报告。
- **保留例外**。WebKit 26.0 rev2248 在原长文页的 360 × 844 px 明暗两种主题下均崩溃。只将存档样本 `body` 的 `text-wrap: pretty` 改成 `wrap` 后，同版在 320、359、360、361、375、390 px 两种主题及动效偏好下通过。生成长文时按 [Skill](../../skill/SKILL.md#长文与窄屏)在首屏使用普通换行。按实装规则修订的页面在同一旧版、同尺寸和两种主题下通过首屏、滚动、目录及动效操作。TS-V3-D69 已解除这项上游独立 P1 发布阻断，未增加旧版支持承诺。27.2 的样本不代表旧版或真实 Safari。三页并发扫描曾出现资源连接重置，请核实际响应。Chromium 快速下载到第 11 项时，纯链接页也未发出请求。需要完整文档时，从目录的“组件索引与整包下载”取得 ZIP，内含 28 份原文及两份许可。Control 的 CTL-HIT-02 已支持等半径圆角矩形，异步、动效和模式三组原有 72、72、60 项及 28 项对照已在上述三个引擎分别复测。百分比半径、椭圆和异形角仍未覆盖。

## Control 输入与设备

| 场景 | 本阶段证据 | 仍需验证 |
| --- | --- | --- |
| 桌面 Web | 在 macOS arm64 上运行锁定 Chromium 与 Playwright WebKit。记录 CSS viewport、DPR、实际匹配的指针和 hover、可信 mouse 与 keyboard。 | 实体鼠标、触控板配置、浏览器设置与实体 Safari 补测。 |
| 常规移动与 Android Web | 测试 320px 和 390px，触控上下文记录实际 PointerEvent 与适用终态。 | 实体 Android Chrome、Android System WebView、iOS Safari、原生菜单、软键盘缩放、系统字体与 TalkBack。 |
| 平板与大屏触控 | 代表布局跨重排边界和大视口，输入能力与宽度分别配置。 | 实体大屏混合设备与触控笔。 |
| Pen / Trackpad | PointerEvent 的类型和界面能力可以记录。 | Pen 的硬件压力、悬停、笔尖偏移及触控板专属行为 `NOT_TESTED`。 |
| Forced Colors | 检查浏览器实际媒体查询及当前控件轮廓像素。条件不生效的结果保留 `UNSUPPORTED`。 | 真实系统高对比度与 914 项历史像素复核仍待验证。 |
| Reduced Motion | 代表状态记录实际媒体查询与重排下控件的证据。 | 完整 Motion Contract 与跨时序稳定性由 TS-P04 定义。 |

`pointer` 和 `hover` 描述主要可用机制，`any-pointer` 和 `any-hover` 描述系统暴露的机制集合。宽度、DPR、UA 字符串、指针类别和 OS 由各自字段承载。混合配置可以对照实际浏览器能力和已发送的可信输入。WebKit 的 TouchEvent 和 `PointerEvent.pointerType` 可以与 `maxTouchPoints` 有不同的观测表现。报告保存这些事实。 [CSS Media Queries Level 4](https://www.w3.org/TR/mediaqueries-4/#mf-interaction)

## 分隔视口

人工分隔夹具覆盖 390/420 CSS px 的堆叠与 421/760 CSS px 的横向分隔。将中间间隔视作禁止安放或跨越操作目标的区域，分别记录区域盒和采样坐标。浏览器的横向及纵向 viewport segments 查询也记录在观测中。未测实体铰链、设备姿态、操作系统视口分区和硬件遮挡。未来 iPhone Duo 等目标形态按窄、展开、分隔、姿态改变和输入切换建立验证计划。设备没有公开分隔状态时按普通连续视口布局。当前无具体机型认证。 [CSS Media Queries Level 5](https://www.w3.org/TR/mediaqueries-5/#horizontal-viewport-segments) · [CSS Environment Variables](https://www.w3.org/TR/css-env-1/)

## Tauri 后续 PoC

新建跨平台桌面产品默认采用 TypeScript、Electron 和 React。下述 Tauri 系统 WebView 仅为备选验证方案，须由项目所有者另行指定和批准。建议沿用 Control 的同一 Reference 与声明，分别在 macOS WKWebView、Windows WebView2 和 Linux WebKitGTK 运行，记录发布包、操作系统与 WebView 具体版本、窗口 CSS px 与设备像素、DPI 和缩放、键盘导航偏好、Forced Colors、辅助技术和实际输入模态。验证窗口缩放、控制器和原生 Select 弹层、焦点绘制、AX 暴露，把 OS 菜单与 Web DOM 的证据分别存放。实体辅助技术、触控笔和系统菜单需单独录制和复核。 [Tauri WebView Versions](https://v2.tauri.app/reference/webview-versions/) · [Tauri Architecture](https://v2.tauri.app/concept/architecture/)

PoC 将同一窗口移至不同比例的物理屏幕，比较几何、命中栈与事件坐标，并用真实设备核对键盘全访问设置、屏幕阅读器和系统高对比度。兼容性矩阵为每条结果保留宿主、WebView 版本、资产身份、输入方式与未验证范围。

历史 360、760、940、1024、1180、1440 宽度各有产品、状态及引擎的适用记录。Control 候选取代表窗口与重排临界点。TS-P01 补证归档中的 `review/viewport-applicability.json` 保留其历史映射。
