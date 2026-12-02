"""Render the repository README in Chromium with pinned GitHub Markdown CSS.

Install tools/surface/requirements.txt and `python3 -m playwright install chromium`.
Install `npm install --prefix <temp-dir> --no-save github-markdown-css@5.9.0` and
give --css the path to its github-markdown.css. The one functional version badge
can be supplied with --badge-svg for an offline replay of the captured SVG.
"""

import argparse
import hashlib
import json
import re
from importlib.metadata import version
from pathlib import Path
from urllib.parse import urlparse

from markdown_it import MarkdownIt
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
CSS_VERSION = "5.9.0"


def document(readme, css):
    markdown = MarkdownIt("commonmark", {"html": True}).enable("table")
    tokens = markdown.parse(readme)
    for token, inline in zip(tokens, tokens[1:]):
        if token.type == "heading_open":
            slug = re.sub(r"[^\w\- ]", "", inline.content.lower()).replace(" ", "-")
            token.attrSet("id", slug)
    html = markdown.renderer.render(tokens, markdown.options, {})
    return f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tight Surface README preview</title>
<style>{css}
body {{ margin: 0; }}
.markdown-body {{ box-sizing: border-box; max-width: 980px; margin: 0 auto; padding: 32px; }}
@media (max-width: 767px) {{ .markdown-body {{ padding: 16px; }} }}
</style></head><body><article class="markdown-body">{html}</article></body></html>"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--css", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--badge-svg", type=Path)
    args = parser.parse_args()
    css_package = json.loads(args.css.with_name("package.json").read_text(encoding="utf-8"))
    if (css_package.get("name"), css_package.get("version"), args.css.name) != (
        "github-markdown-css", CSS_VERSION, "github-markdown.css"
    ):
        parser.error(f"--css must point to github-markdown.css from github-markdown-css {CSS_VERSION}")

    readme = (ROOT / "README.md").read_bytes()
    css = args.css.read_bytes()
    html = document(readme.decode("utf-8"), css.decode("utf-8"))
    args.out.mkdir(parents=True, exist_ok=True)
    print(f"README SHA-256 {hashlib.sha256(readme).hexdigest()}")
    print(f"github-markdown-css {CSS_VERSION} SHA-256 {hashlib.sha256(css).hexdigest()}")
    if args.badge_svg:
        print(f"Offline version badge SHA-256 {hashlib.sha256(args.badge_svg.read_bytes()).hexdigest()}")

    def route_image(route):
        host = urlparse(route.request.url).hostname
        if route.request.resource_type == "image" and host == "img.shields.io":
            if args.badge_svg:
                route.fulfill(path=args.badge_svg, content_type="image/svg+xml")
            else:
                route.continue_()
        else:
            route.abort()

    failures = 0
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        print(f"Chromium {browser.version} · Playwright {version('playwright')} · markdown-it-py {version('markdown-it-py')}")
        for theme in ("light", "dark"):
            for width in (880, 390):
                page = browser.new_page(viewport={"width": width, "height": 860}, color_scheme=theme)
                page.route("**/*", route_image)
                page.set_content(html, wait_until="load")
                report = page.evaluate("""() => ({
                    viewport: innerWidth,
                    documentWidth: document.documentElement.scrollWidth,
                    colorScheme: getComputedStyle(document.querySelector('article')).colorScheme,
                    background: getComputedStyle(document.querySelector('article')).backgroundColor,
                    heading: document.querySelector('h1')?.textContent,
                    tables: Array.from(document.querySelectorAll('table'), table =>
                        ({width: table.clientWidth, contentWidth: table.scrollWidth})),
                    images: Array.from(document.images, image =>
                        ({src: image.src, alt: image.alt, width: image.naturalWidth})),
                })""")
                ok = (
                    report["documentWidth"] == width and report["colorScheme"] == theme
                    and report["heading"] == "Tight Surface" and report["tables"]
                    and len(report["images"]) == 1 and report["images"][0]["width"] > 0
                )
                failures += not ok
                page.screenshot(path=args.out / f"readme-{theme}-{width}.png", full_page=True)
                print(f"{'PASS' if ok else 'FAIL'} {theme} {width} {json.dumps(report, ensure_ascii=False)}")
                page.close()
        browser.close()
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
