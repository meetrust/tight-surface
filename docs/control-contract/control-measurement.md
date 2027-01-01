# Control Contract 几何、命中与焦点测量

## 适用范围

Control 在运行时组合已验收 Content `visibility.js` 和本契约的浏览器测量代码。内容片段、裁剪、不可支持的绘制条件使用原算法与原结果事实。Control 单独判定控件内部图标、文字与声明区域之间的几何关系。Surface 保持独立的规则及既有焦点安全判定。

## 密度与几何

| 候选配置 | 视觉高度 | 依据和用途 |
| --- | ---: | --- |
| `compact` | 26 CSS px | Tight Surface 紧凑操作按钮与表格、工具栏控件档位 |
| `regular` | 36 CSS px | Tight Surface Kumo 常规操作按钮、输入、下拉与 Tabs 档位 |
| `copy` | 28 CSS px | 既有复制按钮档位 |
| `resource` | 48 CSS px | 既有外部资源按钮档位 |
| `touch` | 最小 36 CSS px | 维持常规视觉密度根基，允许触控布局放大，实际 44 CSS px 命中目标由独立触控配置检查 |

[Button 规范](../../design-system/components/Button/README.md) · [QA 规范](../../design-system/qa.md) · [尺寸令牌](../../design-system/tokens.css)

`CTL-GEO-01` 记录真实操作元素的 border box、布局尺寸和元素片段，独立记录视觉元素、扣除边框和内边距的内容区域、声明命中范围及可选 shell。允许指定同族同状态同视图的兄弟元素核对。布局浮点误差容限为 0.5 CSS px，目标尺寸标准使用精确 24 或 44 CSS px 阈值。原生开关、复选、单选的像素外观由平台决定。参考视觉配置采用适配器使用的 24 CSS px 控件盒，触点与图形边界各自留证。文本域复核其密度最小高度，在用户调整高度时也可复测。

声明同行布局时，两个操作必须按书写方向排列，且垂直投影有正交集。声明堆叠布局时，第二个操作在第一个下方，行内分隔元素须隐藏。

AT-04 的原始观测在 Chromium 和 WebKit 均为六个 32×48 CSS px 实际按钮，外层 `tablist` 高 36 CSS px。专项对照复现同一测量区别。它对声明的 36px 候选视觉档位不匹配，产品可操作性判定仍依赖实际命中、适用标准和历史约束。原始观测位于 TS-P01 `evidence/web/attention-controls/{chromium,webkit}/no-preference/result.json` 的 `toc-and-tabs`。

`CTL-GEO-02` 保存 DOM 文字的原片段、裁剪链、支持范围、内容与图标的位置。可操作图标节点要有独立身份，装饰图标命中时仍属于实际控件。原生输入的匿名值渲染、滚动编辑区域或 SVG 内部文字超出 DOM 片段几何的自动证明边界。原生 Select 使用专门的文字预算规则。

## 命中区域与实际操作

| 规则 | 当前证据范围 |
| --- | --- |
| `CTL-HIT-01` | 矩形声明采用不超过 3 CSS px 的有限格点，并补中心及距边不超过 0.25 CSS px 的观测；椭圆声明在边界内采用格点和沿周长的离散采样，包含轴端附近。保存每点坐标、期望操作、原始两套 DOM 查询和解析归属。命中目标控件的关联 label 时，静态结果标记为待验证的潜在转发。 |
| `CTL-HIT-02` | 单一正交矩形及四角等半径的圆角矩形，先按实际圆弧核对 24px/44px 居中内接正方形，再逐点核命中。圆角仅支持计算为同一 CSS 像素值的圆弧，按短边一半限制半径。百分比、椭圆和异形角不在范围内。间距替代仅适用于小于 24px 的直角矩形，须提供邻近目标清单作用域，判断 12px 圆半径与邻接目标关系，相切的双小目标使用 24px 圆心距。邻项样点须核实际归属。隐藏或禁用指针且样点均未命中的邻项不计入，透明但能命中的仍计入。局部遮挡或视口外无法确认的冲突保留 `NOT_TESTED`。 |
| `CTL-HIT-03` | 指定区域坐标在两帧中保持稳定后提交 Playwright 鼠标或触摸输入。保存可信事件原始路径、坐标、滚动位置、默认动作取消状态和终态。关联 label 路径要求控件收到实际转发的可信 click。一般控件需要声明动作结果。NativeSelect 默认验证控件收到可信 click 并实际获焦，系统菜单状态为 `NOT_TESTED`。声明稳定几何时复核同操作盒的输入前后坐标。 |
| `CTL-SEL-01` | Canvas 当前选项文字 advance 和受支持排版证据，与作者明确绘制的箭头、保留内距独立对照。原生系统箭头、复杂排版及菜单的像素不可自动由该模型推导。 |
| `CTL-SEL-02` | 实际 Tab 后进行声明的代表性键序列，核对原生当前值变化与可信 `input` 或 `change`。保留逐键的焦点、选项和状态。 |

