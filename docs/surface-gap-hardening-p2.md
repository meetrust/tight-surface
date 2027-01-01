# Tight Surface v2.8.0 Candidate · Surface Gap P2

P2 在通过独立复验的 P1 Green 上定稿共享表面契约与发布门禁。当时的正式版本为 v2.7.0。候选来源、消费者迁移与严格 CLI 参数见[候选表面契约](../tools/surface/CANDIDATE.md)。

## 固定基准

| 基准 | Git 提交 |
| --- | --- |
| v2.7.0 | `36bda3aff99758fa5a70d9b6990b66586c2061db` |
| PR #3 原候选 | `ab5b4a80e4828572920c2c598c014f7a0bf517b3` |
| P1 Red | `853fbbfb4b561ec82edbd960ff2d49f7a8579788` |
| P1 Green | `aede01d75bea0f8f872e3e5c45102e4acefba1f3` |
| P2 Red | `e7afd49917bbab4bdd659b66d598bc7a0b432f78` |
| P2 Green | 独立验收报告中的固定提交及 Git Bundle 分支头 |

P2 Red 的父提交是 P1 Green，Red 里仅固化夹具和测试工具。Red 与 Green 的共享夹具 SHA-256 均为 `1953c9714ebe7b3d9f4a31bf77c46b97ffe6f287d53b04c03299b7be4532170a`。P1 引擎 SHA-256 为 `9ba89d2ad7ff25ee34c78d3b7cb3a5c5126bb7c11d3531e58687b3f4d1200b90`。第一轮 Chromium 真实 Red 为 161/187，26 个夹具失败，新阈值 22 个失败，退出 1。最终验收使用固定的 Playwright 浏览器版本重新执行 Red 和 Green。

## 实施决策

| 决策 | 状态与落地 |
| --- | --- |
| D-01 | 保留。重复内容双轴语义下限为 `sp-2`（8px）。 |
| D-02 | 保留。焦点实测严格大于 5px，6px 合法。 |
| D-03 | 保留显式重复组的直接父节点与稳定类型。原生兼容路径中多根 `li` 产生可定位 `review`。 |
| D-04 | 实施交集。合法目标 T 先满足 T ≥ F。实测 G 落在 `[max(T − 1, F − 0.1), T + 1]`，无 F 时仅用目标容差并独立检验适用几何。 |
| D-05 | 保留。同域非祖孙表面两轴可见交集都大于 1px 时报告二维碰撞。 |
| D-06 | 保留且纳入门禁。扫描 API 要求显式根，CLI 默认传入 `main`，找不到根或缺必要 Token 时 blocked。fallback 不能通过严格门禁。 |
| D-07 | 保留。含未分类或未解决诊断的作用域保留 review，几何失败仍有 fail 优先级。 |
| D-08 | 保留。固定高度 Token 不排除内容表面。 |
| D-09 | 实施。零或单项控件可 N/A，执行有效配对后可 pass，失败返回 fail，并记录两端实例、测量和执行规则。 |
| D-10 | 保留可见边框盒、部分与完全裁剪，raw 增加原始盒与裁剪矩形。复杂几何的范围记录在共享契约。 |
| D-11 | 保留。字面 `main` 自动发现同文档可见 Portal。其他根遵循局部边界。 |
| D-12 | 强化 Attached。直接成员通过真实邻接、明确轴、正交投影和可见迎面边框共同证明接缝。为合法组合保留 0–1px 接缝。 |
| D-13 | 实施。页面一级纵向 `sp-5`，横向无固定 Token，须满足接触、碰撞和焦点约束。重复与内部双轴 `sp-2`，控件与可聚焦表面另验实际焦点距离。 |
| D-14 | 实施。声明测量与相邻表面对须在轴、DOM 实例及实测间隔一致时合并。包装盒及裁剪差异仍走实际几何。 |

| 输出要求 | 状态与落地 |
| --- | --- |
| R-01 | Required 对每个匹配实例独立执行，记录实例、域、原因和原选择器。 |
| R-02 | 控件几何与产品键盘焦点验收分开。 |
| R-03 | 标准化 Golden 保留原格式。独立 raw 断言覆盖重复标签、Required、嵌套/Portal、可见盒与裁剪、Attached 和控件证据。 |
| R-04 | 新增严格入口，保留兼容 CLI 默认退出码和旧 JSON 字段。每个主题、宽度、作用域保留状态及原始证据。 |
| R-05 | 提供通用候选文件、哈希 Manifest 与固定来源。接入方使用候选交付包中的完整提交。 |
| R-06 | 版本标识为 v2.8.0 Candidate。npm prerelease、引擎 1.1.0、规则集 3、夹具集 3、raw schema 2、严格 CLI envelope schema 1。 |

## 历史期望与 Golden 审查

保留 P1 的 148 个夹具和顺序。历史夹具的布局、选项、来源和其他手写资料均保留。候选增加 39 个真实浏览器场景和 22 条声明数值边界。保留 P1 的 58 条纯阈值和 10 条颜色检查。

| 原有夹具 | 原行为 → 新行为 | 批准依据 |
| --- | --- | --- |
| `new-declared-24-at-23` | 声明 `sp-5` 的 23px 从 pass 变为 `surface-gap:too-close`。配对不再标记为 declared | D-04，实际距离低于 23.9px |
| `new-control-list-6` | 6px 控件行从 not-applicable 变为 pass | D-02、D-09，实际执行成功配对 |
| `takeover-control-list-root-above-five` | 根本身是控件列表，约 5.05px 的配对从 not-applicable 变为 pass | D-02、D-09，实测距离严格大于 5px |

`python3 tools/surface_history_audit.py --out historical-golden-audit.json` 逐条列出全部 148 项及旧、新字段值。Git 保留基准 Golden。`python3 tools/surface_integrity_test.py` 重新运行 P1 的 13 个完整性变异及合法对照。

## 门禁证据

| 门禁 | 对应证据 |
| --- | --- |
| G01 | 历史审查 JSON、Red/Green 夹具 SHA-256、三项批准条目 |
| G02 | 固定引擎 Red/Green、声明边界、包装和未使用轴场景 |
| G03 | 双浏览器 Attached 对照和 raw `exemptions` |
| G04 | 控件 5px/6px、空/单列表、重复标签实例、成功配对与执行规则 |
| G05 | 组合根、子域、Portal 和 Required 的实际 CLI 定位 |
| G06 | CLI 的 pass、fail、blocked、review、N/A 与主题输出及退出码 |
| G07 | 共享契约、Python 适配器、阈值、颜色与 13 个完整性变异及合法对照 |
| G08 | 29 个组件预览 × 双主题 × 1000/390/320 CSS px |
| G09 | 固定 requirements 和 Chromium/WebKit 共享运行命令 |
| G10 | README 原生检查和 light/dark × 880/390 实际渲染 |
| G11 | 固定源码、Manifest、规范、原始证据和独立校验包 |
| G12 | Git 范围审查及基础 Token 字节核对 |

独立验收材料包含每条命令、实际环境、退出码、引擎哈希与固定源码 SHA。通过实测的覆盖范围为 Playwright Chromium 与 WebKit。Safari 真机、Firefox 与真实产品键盘状态不在本轮实测范围。复杂几何仍按已公开的限制处理。
