# 图标 · Icons

页面默认只用 Lucide 1.71.0。先让文字说明动作或结果，再用图形帮助识别。需要动效时，先确认静态图标配合文字还缺少什么信息。

## 接入与映射 · Usage and registry

Use the local sprite or the pinned React components. The same key has the same meaning in both. Keep the action on the button and hide decorative artwork from assistive technology.

### 两种接入方式

- **静态页面、离线 Artifact** 从[本地精灵图](../../icons/sprite.svg)复制所需的 `<symbol>`，放在 `<body>` 开头同一个隐藏的内联 `<svg>` 中。保留 `<!-- @license lucide-static v1.71.0 - ISC -->` 和完整许可。用 `.i` 提供描边。无需 CDN。
- **React** 固定 `lucide-react@1.71.0`。按名引入组件，沿用 [Kumo 示例](../../kumo/demo/src/main.tsx)的 `<LucideProvider className="i">` 和场景样式。CSS 可覆盖尺寸属性。保留描边 2，不启用 `nonScalingStroke` 或旧名 `absoluteStrokeWidth`。装饰图标显式隐藏。

以下是同一个“暂停动画”按钮里的内容。沿用按钮的原生激活和已有处理函数。

```html
<svg class="i" aria-hidden="true"><use href="#i-pause"/></svg>
<span>暂停动画</span>
```

```jsx
<><Pause aria-hidden="true" /><span>暂停动画</span></>
```

### 命名

清单中的 `id` 是本地语义键。新图形从同版 `lucide-static` 取同名 `symbol`，加 `i-` 前缀并同步登记。两个连线图例沿用本地裁剪与变体，React 也用内联精灵图，不能直接换成 `MoveRight`。

### 清单

[组件预览](preview.html)展示其中 12 项。下拉箭头和帮助图标见 Control 的[原生实现](../../../tools/control-contract/reference/native.mjs)和 [React 实现](../../../tools/control-contract/reference/react-reference.jsx)。两边各用 16px，图标不单独获得焦点。

| id | lucide-react | 用途和静态表达 |
|---|---|---|
| `i-play` | `Play` | 视频入口，或暂停后提示“继续动画” |
| `i-pause` | `Pause` | 允许播放时提示“暂停动画” |
| `i-code` | `Code` | 代码仓库链接 |
| `i-arrow-up-right` | `ArrowUpRight` | 外链 |
| `i-arrow-up` | `ArrowUp` | 回到顶部 |
| `i-menu` | `Menu` | 打开目录 |
| `i-chevron-right` | `ChevronRight` | 折叠时向右，展开时向下。无过渡时直接到位 |
| `i-chevron-down` | `ChevronDown` | 选择器的下拉提示。展开状态由控件表达 |
| `i-info` | `Info` | 筛选帮助。按钮名称为 `Filter help` |
| `i-check` | `Check` | 建议或已确认成功 |
| `i-x` | `X` | 误区或已确认失败 |
| `i-download` | `Download` | 导出或下载入口 |
| `i-move-right` | 本地 SVG | 必经前置。`MoveRight` 的 `viewBox` 裁成 24×16 |
| `i-move-right-dashed` | 本地 SVG | 推荐或可选。仅将上一项的箭杆改为虚线 |

## 状态与动效 · State and motion

Show the next available action. A hover effect cannot confirm a state change. Keep the label, focus and final state usable when motion is reduced or artwork fails to load.

### 暂停与继续

[PauseMotion](../PauseMotion/preview.html) 和[报告示例](../../../tools/control-contract/reference/interaction-lab/async/index.html)都从 `html.dataset.motion` 读取页面偏好。报告的 Native DOM 与 React 入口共用[同一段逻辑](../../../tools/control-contract/reference/interaction-lab/async/view.mjs)。

- 允许播放时显示 `i-pause` 和“暂停动画”。按 Enter、空格或点按一次后，页面设置 `data-motion="paused"`，按钮同步变为 `i-play` 和“继续动画”。再次激活会移除该属性，恢复原提示。每次切换通过 `ts:motion` 通知脚本循环。暂停动画不取消报告任务。
- 保留同一按钮和可见名称，图形缺失时仍能操作。报告示例在系统要求减弱动效时停用动画并隐藏暂停入口。若入口持有焦点，转到日间主题按钮。解除减弱后仍尊重原暂停选择。运行中的指示器离屏或进入后台时挂起，终态或卸载时释放。
- 操作反馈只取当前尝试的真实结果。失败、取消、未知和过期响应不能显示成功。任务与工具调用沿用 [StatusRing](../StatusRing/README.md) 和[异步状态文字](../../async-action.md)。

### 何时允许动态图标

仅当动效能解释真实变化、能随状态反向或停止，并通过许可、按需加载、双入口和可访问性验证，才可逐项批准。按[动效规范](../../motion.md)复用 `--dur` 和 `--ease`。减弱动效时直接显示静态终态。禁止用悬停代替操作、用装饰循环表示进度或混入另一套运行时。

## 样式与迁移 · Styling and migration

Keep the target independent of the glyph size. Verify contrast, optical alignment and visible focus in both themes and forced colors. Preserve license notices when copying assets.

### 尺寸（按场景固定）

沿用 [Token](../../tokens.css) 和[组件样式](../bundle.css)。胶囊和紧凑操作 12px（`--icon-xs`），外链箭头、图例和卡片角标 13px（`--icon-sm`），资源链接和操作 15px（`--icon-md`），目录 16px（`--icon-menu`），回到顶部 18px（`--icon-lg`），连线图例 22×14（宽度 `--icon-edge`）。

### 规则

- 标准图形采用 24×24 网格。`.i` 宽高 `1em`、`vertical-align: -0.14em`、无填充、`currentColor`、描边 2、圆头圆角。按场景覆盖宽高，检查日夜主题及强制色下的文字、光学中心、焦点环和相邻命中。图形尺寸不能代替控件的可操作面积。
- 装饰图标加 `aria-hidden="true"`，名称由按钮文字提供。纯图标按钮要有准确的 `aria-label`。保持禁用语义，不给图形加第二个点击入口。
- 不用 emoji、字符图标或其他图标库。正文的流程箭头和带 `aria-label` 的星级可保留。仅 [Kumo 组件内部](../../kumo.md)自带的 Phosphor 例外。
- 伪元素用同一图形作 `mask`，背景取 `currentColor`。数据 URI 保留无填充、黑色描边、线宽 2、圆头圆角。误区和建议分别用 `i-x`、`i-check`，配 `--bad`、`--good` 和 `.sr-only` 文字。Markdown 中直接写“误区”“建议”。

### 从旧图标迁移

v2.3 及以前页面的旧精灵图使用 16×16 网格和 1.7–1.8px 描边。升级时一起替换精灵图和伪元素的 `mask`，再按下表更新 `href`。

| 旧 id | 新 id |
|---|---|
| `i-play`、`i-code`、`i-menu`、`i-check` | 不变（`i-play` 从实心三角变为描边） |
| `i-ext` | `i-arrow-up-right` |
| `i-up` | `i-arrow-up` |
| `i-cross` | `i-x` |
| `i-to` | `i-move-right` |
| `i-to-opt` | `i-move-right-dashed` |

### 许可

Lucide 1.71.0 使用 ISC 许可。清单中的 `arrow-up`、`arrow-up-right`、`check`、`chevron-down`、`chevron-right`、`code`、`download`、`info`、`x` 另含 Feather 的 MIT 声明。分发时保留[完整版权与许可](../../icons/LICENSE-lucide.txt)。
