# 控件语义和名称证据

Control Contract `1.0.0-rc.1` 以具体控件、作用域、主题、输入环境和当前渲染状态为证据单位。

| 规则 | 当前候选的判定 | 依据 |
| --- | --- | --- |
| `CTL-SEM-01` | 作用域内可定位的可见控件暴露声明的角色和名称。对同一控件检查声明的当前状态及可取得的暴露值。 | [WCAG 2.2 4.1.2，A级](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value) |
| `CTL-SEM-02` | 实际可访问名称包含可见的完整标签。图形按钮仍须有名称，对没有语言文字标签的图形按钮记录 `N/A`。 | [WCAG 2.2 2.5.3，A级](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name) |
| `CTL-SEM-03` | 核验 `aria-labelledby`、`aria-describedby` 的 ID 顺序、实际关系和声明的描述。直接引用的隐藏辅助文本可合法参与计算。 | [Accessible Name and Description Computation 1.1 Recommendation](https://www.w3.org/TR/accname-1.1/) · [1.2 Working Draft](https://www.w3.org/TR/accname-1.2/) |

## 原始观测

Chromium 以 CDP 的 DOM 节点身份匹配原生 AX 节点，保存浏览器名称、角色、描述、值、状态及名称来源。Chromium 和 WebKit 均保存 Playwright `locator.ariaSnapshotJSON()` 的结果，用精确角色定位器和原始控件定位器取交集以排除被错误选中的外层 shell。锁定的 axe-core 4.14.0 使用其 AccName 文本算法额外计算控件名称。WebKit 的 Playwright 快照是 Playwright 对渲染文档的语义快照，当前驱动未读取 macOS 原生 AX。WebKit 的描述对照限于通过 `aria-describedby` 的文本引用和 `aria-description`。证据中保留各来源和字段，且可区分 AX、Playwright、浏览器当前原生表单状态与 ARIA 属性。缺少原生或快照对照的自定义正状态保持 `NOT_TESTED`。原生 Select 的选项可见标签和 HTML 提交值分开记录。需要从可访问性快照取值的断言缺少实际值时返回 `NOT_TESTED`。 [Playwright ARIA 快照 API](https://playwright.dev/docs/api/class-locator#locator-aria-snapshot-json)

Control 逐字加载已验收 Content `tools/content/browser/visibility.js`，复用其 Range、裁剪、隐藏、不支持状态和覆盖采样。Control 消费这些测量事实检查语义，字段标签完整性仍由 Content 裁决。显式标签选择器命中控件或关联标签的一段时，检测使用该完整控件或关联标签的可见文字。当前自动比较使用 NFC、大小写归一化、空白折叠和列明的标点分隔。对有词边界的文字，按完整连续词段匹配，对没有分隔空格的 CJK 文本按原序列匹配。公式模式保留运算符，`11×3=33` 不与 `11*3=33` 等同。规范允许的前缀或后缀保留在原始可访问名称中。对缩写、语义相关括号、生成文字、图像中的文字、复杂标签顺序或未经支持的绘制情形使用当前证据界限和人工复核。 [W3C Label in Name Understanding](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name) · [ACT 2ee8b8 提议规则及适用性](https://www.w3.org/WAI/standards-guidelines/act/rules/2ee8b8/proposed/)

控件自身呈现可见文字并显式选择外部关联标签时，分别测量两处文字。可访问名称必须同时包含控件的实际文案和声明的标签。只在外部提供可见文字的控件仍按该真实标签验证。

## LoopLab LL-W01 与 LL-T01 回归

负例取自 TS-P01 Chromium 和 WebKit 关卡的独立观测。相应原件为 `TS-P01-review-core.zip` 中的 `evidence/web/looplab/targeted/{chromium,webkit}/step-names-checkpoint.json`。保留第一个按钮的 `Q01`、`aria-current="step"` 与实际名称 `第 1 题：因果掩码，未作答`。正例在计算名称前加上 `Q01`。两者同时用明确规则 `label-content-name-mismatch`、历史标签组与增加 `wcag21a` 的对照标签组执行 axe。旧标签组取自已批准 LoopLab 基线的 `apps/web/tests/e2e/a11y.spec.ts`，包含 `wcag2a`、`wcag2aa`、`wcag21aa`、`wcag22aa`、`best-practice`。原始结果保留规则分类、标签及命中节点。 [axe-core 4.14 规则参考](https://dequeuniversity.com/rules/axe/4.14/label-content-name-mismatch)

适用范围包含符号图标、有效和缺失的关联、合法自引用、隐藏辅助文本、Unicode、当前状态、误隐藏、错误禁用以及裁剪或遮盖导致的待证例。真实语音控制、完整读屏流程、辅助技术状态变更通知、实体 Safari 或其他终端平台的辅助技术适配均标记 `NOT_TESTED`。固定的压力场景仅展示候选检测能捕获观察到的缺陷，LoopLab 产品缺陷留待经批准的产品整改。
