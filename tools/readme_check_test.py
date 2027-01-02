"""CLI regression for README links, pictures and title navigation."""
from pathlib import Path
import subprocess
import sys
import tempfile


def check(text, error=None):
    readme.write_text(text, encoding="utf-8")
    result = subprocess.run([sys.executable, "-IB", checker, readme], capture_output=True, text=True)
    assert result.returncode == int(error is not None), (text, result.stdout, result.stderr)
    if error:
        assert error in result.stdout, result.stdout


checker = Path(__file__).with_name("readme_check.py").resolve()
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    readme = root / "README.md"
    (root / "说明 页.md").write_text('# 说明\n\n<a name="old"></a>\n', encoding="utf-8")
    (root / "cover.svg").touch()
    check("# 示例\n\n![内容配图][cover]\n\n[cover]: ./cover.svg\n", "image is not a badge")
    check("# 示例\n\n[文件](./missing.md)\n", "missing.md")
    check('# 示例\n\n<a href="./lost.md">文件</a>\n', "lost.md")
    check("# 示例\n\n[文件](说明%20页.md#不存在)\n", "broken anchor")
    check("# 示例\n\n" + " · ".join(["[首页](#示例)"] * 6), "navigation")
    badge = "https://img.shields.io/badge/docs-open-ffb347?style=flat-square&labelColor=111723"
    check(f'# 示例\n\n<img src="{badge}">', "alt")
    check("# 汉\u00a0字\n", "space between CJK")
    check(f"""# 示例

[![文档][badge]](说明%20页.md#old)
[文档](说明%20页.md#%E8%AF%B4%E6%98%8E) · [本页](#示例)

[badge]: {badge}

`![内容配图](./cover.svg)` 和 `[文件](missing.md)`

~~~md
# 标题
![内容配图][cover]
[cover]: ./cover.svg
~~~
""")
    check("# 示例\n\n![配图](cover.svg)", "image is not a badge")
    check("# 示范\n\n## Overview\n\nOnly English text.", "H2 must")
    check("# 示例\n\n## 说明 · Notes\n\n仅有中文。", "not bilingual")
    check("# 示例\n\n" + " ".join([f"![文档]({badge})"] * 4), "three functional badges")
    check("# 示例\n\n![日隙](site/public/favicon.svg)", "image is not a badge")

    # Exercise the repository-only rules in a disposable copy of the CLI.
    (root / "tools").mkdir()
    local = root / "tools/readme_check.py"
    local.write_bytes(checker.read_bytes())
    checker = local
    (root / "package.json").write_text('{"name":"tight-surface"}', encoding="utf-8")
    mark = "![日隙](site/public/favicon.svg)"
    npm = "[![npm v3.0.1](https://img.shields.io/badge/npm-v3.0.1-ffb347?style=flat-square&labelColor=111723)](https://www.npmjs.com/package/@meetrust/tight-surface)"
    code = "[![代码 MIT](docs/readme-contract/assets/code-mit.svg)](LICENSE)"
    docs = "[![文档 CC BY 4.0](docs/readme-contract/assets/docs-cc-by-4.0.svg)](LICENSE-DOCS.md)"
    demo = "![标尺](docs/readme-contract/assets/surface-gap.gif)"
    for name in ("LICENSE", "LICENSE-DOCS.md", "site/public/favicon.svg",
                 "docs/readme-contract/assets/code-mit.svg", "docs/readme-contract/assets/docs-cc-by-4.0.svg",
                 "docs/readme-contract/assets/surface-gap.gif"):
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).touch()
    home = f"""<div align="center">

{mark}

# Tight Surface

{npm} {code} {docs}

</div>

| 任务 Task | 入口 Start |
|---|---|
| 周报 | Report |

<sub>读表说明<br>Read the table</sub>

{demo}

## 概览 · Overview

周报示例<br>Weekly report
"""
    check(home)
    check(home.replace(npm, "[![源码版本 v2.8.0](https://img.shields.io/badge/source-v2.8.0-ffb347?style=flat-square&labelColor=111723)](package.json)"), "npm/code/docs")
    for stale in ("3.0.0", "2.8.0"):
        check(home.replace("npm-v3.0.1", f"npm-v{stale}"), "npm/code/docs")
        check(home.replace("npm v3.0.1", f"npm v{stale}"), "npm badge alt")
    check(home.replace("https://www.npmjs.com/package/@meetrust/tight-surface", "package.json"), "badge must link to https://www.npmjs.com/")
    check(home.replace(f"{npm} {code}", f"{code} {npm}"), "npm/code/docs")
    check(home.replace("](LICENSE)", "](LICENSE-DOCS.md)"), "badge must link to LICENSE")
    check(home.replace(docs, docs.replace("文档 CC BY 4.0", "")), "alt")
    check(home.replace(code, "\n" + code), "three functional badges")
    check(home.replace(mark, ""), "expected one mark")
    check(home.replace(mark, "").replace("周报示例", mark), "in the title")
    check(home.replace(demo, "").replace("</div>", demo + "\n\n</div>"), "after the task table")
    check(home.replace(demo, demo + "\n\n" + demo), "one demo")
    check(home.replace(demo, "![配图](cover.svg)"), "image is not a badge")
    (root / "docs/readme-contract/assets/surface-gap.gif").unlink()
    check(home, "missing image")
print("README CLI regression passed")
