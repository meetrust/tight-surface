# Control Contract v1 候选规范

版本 `1.0.0-rc.1`。以 CSS px 记录轴向几何。实际控件节点、外层 shell、视觉盒、内容盒和声明命中范围各自保有身份。装饰图标命中后追踪真实操作所有权，操作图标及复合控件分别声明目标。

规则的版本、来源及级别、适用性、判据、证据边界和责任人以 `tools/control-contract/rules.json` 为准。浏览器测量使用现有 Content 的可见性事实、DOM 和 AX 接口以及 Playwright 输入。按规则收集实际值与预期值。参考应用使用 Native、React + Kumo 与 React + Base UI；具体案例、输入、主题和浏览器见脚本生成的计划。

## 判定与覆盖

| 状态 | 使用条件 |
| --- | --- |
| `PASS` | 本项规则声明的全部可执行条件都有相符观测。 |
| `FAIL` | 直接观测到与适用条件冲突的结果。 |
| `N/A` | 当前声明对象或状态满足规则的不适用条件。 |
| `UNSUPPORTED` | 当前环境或布局模型缺少必要测量能力。 |
| `NOT_TESTED` | 必需观测缺失、当前区域未覆盖或证据相互矛盾。 |
| `ERROR` | 声明错误、运行异常或结果格式异常。 |

门禁以原始计划为准。计划包含适配器、路由、状态、引擎、视口、主题、输入、偏好、区域、实际控件与规则。独立运行清单只能选取已声明的必需检查，遗漏产生具名的 `NOT_TESTED` 行。重复计划、重复执行、未知规则与非法配置均显式拒绝。诊断运行的 `gate.passed` 恒为 false。CLI 退出码为 0 完整门禁通过、1 门禁阻断、2 配置或报告错误、3 诊断输出。报告内记录实际浏览器版本、修订、Node、操作系统、Git 身份、规则和资源哈希。正式验候选应比对完整计划哈希、固定源码和无修改工作区。默认计划用于本阶段交验。

正式执行将计划的原始字节与已批准的 234 项参考计划 SHA-256 匹配。`--plan` 在正式模式可提交同一字节副本。自定义计划通过 `--diagnostic --plan` 验证并运行。正式执行传入空 `--profile` 时，全部 234 项报告为 `NOT_TESTED` 且退出 1。规则配置校验独立于正式计划身份校验。

例外声明要求类型、理由和证据引用。完整声明会在报告上列为待独立复核并使当前自动门禁阻断。规则可直接验证的 WCAG 间距替代路径由测量提供判据。控件声明、计划和测试中的手写预期都可以独立复核。

### 如何补查不可观测项

- **命中与尺寸**。按钮和外壳分开量。用 `CTL-HIT-01` 查采样点归属，目标超出视口时先滚到可见区域。用 `CTL-HIT-02` 核对圆角内的可用正方形。24 px 直径的圆装不下 24 px 正方形。只有矩形可用显式 `spacingScope` 检查邻居，不能给缺少清单的目标自动放行。
- **原生选择框**。标签接收的点击可能被取消。用 `CTL-HIT-03` 核实真实转发和焦点，用 `CTL-SEL-02` 核实键盘换值。浏览器内绘箭头没有可读取的独立矩形，`CTL-SEL-01` 只量作者提供的箭头。
- **可见名称**。标签被裁切时先恢复完整文字。蒙版超出当前 Content 几何模型时，保留原判并单独检查实际画面。用 `CTL-SEM-02` 比较可读文字与可访问名称，也要试名称遗漏可见词的反例。

## 标准与 Tight Surface 约束

- SC 2.5.8（AA）以 24×24 CSS px 或适用例外判断。SC 2.5.5（AAA）的 44×44 CSS px 是独立增强基准，也可作为明示的候选触控适配要求。紧凑桌面与普通输入的设计高度使用现有 token。透明命中扩展可独立测量。几何与输入覆盖的结论限定于已测形状、坐标、区域和状态。 [2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum) · [2.5.5 Target Size (Enhanced)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced)
- SC 2.5.3（A）比较可见标签与实际名称。控件可有合理名称扩展，图形图标无语言标签时由命名规则独立验证。SC 4.1.2（A）规定角色、名称及适用值和状态。Control 对可见标签使用 Content 的共享文字测量。Playwright ARIA 快照、可用的原生 AX 数据、axe 计算名称和显式 axe 规则对照，各自有单独证据。 [2.5.3 Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name) · [4.1.2 Name, Role, Value](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value)
- SC 2.4.7（AA）关注键盘焦点可见。SC 2.4.11（AA）关注焦点控件未被作者内容完全遮蔽。SC 2.4.13（AAA）另有面积和对比度标准。候选记录实际焦点、`:focus-visible`、声明轮廓像素及代表性遮挡。邻近盒与相邻表面间距是 Tight Surface 设计要求。仅依据当前轮廓样本，不生成 AAA 一致性结论。 [2.4.7](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible) · [2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum) · [2.4.13](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance)

## 真输入证据

命中测量的采样结果与可信事件分别记录。可信结果来自实际 Playwright 浏览器输入，记录事件路径、所有权、坐标和当前状态。点击和触控的结果限定于声明区域。NativeSelect 可验证作者布局箭头、可信箭头和主区域路径、代表性 Tab 和选值。系统菜单开启状态、完整焦点顺序及屏幕阅读器与语音控制留为 `NOT_TESTED`。详见 [跨端适用性](cross-platform.md)。
