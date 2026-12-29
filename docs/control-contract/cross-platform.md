# 输入能力与跨端支持范围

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

桌面方向使用 Tauri 系统 WebView。PoC 由后续总控审批决定。建议沿用 Control 的同一 Reference 与声明，分别在 macOS WKWebView、Windows WebView2 和 Linux WebKitGTK 运行，记录发布包、操作系统与 WebView 具体版本、窗口 CSS px 与设备像素、DPI 和缩放、键盘导航偏好、Forced Colors、辅助技术和实际输入模态。验证窗口缩放、控制器和原生 Select 弹层、焦点绘制、AX 暴露，把 OS 菜单与 Web DOM 的证据分别存放。实体辅助技术、触控笔和系统菜单需单独录制和复核。 [Tauri WebView Versions](https://v2.tauri.app/reference/webview-versions/) · [Tauri Architecture](https://v2.tauri.app/concept/architecture/)

PoC 将同一窗口移至不同比例的物理屏幕，比较几何、命中栈与事件坐标，并用真实设备核对键盘全访问设置、屏幕阅读器和系统高对比度。兼容性矩阵为每条结果保留宿主、WebView 版本、资产身份、输入方式与未验证范围。

历史 360、760、940、1024、1180、1440 宽度各有产品、状态及引擎的适用记录。Control 候选取代表窗口与重排临界点。TS-P01 补证归档中的 `review/viewport-applicability.json` 保留其历史映射。
