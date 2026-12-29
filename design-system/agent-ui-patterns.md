# 检查并接收一份报告 · Agent UI Patterns

用户拿到一份 Markdown 报告，首先想知道“检查的是哪一份”，随后才是“可不可以接收”。**执行、质量、独立审查、所有者决定**分别占一行。用同一个页面走完下面十个例子，也可以按问题单独查阅。

| 要回答的问题 | 对应模式 |
| --- | --- |
| 任务走到哪一步了？ | [01 Task Lifecycle](#ae05-01) |
| 谁调用了什么，怎样停止？ | [02 Agent Activity](#ae05-02) |
| 哪次尝试先失败了？ | [03 Execution Timeline](#ae05-03) |
| 我允许了什么，能撤回吗？ | [04 Human-in-the-loop](#ae05-04) |
| 能否先看正文？ | [05 Artifact Preview](#ae05-05) |
| 如何独立核对原件？ | [06 Evidence Inspector](#ae05-06) |
| 哪个角色还在等？ | [07 Multi-Agent Status](#ae05-07) |
| 用量里的零和未知各指什么？ | [08 Context & Token Usage](#ae05-08) |
| 同长报告被改过，如何恢复？ | [09 Error & Recovery](#ae05-09) |
| 谁能作出什么决定？ | [10 Review & Approval](#ae05-10) |

## 使用同一个本地示例

本页的示意和规则可直接离线阅读。交互需要已缓存的锁定依赖、支持 Web Crypto 的浏览器和本机回环服务。按 [Lab 运行说明](../tools/control-contract/reference/interaction-lab/README.md)末节构建，打开 [Native DOM](http://127.0.0.1:4183/index.html?adapter=native&theme=night) 或 [React](http://127.0.0.1:4183/index.html?adapter=react&theme=day)。直接打开 HTML 文件不保证模块可用。两入口均可按“日间主题”切换。每例从新页面开始。

- **核对原版**指保留 v1，选“启动检查” → “允许本次” → “执行检查”。**核对改动版**则先选“换为改动版”，再走相同三步。预览随时可用。
- **查看第几段**指核对原版后展开“审查活动 · 示例回放 R1”，每按一次“下一片段”读一段。没有后台任务。换版清空本次证据、回放及决定，旧事件留在时间线。离开后本页记录清空。
- **真实输入**包括本地选择、只读文本、字节与摘要计算、授权和示例内的决定。授权只控制这一次浏览器操作，不授予系统权限。**示例回放 R1**是随页提供的三段合成记录，限 v1，含摘录、角色、用量、质量核对和独立审查。它既不连接模型，也不产生工程裁决。
- [页面结构](../tools/control-contract/reference/interaction-lab/patterns/index.html)和[样式](../tools/control-contract/reference/interaction-lab/patterns/review.css)共用。[入口](../tools/control-contract/reference/interaction-lab/patterns/entry.mjs)直接绑定 DOM 或按需挂载 [React 适配](../tools/control-contract/reference/interaction-lab/patterns/react.jsx)。两者共用 `bindReview`，离页释放监听，已卸载的检查不再写回。[回归入口](../tools/control-contract/reference/interaction-lab/patterns/regression.mjs)沿两条路径实际点击。下文证据键定位交验卷的 `source/verification.json`，后列 `samples` 的正反观察点。

### 共同约定

- 从 [Token 定义](tokens.json)取名，以 [CSS](tokens.css) 实际计算值为准。[日间主题](day-theme.md)沿用夜间的布局、状态文字和琥珀主色。SDS-01、02 用 `--sp-2` 组织相关内容、`--sp-5` 分隔面板。SDS-03、07 用 Grid 排列检查与审查，860 px 及以下按阅读顺序改单列。SDS-04、06 对齐 12 px 状态图标、26 px 胶囊和 36 px 按钮，粗指针操作区至少 44 px。SDS-05、08 让决定紧邻对象和影响，长行在容器内换行。
- 遵循[交互](interaction.md)与[动效](motion.md)契约。Tab 顺读，Shift+Tab 反向，按钮和展开项用 Enter 或空格，链接用 Enter，触屏轻点同名控件。复用 [按压与取消](../tools/control-contract/reference/interaction-lab/async/press.mjs)。按下不代表成功，拖出或滚动接管取消。禁用动作保留可读原因且不会提交。键盘焦点环 2 px，外偏 3 px。默认与减弱动效都直接显示已知状态，既无自动播放也无虚构进度。
- 按 [Surface](../tools/surface/README.md) 核相邻表面与焦点净距，按 [Content](../docs/content-contract/boundaries.md) 核来源、引用与重排，按 [Control](../docs/control-contract/specification.md) 核控件名称、目标和状态。检验见 [QA](qa.md)。IR 编号可在[交互速查](../tools/control-contract/reference/interaction-lab/guide/index.html)查阅。下文仅引用用到的行为，每项 AE-05 单独判断。

<a name="ae05-01"></a>

## 01 · Task Lifecycle

**适用边界** · 一件任务有多次可追溯尝试时，先给任务号，再给尝试号。未发生的调用不显示为排队，收到检查结果前不显示完成。

> 01 报告检查 · 等待确认
>
> latency.md · v1 原版 ｜ 收件任务 01 · 尝试 1
>
> 允许本次 · 拒绝检查 · 执行检查（不可用）

**状态与操作** · 按“启动检查”从未启动进入等待确认。允许后显示已允许，单独执行才进入检查中，由浏览器结果进入检查成功或检查失败。拒绝或执行前撤回进入已取消。再启动增加尝试号。成功、失败、取消都停止活动指示，成功时所有者仍未决定。

**正例与反例** · 分别核对原版和改动版，比较同一任务的成功与失败。另一次启动后拒绝，调用仍为零。取消后继续出现忙碌、完成勾或接收决定均为错误。

**输入与复用** · 键盘启动后焦点到“允许本次”，轻点拒绝后回到启动。读屏由唯一 `role="status"` 读出本次结果，减弱动效下保留文字和静态图形。沿用 [TaskRow](components/TaskRow/README.md) 的编号与[状态胶囊](components/Chip/README.md)，IR-20、IR-21 对应交互 G05 的状态与终态，`--h-pill`、`--good`、`--bad` 来自共享 CSS。[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)见 `owner`、`render` 与 `#state`。证据 `AE05-01` · `waiting / matched / failed / denied`。

<a name="ae05-02"></a>

## 02 · Agent Activity

**适用边界** · 需要区分工具与整项任务时，列出公开的主体、操作、对象、等待原因和结果。不得把角色回放说成正在运行的 Agent，不展示内部推理。

> 工具活动 · 1 次
>
> 本机浏览器 · 核对 latency.md · v1 原版 · 尝试 1 · 检查成功
>
> 审查活动 · 示例回放 R1 ｜ 下一片段 · 停止回放

**状态与操作** · 展开“工具活动”，启动并授权，观察等待到允许，再执行。计数来自实际摘要调用，零次也可展开。查看第 1 段时整理员等待摘录返回。可逐段到回放结束，或按“停止回放”停在当前片段。

**正例与反例** · 停止后仍能读已显示的片段，继续按“下一片段”不能新增输出。工具返回后独立审查仍待进行。把停止回放当成撤销已完成的摘要计算会误导用户。

**输入与复用** · 轻点或用空格切换胶囊，读屏通过 `aria-expanded`、`aria-controls` 确认对应的 `#activity`。减弱动效下同样逐次手动推进。[ToolCall](components/ToolCall/README.md) 的展开规则、IR-18、IR-20 与 Control 的 CTL-SEM-01 约束名称和状态。沿用 `--h-pill`、`--amber-ink`。[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)见 `tool`、`stop` 和 `renderReplay`。证据 `AE05-02` · `tool / step1 / stopped / frozen`。

<a name="ae05-03"></a>

## 03 · Execution Timeline

**适用边界** · 需要追踪调用、返回、停止及重试时，用记录序连接版本和尝试。未提供的耗时、样本秒数和跨来源的先后关系均不可推算。

> 执行时间线 · 按记录序查看
>
> 同一次尝试 · 示例回放 R1 · 样本 09:00 · 整理员调用摘录工具
>
> 同一次尝试 · 示例回放 R1 · 样本 09:00 · 摘录工具返回

**状态与操作** · 先核对改动版，再换回原版、重试、允许并执行。查看前两段并停止，展开“执行时间线”。从初始空列表追到前次失败、新尝试与本次停止。每项使用操作时的版本与归属，换版尚未启动时直接注明。浏览器记录的 UTC 显示到分钟，完整时刻在 `time[datetime]`。样本时间独立标注。

**正例与反例** · 两个 09:00 由有序列表序号区分，调用在返回前。收起再打开，当前核对结果和调用数不变。按分钟去重会丢失事件，回看也不应重放动作。

**输入与复用** · 轻点或用 Enter 打开原生 `summary`，读屏顺序读取 `ol`。减弱动效下无自动追尾，用户保留滚动控制。IR-18、IR-24 分别用于展开与保留上下文，Content 的 CC-GEO-01 保护可读性。使用 `--font-mono`、`--sp-2`。[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)见 `record` 和 `#events`。证据 `AE05-03` · `history / closed` 及原始 `history` 序列。

<a name="ae05-04"></a>

## 04 · Human-in-the-loop

**适用边界** · 操作需要当事人明确同意时，先列明对象、动作、影响与有效期。不能把看过文件、关闭说明或过去某次同意视为授权。

> latency.md · v1 原版 ｜ 收件任务 01 · 尝试 1
>
> 本机核对字节数和 SHA-256，不修改或发送报告。
>
> 允许本次 · 拒绝检查 → 撤回授权 · 执行检查

**状态与操作** · 按“启动检查”进入等待。拒绝即取消。允许一次后，先进入可撤回的“已允许”，执行才消费授权。等待或已允许时换版都会取消本次检查。执行中锁定当前对象，已执行的操作不能撤回。

**正例与反例** · 从新页面尝试执行，分别再试拒绝、允许后撤回、允许后换版。四种情况下都应看到调用 0 次。保留原版重新启动、允许、执行才增加一次。按两次执行不能重复调用。

**输入与复用** · 允许后焦点到“撤回授权”，Tab 到“执行检查”。触屏分别轻点两步。读屏由 `group` 关联 `#scope`、`#version` 和 `#impact`，减弱动效下立即更新是否可执行。复用 [ApprovalCard](components/ApprovalCard/README.md) 的影响说明和动作命名。IR-03、IR-22 对应 Control 的 CTL-FOC-01 与 CTL-SEM-03、交互 G02。沿用 `--h-filter`、`--amber`。[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)见 `allow`、`deny`、`withdraw`、`switch`、`check`。证据 `AE05-04` · `blocked / denied / withdrawn / invalidated / matched` 和 `observed.calls`。

<a name="ae05-05"></a>

## 05 · Artifact Preview

**适用边界** · 用户需要先辨认制品再授权时，给出名称、版本、类型与只读正文。只展示能够安全按文本读取的样本，不把标记当 HTML，也不探测远端资源。

> latency.md · v1 原版 ｜ Markdown · UTF-8 · 只读
>
> 预览报告 → 对照组均值 3.50 毫秒 → 收起并返回

**状态与操作** · 展开“预览报告”，查看原始标记和长标识。保持展开，选“换为改动版”，同一位置显示 8.50 毫秒。按“收起并返回”回到预览入口。若从凭据处进入，用“回到报告预览”定位，再展开。

**正例与反例** · 两份正文均保留字面量 `<mark>仅供查看</mark>` 和末尾换行，只有一处数字不同。预览不会触发检查或同意。若出现真正的 mark 元素、旧版本正文或横向裁切，预览不合格。

**输入与复用** · 空格或轻点原生展开项。读屏可读展开状态和 `pre` 正文，显式返回后焦点归原 `summary`。减弱动效下即时定位。IR-18、IR-24 关联折叠与上下文，按 CC-GEO-03 和 CC-REF-01 核重排、页内目标。使用 `--code-bg`、`--code-ink`、`--font-mono`。[样本](../tools/control-contract/reference/interaction-lab/patterns/latency.md)由[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)写入 `#body` 的 `textContent`。证据 `AE05-05` · `preview / returned / changed`。

<a name="ae05-06"></a>

## 06 · Evidence Inspector

**适用边界** · 需要确认交付物身份时，把独立预期和本次实测分开。摘要相同只证明与预期的字节身份相符。它无法担保报告结论正确，也无法证明作者身份。

> 身份凭据 ｜ 预期 · 原版清单 · 467 字节 · 以下 v1 摘要
>
> 实测 · v2 改动版 ｜ 467 字节 · 以下 v2 摘要 ｜ 检查失败

**状态与操作** · 先看“未检查”，再核对改动版。检查中显示正在计算，取得原生结果后并列长度与摘要。按“回到报告预览”核实对象，换回原版后清空实测，重新授权并执行才会匹配。若浏览器无法完成计算，保留错误，不补造摘要。

**正例与反例** · 从 [原始 UTF-8 文件](../tools/control-contract/reference/interaction-lab/patterns/latency.md)读取全部字节，包含末尾 LF。只将 `3.50` 的首字节改成 `8`，对两份内容各算一次 SHA-256。两份都是 467 字节。仅对照大小会放过改动版。

- v1 固定预期为 `a4ad430fab0dee8f9cf212b368a1634a97a55a51a719abbc5357341a12fe5b63`。
- v2 反例实测为 `a83317379a0ba2190ecef65a00447fc2388429f82172ad8259c5c1ce8cb8748f`。该值不参与运行时预期计算。

**输入与复用** · Tab 到链接并按 Enter 或轻点回到报告。读屏由 `dt`、`dd` 关联来源和值。减弱动效下 [StatusRing](components/StatusRing/README.md) 与文字同步到位。IR-13、IR-20 负责反馈与归属，CC-DATA-01 校对固定预期，实际调用另以原始字节复算。沿用 `--inline-code-ink`、`--bad`。[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)见 `expected`、`length`、`check` 和 `#actual`。证据 `AE05-06` · `idle / failed / retry / matched` 与 `observed.calls`。

<a name="ae05-07"></a>

## 07 · Multi-Agent Status

**适用边界** · 多个角色并行或接力时，为每一方标明职责、阶段和等待原因。只有本例的合成资料可用，不能据此推断真实协作、并发调度或未知角色的结果。

> 角色与工具 · 示例回放 R1
>
> 整理员 · 摘录完成 ｜ 复核员 · 等待复核 ｜ 归档员 · 状态未提供

**状态与操作** · 查看第 1 段。整理员在等工具返回，复核员在等摘录。第 2 段整理员完成，复核员仍等待复核。第 3 段只将复核员推进到已复核。中途停止时已完成的记录不回退，未完成的一方注明用户停止。

**正例与反例** · 第 2 段出现上面的并存状态，此时不能接收。归档员始终未知。一个角色返回就把全体标成成功，会掩盖仍未完成的审查。

**输入与复用** · 用 Enter 或轻点逐段查看，读屏按角色名称、状态、工具记录顺序阅读。减弱动效下保持原位更新。复用 TaskRow 的归属原则，IR-20、IR-24 对应状态与上下文，交互 G05 按角色分别核终态。使用 `--ink-2`、`--sp-2`。[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)见 `clips`、`renderReplay`、`#writer` 和 `#reviewer`。证据 `AE05-07` · `step1 / quality / reviewed / stopped`。

<a name="ae05-08"></a>

## 08 · Context & Token Usage

**适用边界** · 只有来源、角色、范围与单位明确时才显示用量。Token 是记录所用的计数单位。当前上下文是这一刻的占用，累计值覆盖整理员的本次记录。两者不相加，也不能用来表示任务进度或估价。

> 用量 · 示例回放 R1 ｜ 整理员本次记录
>
> 样本 09:00 · 当前上下文 512 / 2048 Token（25%）。
>
> 累计 640 Token，其中输出 0 Token，缓存未提供。

**状态与操作** · 打开审查活动，从“尚无记录”走到第 1 段。第 2 段同一时刻的上下文为 768 / 2048 Token（37.5%），累计 896 Token，其中输出 256 Token。第 3 段样本 09:01 仍有 768 Token，上限未提供，移除百分比。停止保留最后一段，换版清空。

**正例与反例** · 只对同范围、同单位且上限为正的上下文做除法。输出明确为零时显示 0，缓存未知就写“未提供”。沿用前一段的上限或把累计量除以上限都会得到误导性占比。

**输入与复用** · 空格或轻点“下一片段”，读屏按样本时间、当前量、累计量和缺项阅读。减弱动效与默认模式均直接替换样本读数。IR-20、IR-23 约束记录归属与数值更新。按 Content 数据口径复算，并按 CC-GEO-01 核换行。用 `--fs-base`、`--ink-2` 和等宽数字。[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)见 `clips`、`renderReplay` 和 `#usage`。证据 `AE05-08` · `step1 / quality / reviewed / cleared`。

<a name="ae05-09"></a>

## 09 · Error & Recovery

**适用边界** · 确知失败原因且用户有办法纠正时，给出明确的恢复与退出路径。等待、取消或暂时没有结果都不能推定为不匹配。

> 检查失败 ｜ v2 改动版与原版的摘要不同。
>
> 换回原版 → 重试检查 → 允许本次 → 执行检查
>
> 另一条路径 ｜ 放弃接收

**状态与操作** · 核对改动版后，先看文件和实测值。按“换回原版”进入待重试，实测栏显示“未检查”。主动重试才建立下一次尝试，允许后再执行。若继续选择错误版本，重试仍失败。原生摘要不可用时显示环境提示，可以重试或放弃。

**正例与反例** · 原版成功后，打开时间线仍能找到原失败及其摘要。另从改动版失败直接放弃，执行仍为检查失败，所有者显示已放弃接收。换版不应自动发起调用，也不能让旧结果覆盖新对象。

**输入与复用** · 轻点换回再重试，或 Tab 到重试并按 Enter。放弃后焦点到版本按钮。读屏播报原因和下一步，减弱动效下无抖动。IR-02、IR-20、IR-22 对应 G02 的取消手势与 G05 的失败恢复。沿用 `--bad`、`--rule-2`。[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)见 `canRetry`、`clearResult`、`abandon` 和 `#notice`。证据 `AE05-09` · `failed / retry / matched / abandoned / history`。

<a name="ae05-10"></a>

## 10 · Review & Approval

**适用边界** · 必须由所有者决定接收时，先展示当前制品和各项依据。质量与独立审查来自示例回放 R1，示例决定只对本页当前版本生效。缺少任一前置事实就不能接收。

> latency.md · v1 原版 ｜ 检查执行 · 检查成功
>
> 质量核对 · 示例通过 ｜ 独立审查 · 待审
>
> 所有者决定 · 未决定 ｜ 示例接受、示例退回均不可用

**状态与操作** · 核对原版后，质量未核对且独立审查待审。第 2 段只通过质量核对，第 3 段才满足两项条件。现在可选“示例接受”或“示例退回”。已决定后锁定两项操作，换版后重新核对。

**正例与反例** · 先在待审时尝试接受，仍应为未决定。完成第 3 段后接受，再按退回不会覆盖。另开本地示例执行同样三段后退回，检查成功仍然成立。接受后换版应看不到旧决定。这里的选择不能用作项目验收。

**输入与复用** · Tab 顺读或轻点同名动作。读屏从四行定义列表和 `#subject`、`#effect` 读取对象与范围，再由唯一状态区确认结果。减弱动效下立即锁定。IR-03、IR-20、IR-22 关联焦点、终态与确认，CTL-SEM-01、CTL-SEM-03 对照禁用和说明关系。使用 `--amber`、`--h-filter`、`--sp-4`。[源码](../tools/control-contract/reference/interaction-lab/patterns/review.mjs)见 `renderReplay`、`accept`、`return` 和 `#decision`。证据 `AE05-10` · `failed / pending / quality / reviewed / accepted / rejected / cleared`。
