# Tight Surface Content Contract v1 候选规范

契约和夹具版本均为 `1.0.0-rc.2`。每条规则由 [`rules.json`](../../tools/content/rules.json) 定义稳定 ID、规则版本、适用状态、责任、规范来源、测量与例外。正例、负例、边界及适用视口见各组 `manifest.json`。更改判断语义须递增相应规则版本并审查手写期望；保留原始结果和无法支持的场景。版本候选可独立交验。[架构 ADR](ADR-001.md) · [可见性补充决策](ADR-001-visibility-supplement.md) · [职责边界](boundaries.md)

| 规则 | 当前候选的判定 | 正例、负例与边界 |
| --- | --- | --- |
| `CC-GEO-01` | 测量 Range 文字片段、轴对齐容器、裁剪链、布局宽度和声明策略。指定 `unbroken` token 或最后一行 grapheme 下限时测量行片段。长 URL 或英文与 CJK 的合法换行由布局事实和可声明的精确文字条件区分。 | 普通换行、Run ID、CJK、宽窄重排、合法省略、硬裁剪、缺失替代、复杂剪裁。详见[布局声明](layout.md)。 |
| `CC-GEO-02` | 检查 `first` 和 `second` 的可见范围。第二项可以是 text 或 box。故意覆盖用局部 `allowed` reason/evidence 绑定这对元素。 | 并邻、盖压、合法覆盖、隐藏或近阈值。 |
| `CC-GEO-03` | 在 `html` 根校验文档级横向溢出，记录 viewport 及 document scroll span。 | 合法局部滚动和故意撑宽整页。 |
| `CC-REACH-01` | 对已声明 scroller、轴、终端文字和可选完整文本观测程序化滚动端点。采样声明遮挡物与命中，记录并恢复初始滚动值。 | 表格末列、代码、公式、长 ID、丢失文本、不可滚动与端部遮挡。代表性真实输入另留证据。 |
| `CC-SEM-01` | 默认选取原有 input/select/textarea 和指定 ARIA 字段角色。用浏览器 `label.control`、`field.labels` 或唯一 IDREF 关联，可见文字节点通过 Range、计算样式及裁剪链判断。要求一个完整的原生关联标签，或一组完整且唯一的 ARIA 标签引用。原始文字、可见片段、命名信号和 Playwright scoped accessibility snapshot 分别记录。可见字段的视觉义务包含 `aria-hidden` 或 `inert` 祖先中的字段。其辅助技术暴露及交互正确性由后续 Control Contract 管理。 | 显式、包裹、ARIA 标签，裁剪 `.sr-only`、1px、透明、祖先隐藏、错绑、占位、已折叠字段、命名的图标按钮、Kumo 分页页码字段。 |
| `CC-SEM-02` | 同时暴露的横滚内容 `region` 或命名 `section` 必须有名称，且与同文档已暴露内容 region 可区分。有效范围以所选根中的横滚 region 为起点。 | 两个同名公式地标、合理不同名称、隐藏区域、普通重名容器、导航等不同角色以及无溢出的边界。 |
| `CC-REF-01` | 在链接作用域枚举 `a[href]`/`area[href]`，按 `baseURI` 与当前文档 URL 去除片段后比对。尝试原始片段，再按 URL 字节百分比解码查 ID 或传统 `a[name]`。已存在但隐藏的目标仍通过存在性。空 `#` 由占位规则管理。 | 合法、编码、隐藏、隐式 top、缺失、空状态、动态 pending/expanded、错误声明、text-only directive。 |
| `CC-REF-02` | 查当前文档 exact ID 映射。作用域内出现的 ID 若在域外另有同值也判失败。选择 `html` 做全页检查。 | 唯一 ID、跨域重复、隐藏重复、DOM 无 ID。 |
| `CC-DATA-01` | 本地快照 SHA-256、source ID、统计口径经过验证后，以实体 ID、唯一数量和所选类型字段作确定性对等比对。 | 11=11、10≠11、字段冲突、空集合、隐藏读数缺证、错误 hash、外部引用占位。 |

## 声明和调用

```sh
npm ci --prefix tools/content
npm exec --prefix tools/content -- playwright install chromium webkit
node tools/content/cli.mjs --list-rules
node tools/content/cli.mjs --profile /absolute/config/content.json --out /absolute/results/content.raw.json
```

声明使用 `schema_version: 1`，顶层提供 `repository`、40 位小写十六进制 `commit` 与 `git_tree`、可选 `fixture_version` 及 `targets`。每个 target 需要 `route`、`state`、`adapter`、`browser`、CSS px `viewport`（`width`/`height`）、`file` 或 `url` 二选一和 `checks`。`file` 为声明同目录树中相对路径，入口文件字节计算 SHA-256。`url` 使用 HTTP(S)，记录导航实际 URL，运行身份由产品提供关联证据。应用必须自主处于声明状态。可用 `ready` 指向就绪标记并用 `theme_selector`/`theme_attribute`/`expected_theme` 验证主题。默认读取 `html[data-theme]`。`system` 设置 `color_scheme`、`reduced_motion` 和 `forced_colors` 偏好，记录实际媒体查询及计算色，和产品主题分列。

作用域 check 包含 `id`、`selector`、`region`、`component` 及可选 `options`。单条规则可在不同作用域多次声明。CLI 在筛选前建立完整 `required_checks`，用 target 和 check 序号、路由、状态、适配器、浏览器、区域、规则和选择器定位结果。每条 check 的 `required` 默认为 true。`required_rules` 可附加该 target 的必需规则；找不到任何对应必需作用域时生成独立 `NOT_TESTED`。被诊断筛选移除、执行错误或缺少观测的必需检查保留明确记录。

