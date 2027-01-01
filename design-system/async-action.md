# 异步操作与四种 Loader

按 [运行说明](../tools/control-contract/reference/interaction-lab/README.md#异步操作与四种-loader) 打开“请求耗时对比”。先用默认示例生成报告，切换加载图形，取消后重试。再把两组改成 `1 2` 和 `3 4`。应读到均值 1.50 和 3.50 毫秒，6 种等量分组中有 2 种达到原差值，比例为 33.33%。成功只表示本页生成了 Markdown。

## 接入

沿用 [页面骨架](../tools/control-contract/reference/interaction-lab/async/index.html) 的 `main`、控件 ID、唯一状态区、暂停图标和样式。脚本放在示例同级，按 [入口](../tools/control-contract/reference/interaction-lab/async/entry.mjs) 选择一种绑定。默认使用 Native DOM，React 另需一个空的 `#report-react` 挂载点。

```js
import '../../theme.mjs';
import { createAction } from './action.mjs';
import { runReport } from './source.mjs';
import { bindReport } from './view.mjs';

const action = createAction(runReport);
const root = document.querySelector('main');
const mount = new URLSearchParams(location.search).get('adapter') === 'react'
  ? (await import('./react.jsx')).mountReport
  : bindReport;
const release = mount(root, action);
```

一个操作目标持有一个 `action`。卸载调用 `release()`，重挂用同一实例再调用 `mount(root, action)`。[React 入口](../tools/control-contract/reference/interaction-lab/async/react.jsx) 用 `useLayoutEffect` 安装和清理[同一视图](../tools/control-contract/reference/interaction-lab/async/view.mjs)。示例按单页单实例设计。移植到多目标页面时要隔离控件 ID、引用和 React 挂载点，共用一个全页暂停入口。

[本地状态源](../tools/control-contract/reference/interaction-lab/async/source.mjs) 每次尝试启动一个 [Worker](../tools/control-contract/reference/interaction-lab/async/report.worker.mjs)。[计算器](../tools/control-contract/reference/interaction-lab/async/report.mjs) 按记录位置区分相同数值，枚举从两组合并的记录中选出一半的所有方式，比较均值之差的绝对值。分子包含相等情形。用整数和比较，显示时才舍入。默认每组 16 条，共 601080390 种分组。进度为已检查数占总数的整数百分比，批次间让出执行权以接收取消。短任务直接交结果。

## 事件与六态

[操作控制器](../tools/control-contract/reference/interaction-lab/async/action.mjs) 遵循 [Async Action](interaction.md#async-action)。业务载荷是提交瞬间的 `{ a, b }` 字符串副本。切主题和图形都不改载荷。上次成功的报告保留到新结果到达或显式重置，正文以 `textContent` 呈现，归属说明区分当前输入、修改前输入与上次成功。

| 状态 | 谁确认，下一步怎么做 |
| --- | --- |
| Idle | 无活动提交。`submit(input)` 建立新的 `operation` 和 `attempt`。存在未决身份时只允许 `query()`。 |
| Pending | 应用已受理首次提交，或状态源已受理本次尝试。等待受理时不编百分比。重复激活不再提交。`cancel()` 只发送请求。 |
| Success | 状态源已生成本次报告。立即显示内容，允许新操作。 |
| Error | 明确拒绝或执行失败。显示原因，键盘可修正输入后重试。 |
| Cancelled | 状态源确认取消。若完成先到，展示实际结果。 |
| Retrying | `retry(input)` 保留逻辑操作、更换尝试，等待受理。受理转 Pending，拒绝转 Error，先来的权威终态直接生效。 |

终态可 `reset()`，清报告并保留输入。显式 `replace(input)` 把视图交给新操作，不替旧任务确认取消。回执缺失时，示例在 2 秒后查快照，再过 2 秒仍未确认则退到 Idle，停止忙碌，保留身份和“查询结果”。查到权威状态才重新关联。未决只是一条视图说明。

替换业务时，实现 `start({ operation, attempt, input })`，同步返回带 `read()`、`subscribe(listener)`、`cancel()` 的尝试句柄。订阅返回释放函数。`read()` 取当前权威快照，尚无回执可返回 `undefined`。事件含相同的操作与尝试 ID、递增整数 `version` 和 `state`。Pending 可带 `progress`（0–100），Success 提供 `markdown`，Error 提供可恢复的 `error`。丢弃旧身份、旧版与重复版，顺序不可比较时重读快照。示例身份和快照只在当前文档内有效，跨刷新或接远端需使用业务端的持久任务 ID、幂等与查询能力。

## 选择反馈

| 标识 | 适用 | 避免 |
| --- | --- | --- |
| IR-02 Press Feedback | [原生激活](../tools/control-contract/reference/interaction-lab/async/press.mjs)共用 click。按下只显示内描边，拖出和接管即撤销 | 在 down、keydown 和 click 分别提交 |
| IR-13 Action Feedback Icons | 已确认的勾、叉配文字，复用 [StatusRing](components/StatusRing/README.md) 语义 | 发出请求就画勾，图标再播报一次 |
| IR-14 Progress Icons | 等待和执行显示所选图形，已知值同步到 [TaskRow](components/TaskRow/README.md) 式进度条、文字和可访问描述 | 用循环次数猜进度，未知值写成 0% |
| IR-20 State Transition | 按当前身份与版本提交状态 | 把超时、卸载或取消请求当成终态 |
| IR-21 Loading Transition | 原位显示忙碌，保留有用结果，操作入口和焦点稳定 | 遮住旧内容，等待动画播完才交结果 |
| IR-22 Action Confirmation | 一处独立的 `role="status"` 确认结果，保留修正、重试入口 | 用颜色代替文字，或把通知放入忙碌区 |

[图形与样式](../tools/control-contract/reference/interaction-lab/async/report.css) 使用 `--icon-lg`、`--icon-md`、`--amber`、`--good`、`--bad`。悬停用 `--dur` 和 `--ease`。循环共用 `--dur-loop`。切换原生单选项只替换装饰图形。

| 选择值与名称 | 适用与静态画面 | 避免 |
| --- | --- | --- |
| L14 Conic Eclipse · 蚀环 | 紧凑等待，线性旋转的锥形渐变，静态保留缺口 | 把缺口长度读成余量 |
| L15 Orbital Calligraphy · 轨迹 | 持续计算，线性移动的 SVG 描边，静态保留连续轨迹 | 用滤镜模糊小尺寸曲线 |
| L24 Mechanical Iris · 光圈 | 处理中的反馈，六片几何叶片以 `--ease` 开合，静态保留中心孔 | 闪烁或合成实心圆 |
| L12 Voxel Assembly Line · 组装 | 合并或生成，三块沿不同方向移动，使用 `--sp-1`、`--ease` 和 `--stagger`，静态显示组合体 | 将三块解释为三个业务阶段 |

沿用 [PauseMotion](components/PauseMotion/README.md) 的 `data-motion-pause`、`html[data-motion="paused"]`、`ts:motion` 和 `data-loop`。暂停、文档后台、离屏或宿主隐藏时停循环。Reduced Motion 立即静态显示并隐藏暂停按钮，退出后尊重原暂停选择。结束、替换或卸载移除旧循环。无脚本时保留只读数据和说明，隐藏操作入口。

## 验收

- 运行说明中的 Node 用例验证事件顺序和计数，Playwright 回归在三引擎、两个入口检查拖出、键盘、取消、重试、错误修正与结果。手动补触屏轻点和滚动接管，检查下一次有效激活只提交一次。
- 分别试四种图形。生成中暂停、切后台、切换减弱动效，确认数值来自实际计算，终态及时出现，回来没有过期循环。失败和取消都能从键盘恢复。
- 按 [QA](qa.md) 复核双主题、窄屏、缩放、强制色、静态降级和可见焦点。核对未知值省略 `aria-valuenow`，已知值与单位一致，图形退出可访问性树，每个尝试的终态只更新一次通知。自动化无法代替真实读屏验证。

**可复用的 Agent 提示词**

> 参照异步报告示例，给指定操作接入当前业务状态源。保留操作和尝试身份、未决查询、确认取消、可纠错重试及上次有用结果。任选一种 Loader，保持原生激活和单一状态通知。用实际输入核对报告归属，在暂停、后台、减弱动效与无脚本时验证降级。列明已测路径和未测边界。
