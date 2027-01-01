# 后续阶段依赖

| 项目 | 状态与后续责任 |
| --- | --- |
| AT-01 浮层遮挡与多状态交互 | 下游未关闭。TS-P04 处理状态转换、Portal、遮挡与终态。 |
| WebKit 27.2 原生键盘未推进横向滚动 | 保留 TS-P02 独立观测。后续 Interaction 验证滚动与焦点联动。 |
| WebKit 26.0 rev2248 独立兼容性 P1 | 维持独立兼容性问题及机型边界。 |
| AT-04 | 上游与产品的实际 32px 按钮和 36px 外壳证据保留。候选验证量测区分，下游仍需确定适用基线。 |
| LL-W01 / LL-T01、LoopLab UI-R01–R05 | 候选保留真实缺陷、标签活性对照及既有历史裁决。四消费仓产品迁移由后续阶段授权。 |
| Motion、图标动效、Intent-based Disclosure、Intelligent Dropdown | TS-P04 已按实测范围结项。交互序列、时序与动效限制见下文。 |
| Tauri PoC、官网 | 单独的后续授权。 |
| README 与 Agent 契约、四消费仓迁移 | TS-P05 正在验证 README 与 AE-01。消费仓迁移仍须另行授权。 |
| 性能可重复测量基线、例外批准治理 | 后续治理及 TS-P06 跨仓 CI、Required Checks、Rulesets 与发布联动。 |

## P04 迁移与验收边界

以下按 TS-V3-D16 的已测范围交接。上表保留历史状态。只迁移已核对的行为，先用[交互速查](../../tools/control-contract/reference/interaction-lab/guide/index.html)选模式，再按 [Lab 说明](../../tools/control-contract/reference/interaction-lab/README.md)定位源码和回归。Native DOM 指浏览器 DOM。React 入口演示如何绑定和释放同一行为，生产框架的 Portal、焦点和卸载仍要单独验证。

四仓均须先等上游正式发布和 P07 逐仓授权，再核提交、依赖、业务状态源和回滚点。先保留原入口与数据，逐个场景验证。若终态、键盘或触控验收失败，撤回该处改动，保留可达的文字操作和静态内容，继续登记未解决的缺陷。

| 消费仓与已知反例 | 先核对的上游入口与前提 | 降级与产品复验 |
| --- | --- | --- |
| LoopLab（React、Base UI）题号、公式区。LL-W01、LL-W02、LL-T01 | 按 [Control 名称规则](specification.md)和 [IR-03](../../tools/control-contract/reference/interaction-lab/guide/index.html#IR-03) 核水合后的实际按钮、题号和答题状态。保留业务题序 | 以可见题号和文字按钮为基础，给公式区独立名称。在课程、测验和复习中核对 Q01 等可见文字是否进入名称，实按 Tab，在 320px 检查区域名与局部滚动 |
| Attention Architectures（React、Kumo）对比托盘、提示和搜索。AT-01 至 AT-05 | 参考[面板](../../tools/control-contract/reference/interaction-lab/panel.html)与 [IR-05](../../tools/control-contract/reference/interaction-lab/guide/index.html#IR-05)。先区分模态和非模态、标出 Portal 与固定层、测实际按钮和外壳 | 提示可退回行内，保留触控入口和可读数据。在 390×844 选满三组再选第四组，实点开始对比、清空、回顶，核遮挡、Esc、搜索清除后的焦点和脚本失败时的内容 |
| LLM Visual Guide（原生 Web）目录、回顶和图表。SV-01、SV-03 至 SV-05 | 对照[面板](../../tools/control-contract/reference/interaction-lab/panel.html)、[滚动](../../tools/control-contract/reference/interaction-lab/scroll.html)和[源表与图表](../../tools/control-contract/reference/interaction-lab/chart.html)。先标定滚动容器及数据点归属 | 保留正文目录、原生锚点与源表。390px 正反向 Tab 和 Esc 核背景隔离，减弱动效回顶后核下一焦点，320px 在相邻数据点边缘轻点并核对详情。旧 WebKit 26.0 rev2248 的 360px 崩溃单列 P1 |
| Stanford AI Courses（原生 Web）筛选后定位和回顶。SV-02、SV-03、SV-05 | 对照[滚动与焦点](../../tools/control-contract/reference/interaction-lab/scroll.html)的 IR-06 至 IR-09。先确认筛选后目标仍存在且可见，再同步位置、片段和焦点 | 可退回全量课程与普通链接。390px 选 T5 后用键盘激活 CS221，核 11 张档案、目标、历史和下一次 Tab。减弱动效下回顶后，隐藏按钮不得持有焦点 |

P05 再将[交互](../../design-system/interaction.md)、[动效](../../design-system/motion.md)、[异步操作](../../design-system/async-action.md)、[图标](../../design-system/components/Icon/README.md)和[十项独立示例](../../design-system/agent-ui-patterns.md)接入 Skill，验证实际使用、SDS、README 与 AE-01。保留 TS-UP-03 的引用式图片和断链反例、LL-A01 的规则漂移。图标按现有静态映射接入。示例回放不能证明真实模型用量、多方协作或服务端授权。

P06 负责支持版本、分发、官网及发布阻断。TS-V3-D67 已解除 TS-UP-05 的独立 P1 阻断，保留上游 CI 门禁和发布授权检查。GT-01 另核 Pages 工作流。分别记录三引擎、实体 Safari 与系统 WebView 的能力，模拟触控和程序化无障碍检查不得替代实机与真人辅助技术。Control 仍为 PARTIAL，CTL-HIT-02 的圆角支持限于[实测形状与范围](control-measurement.md)。P07 负责上述产品修复和复验。
