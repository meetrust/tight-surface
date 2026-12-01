# Surface Gap 候选 P1 加固记录

基线为 Tight Surface PR #3 的 `ab5b4a80e4828572920c2c598c014f7a0bf517b3`。接续分支为 `codex/surface-gap-hardening-p1`。共享引擎规则集和夹具集升为 2，schema 保持 1。v2.8.0 仍处于候选阶段。 [基线 PR](https://github.com/meetrust/tight-surface/pull/3)

## 已落实的契约

| 范围 | 修复与兼容性 |
| --- | --- |
| Portal 与嵌套作用域 | 默认 `main` 纳入同一文档中挂载在主区外的可见原生及 ARIA 对话框。自定义根继续使用其 DOM 边界。每个嵌套域沿实际 DOM 所有权扫描一次，域之间各自检查。 |
| Required | 按一次完整扫描核对每个选择器和每个匹配实例，隐藏、排除和未分类实例分别报错。子域使用相同的全局核对结果，告警可定位到具体遗漏节点。 |
| 声明间距 | 容器目标值按直接布局子项和实测行列检查。声明只有测到同一个表面对的实际间隔时才承担该间隔的判定，其他包装内的表面对继续接受几何检查。行、列下限按配对关系分别判定，保留目标 24px 接受 23–25px 的候选约定。声明通过后仍检查可聚焦表面的实际安全间距。 |
| 重复组 | 显式组使用真实 DOM 父节点和类型。页面一级中，分别位于两个包装内的表面按独立组判定。状态 class 和原生 `ul/ol` 兼容路径沿用候选行为。 |
| Attached、控件与裁剪 | 按实际轴的迎面边框限制作接缝。控件列表排除直接行，扫描根本身为控件列表时仍检查焦点距离。分隔文字和替换元素按可见片段判定，带 `transform` 或布局、绘制 containment 的固定定位包含块参与裁剪。 |
| 契约完整性 | 夹具 ID 与 Golden 键一一对应，检查重复 JSON 键，并比对运行时、夹具和 Manifest 中的版本及四份文件哈希。 |

## 真实 Red / Green

- 原候选与修复后的两份隔离副本使用同一个 `fixtures.json`（SHA-256 `ae66b5db9b0cba7f03484bd77debd8f2c9ec371bd89b42c2e6bf454f5b8f32f8`）。运行 `python3 tools/surface_contract_test.py --write-golden` 隔离比较手写期望。原候选 126/148，22 个断言失败，退出 1。修复后 148/148，退出 0。Golden 只接收通过手写断言的输出，先对照旧记录，再生成 Manifest。旧 117 项中只有两个控件列表夹具的内嵌按钮排除原因由 `control-row` 变为 `control`。 [Red](evidence/surface-gap-hardening-p1/red.log) · [横向声明焦点 Red](evidence/surface-gap-hardening-p1/focus-red.log) · [Green](evidence/surface-gap-hardening-p1/handwritten-green.log)
- 工具链为 macOS arm64、Node.js 24.4.1、Python 3.13.3、Playwright 1.58.0、Chromium 145.0.7632.6。带已安装仓库依赖执行 `npm run check`，退出 0。151 个 CSS 类无 Tailwind 冲突，29 个预览在双主题、三种宽度下 0 问题，页面适配器检查通过，README 0 错误、0 警告。 [完整工程日志](evidence/surface-gap-hardening-p1/npm-run-check.log) · [Required 和 Portal 定位](evidence/surface-gap-hardening-p1/required-and-portal-adapter.log)
- 使用 `node --input-type=module` 和本机 Node Playwright 启动 WebKit 27.2，独立加载 Tight Surface 同一份引擎、夹具及 Golden。148 个页面的标准化结果、58 条阈值和 10 条颜色均通过。 [WebKit 日志](evidence/surface-gap-hardening-p1/webkit-contract.log)
- `python3 -B docs/evidence/surface-gap-hardening-p1/integrity-probe.py <检出目录> --compact` 在隔离副本运行门禁变异测试。原候选只满足 4/13 项预期，修复后满足 13/13。 [变异 Red](evidence/surface-gap-hardening-p1/integrity-red.log) · [变异 Green](evidence/surface-gap-hardening-p1/integrity-green.log)
- 根 README 去除检查命令旁易失效的夹具数量。使用 `github-markdown-css` 5.9.0 完成浅色、深色 × 880px、390px 四种本地目视检查。无页面级横溢，390px 的配套统计表仍有既有的内部横滚。 [预览测量](evidence/surface-gap-hardening-p1/readme-preview.log) · [浅色 880px](evidence/surface-gap-hardening-p1/light-880-usage.png) · [深色 880px](evidence/surface-gap-hardening-p1/dark-880-usage.png) · [浅色 390px](evidence/surface-gap-hardening-p1/light-390-usage.png) · [深色 390px](evidence/surface-gap-hardening-p1/dark-390-usage.png)

## 待维护者批准

| 事项 | 待决定的规则 |
| --- | --- |
| 声明与下限 | 声明目标容差和语义下限是否同时约束实测值。现有 `sp-5` 声明容许 23–25px，普通纵向配对仍使用 23.9px 下限。还需决定声明目标是否约束间接后代，以及并排的嵌套表面是否始终采用 `sp-2` 下限。 |
| Portal 与 Required 选项 | 是否将自定义根或主区外的非对话框 `data-ts-scope` 纳入自动发现。可选、隐藏和按状态条件成立的 Required 需求，以及数量上限与最少命中数，需要另定接口。 |
| 重复组及焦点 | 是否增加显式透明包装声明，或限制一个原生 `li` 中可归入组的表面数量。控件列表的实际子控件焦点位置、焦点环裁剪与成功的纯控件扫描状态需要单独确定。 |
| Attached 与裁剪 | 0–1px 正间隙是否仍作合法接缝，是否要求可见迎面边框和更强的投影约束。其他固定定位包含块条件及顶层元素裁剪仍需专项边界验证。 |
| 覆盖与输出 | 是否在 Golden 增加原始覆盖字段，以及 `review`、`not-applicable` 的严格 CLI 门禁语义。 |
| 发布与消费方 | D-01 至 D-14 的候选取舍仍待维护者批准。LoopLab 产品接入及动态状态回归、候选徽章标识和 Artifact/Skill 的正式同步列入后续独立验收。 |