`--rule ID` 可重复筛选，筛选运行的 `gate.mode` 为 `diagnostic`。显式诊断浏览器路径也使用该模式。筛选可以省略可选规则，完整正式资格仍需无筛选执行。必需检查得到实测 `N/A` 时只可用其局部 `allow_na` 处置。机器验证 `reason` 与 `evidence` 的结构，结果记录 `evidence_verification: manual_review_required`、人工审阅数量及 `declaration_trust`。其他展示例外的声明同样由调用方提供。证据真实性和独立批准由审阅方核实。

`CC-SEM-01`、`CC-SEM-02`、`CC-REF-02` 无扩展选项。`CC-REF-01` 可带 `pendingTargets` 数组。每项给出解码后的精确 `id`、未来 `state`、`reason`、`evidence` 和可选 `trigger`。尚未存在的声明目标为 `NOT_TESTED`。状态中实际建立同一 target 时复跑才有存在性证据。错误声明会阻断候选门禁。

`CC-DATA-01` 使用 `options.source` 与 `options.basis`。`source.kind: local` 时，源片段为相对 `path`、`id`、`sha256`。JSON 快照 `{id,basis,entities:[{id,…}]}` 的 schema 由映射者确定，实体 ID 为非空、区分大小写的唯一字符串。`count` 声明一个 `selector` 和可选 `attribute`。`rows` 声明 `selector`、`id_attribute` 和 `fields`，字段填 `key`、`selector`、`type`（`string` 或 `integer`）、可选 `attribute`。字符串展示值修剪首尾空白后按精确字符串比对，整数无分隔符并处于 JS 安全整数范围。字段和数量可各自独立启用。文本读数先证明声明范围内的必需 Range 完整可见，再读取渲染元素的 `innerText`。DOM 字符串、每个可见片段和可能的绘制限制保留在原始观测。使用 `attribute` 的独立机器映射按属性字面比较，结果标记 `mapping_kind: machine-readable`，可见性未知且不为任何展示义务提供证据。`kind: external` 记录 `id`、`uri`、`as_of` 与统计口径，并返回 `NOT_TESTED`，保留给后续快照接入。Stanford 夹具用构造数据表达原始报告的 10/11 冲突，仓库源与在线时效不参与本次候选比较。

## 输出与门禁

[结果 schema](../../tools/content/result.schema.json) 独立版本为 1。每行含候选契约、规则版本/字节哈希、仓库 commit/tree、路由、状态、区域、组件、浏览器与精确版本、视口、实际产品主题、实际系统偏好、期望、原始观测、理由和 JSON Pointer 证据引用。能够观察到的事实在错误时也保留。浏览器未启动的事实允许填 `null`。证据中同时记录主机 Darwin 版本、处理器、Node、Playwright 驱动和浏览器 revision。

| 状态 | 条件 |
| --- | --- |
| `PASS` | 已执行适用规则，证据结构完整，满足谓词。 |
| `FAIL` | 观测证明义务被违反。 |
| `N/A` | 当前范围测得没有适用义务。必需结果仅在存在有效局部 acceptance 声明时放行。 |
| `UNSUPPORTED` | 当前浏览器 API 或渲染特性在规则的能力之外。 |
| `NOT_TESTED` | 适用状态未到达，必需作用域缺失，证据不足或必要检查被筛选掉。 |
| `ERROR` | 配置、加载、执行、结果结构或证据输出错误。 |

`coverage_complete` 表示全部必需观测均完成（PASS、FAIL 或实测 N/A）。正式 CLI 通过需要至少一条必需结果、完整覆盖且无阻断，退出 `0`。诊断运行的 `gate.passed` 恒为 false。业务阻断或诊断运行退出 `1`，错误退出 `2`。可选规则的执行错误也会阻断。夹具运行另以手写期望为准，故意失败属于成功覆盖。原始 `raw.json` 保留每个测量值，`coverage.json` 是按夹具和浏览器可复核的期望/实际矩阵。该矩阵用于回归断言，没有改动或新增 Surface Golden。

## 隔离回归

```sh
npm ci --prefix tools/content/fixtures/adapters
npm run build --prefix tools/content/fixtures/adapters
node tools/content/fixtures/run.mjs --output /absolute/results/fixtures
node tools/content/fixtures/check-gate.mjs --output /absolute/results/gates
```

`fixtures/run.mjs` 使用浏览器和回环 HTTP，读取各独立 manifest。默认 Chromium 与 WebKit、320×844 与 1440×900、真实 Day/Night 样式，并使用相反的浏览器媒体偏好作区分。逐检查可缩小视口和主题组合。适配标记和精确运行方式见[适配说明](../../tools/content/fixtures/adapters/README.md)。Accessibility snapshot 属于自动语义采样，独立人工无障碍、实体 Safari 与物理设备需另测。参考程序化滚动记录与实际 pointer/keyboard 输入证据独立采集。

几何判定依赖 Range 轴对齐文本度量，包含裁剪、范围和命中采样误差。Shadow DOM、iframe、像素级抗锯齿、小字辨认、读屏语音、复杂掩盖与极端定位布局需要额外证据。可见标签的受支持剪裁与名称解析有限，滚动区名称使用可测 DOM 关联而非完整 AccName 算法。未声明的目标状态、浏览器之外的图层、远端内容及跨表面比较由相应验证负责。