`elementFromPoint` 的归属基于最近可操作节点和目标子树，独立后代操作保留自身归属。透明但真实可操作的控件扩展在规则中保存布局证据和实际点击终态。普通像素、CSS 像素和设备像素分别记录。有限采样没有覆盖格点之间的所有坐标，系统弹层命中、图像颜色以及真实设备的触控算法也超出这项证明。CSS `pointer-events:none` 的遮挡可影响视觉，同时继续允许下层控件接收事件。

WCAG 2.2 2.5.8 AA 的基准为内接 24×24 CSS px，适用间距、等效操作、行内、用户代理控件和必要呈现例外。2.5.5 AAA 基准为 44×44 CSS px，例外中没有 AA 的间距替代。触控候选配置引用 44 CSS px 设计目标，仅在环境检测到粗指针能力时适用。非自动化例外需单独提交证据和裁决。一个控件或状态中的采样结果不支持推出整个页面或其它输入方式的 WCAG 合规性。 [WCAG AA 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum) · [WCAG AAA 2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced) · [CSSOM View](https://www.w3.org/TR/cssom-view-1/)

## 焦点与浏览器边界

- `CTL-FOC-01` 记录实际 Tab 的 `keydown`、逐步 activeElement、`:focus-visible` 与最终焦点，必要时可显式计划平台支持的 Option+Tab。完整顺序、焦点陷阱和恢复由 Interaction 负责。
- `CTL-FOC-02` 使用 CSS 像素截图，对可建模实线外轮廓比较未聚焦与聚焦时的四边共十二个像素点，保留截图原字节和绘制颜色的 alpha 合成。对于声明的控件遮挡检查，可额外保留临时将该控件 opacity 设为零的诊断截图。该诊断仅比较当前聚焦控件内部的实际绘制贡献，测量完恢复原样。它不会发出输入、更换焦点或替代真实焦点证据。复合滤镜、内部指示线、浏览器自行绘制的复杂指示器和页面未覆盖状态需要独立观察。
- `CTL-FOC-03` 按当前实线轮廓宽度及 offset 算出外伸距离，并独立测量至已声明相邻表面的间隙。既有 Tight Surface 轮廓 2px 加 3px 外偏移，上游规则要求间隙严格大于 5 CSS px。本规则保留实际值，验证当前可观察的控件焦点状态。

WCAG 2.4.7 AA 关注键盘焦点的可见模式，2.4.11 AA 关注作者内容是否完全遮挡当前组件，2.4.13 AAA 则需要独立验证足够的像素面积及 3:1 同像素前后对比。采样所得轮廓像素支持特定绘制模型和状态的证据。候选结果将未执行的 2.4.13 面积及对比复核标为 `NOT_TESTED`。 [WCAG AA 2.4.7](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible) · [WCAG AA 2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum) · [WCAG AAA 2.4.13](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance)

## 可复核运行条件

- 两种 Playwright 引擎的同组 NativeSelect 在当前 macOS 运行环境中支持 Tab 后通过 Latin typeahead 修改真实选项值。方向键和 Enter 会送入可信键盘事件，但这台主机的闭合 Select 试验中没有形成所需值变更。原生系统菜单状态保持 `NOT_TESTED`。
- Playwright WebKit 当前可在触控上下文中发出可信 touch `pointerdown` 和 `touchstart`，报告的 `navigator.maxTouchPoints` 仍为零。两者各自留证。macOS WebKit 对自然按钮和显式 `tabindex=0` 的顺序焦点表现也有差别。
- Forced Colors 只在引擎实际匹配对应媒体查询时记录截图判定。当前代表性截图覆盖日夜及强制色条件，914 项历史 Forced Colors 复核仍按其原证据状态管理。
- 320、390、420/421、760 与桌面宽度按用例作用域分配。折叠参考使用 CSS 人工间隔与重排，代表可用布局压力，实体折叠态、设备铰链遮挡、Android/iOS/Tauri/Pen 兼容结论保留为 `NOT_TESTED`。
