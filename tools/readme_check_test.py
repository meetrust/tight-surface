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
print("README CLI regression passed")
