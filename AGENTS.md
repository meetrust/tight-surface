# Tight Surface 仓内协作

开发或审阅页面、组件及 GitHub 根 README 时，先读 [tight-surface-ui](skill/SKILL.md)，按任务进入对应规范。沿用项目技术栈与既有 Token。保留用户改动，修改实现前先找调用方、反例和受影响的检查。

从仓库根执行。Python 使用 [Surface 锁定环境](tools/surface/requirements.txt)，Node 工具按所在目录的锁文件准备。

- 首页或文档入口改动运行 `python3 -IB tools/readme_check.py README.md` 和 `python3 -IB tools/skill_check.py`。改检测器再运行 `python3 -IB tools/readme_check_test.py`。
- 页面与组件按 [QA](design-system/qa.md) 检查实载和实际输入。根目录 `npm run check` 按 [package.json](package.json) 顺序运行，首个失败会中断。

交付时说明检查对象、复现步骤、修复和复验结果。分列失败、受阻、未测和需要人工确认的事项。保留原门槛，发布、分发及跨仓修改另行授权。
