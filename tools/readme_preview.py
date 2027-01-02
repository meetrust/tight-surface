"""Render the repository README in Chromium with pinned GitHub Markdown CSS.

Install tools/surface/requirements.txt and `python3 -m playwright install chromium`.
Install `npm install --prefix <temp-dir> --no-save github-markdown-css@5.9.0` and
give --css the path to its github-markdown.css. Supply --badge-svg to replay
the exact npm badge offline. All other images come from the repository.
"""

import argparse
import hashlib
import json
import re
import sys
from importlib.metadata import version
from pathlib import Path
from urllib.parse import urljoin
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from readme_check import BADGES, DEMO, HOME_IMAGES, MD, NPM_ALT, NPM_BADGE, NPM_VERSION

CSS_VERSION = "5.9.0"


def document(readme, css):
    tokens = MD.parse(readme)
    for token, inline in zip(tokens, tokens[1:]):
        if token.type == "heading_open":
            slug = re.sub(r"[^\w\- ]", "", inline.content.lower()).replace(" ", "-")
            token.attrSet("id", slug)
    html = MD.renderer.render(tokens, MD.options, {})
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

    origin = "http://127.0.0.1/"
    images = {urljoin(origin, name): (ROOT / name).read_bytes() for name in HOME_IMAGES if name != NPM_BADGE}
    if args.badge_svg:
        images[NPM_BADGE] = args.badge_svg.read_bytes()
        try:
            label = ElementTree.fromstring(images[NPM_BADGE]).get("aria-label")
        except ElementTree.ParseError as exc:
            parser.error(f"invalid --badge-svg: {exc}")
        if label != f"npm: v{NPM_VERSION}":
            parser.error(f"--badge-svg must show {NPM_ALT}")
        print(f"Offline npm badge SHA-256 {hashlib.sha256(images[NPM_BADGE]).hexdigest()}")

    def route_image(route):
        url = route.request.url
        if url == origin:
            route.fulfill(body=html, content_type="text/html; charset=utf-8")
        elif url in images:
            mime = "image/gif" if url == urljoin(origin, DEMO) else "image/svg+xml"
            route.fulfill(body=images[url], content_type=mime)
        elif url == NPM_BADGE and not args.badge_svg:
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
                responses = {}
                page.on("response", lambda response: responses.update({response.url: response}))
                page.route("**/*", route_image)
                page.goto(origin)
                report = page.evaluate("""async () => ({
                    viewport: innerWidth,
                    documentWidth: document.documentElement.scrollWidth,
                    colorScheme: getComputedStyle(document.querySelector('article')).colorScheme,
                    background: getComputedStyle(document.querySelector('article')).backgroundColor,
                    heading: document.querySelector('h1')?.textContent,
                    tableBottom: document.querySelector('table')?.getBoundingClientRect().bottom,
                    overviewTop: document.querySelector('h2')?.getBoundingClientRect().top,
                    tables: Array.from(document.querySelectorAll('table'), table =>
                        ({width: table.clientWidth, contentWidth: table.scrollWidth})),
                    images: await Promise.all(Array.from(document.images, async image => {
                        const decoded = await image.decode().then(() => true, () => false);
                        const {x, y, width, height} = image.getBoundingClientRect();
                        return {src: image.currentSrc, alt: image.alt, width: image.naturalWidth,
                            decoded, box: {x, y, width, height}, title: !!image.closest('div[align=center]'),
                            href: image.closest('a')?.getAttribute('href') ?? null};
                    })),
                })""")
                actual = report["images"]
                for image in actual:
                    response = responses.get(image["src"])
                    data = response.body() if response and response.ok else b""
                    image.update(bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
                    if image["src"] in images:
                        image["matched"] = data == images[image["src"]]
                ok = (
                    report["documentWidth"] == width and report["colorScheme"] == theme
                    and report["heading"] == "Tight Surface" and report["tables"]
                    and [img["src"] for img in actual] == [urljoin(origin, name) for name in HOME_IMAGES]
                    and all(img["bytes"] and img["decoded"] and img["alt"].strip() and img["width"] > 0
                            and (name != NPM_BADGE or img["alt"] == NPM_ALT)
                            and (img.get("matched") or (name == NPM_BADGE and not args.badge_svg))
                            and img["box"]["height"] > 0 and img["title"] == (name != DEMO)
                            and img["href"] == BADGES.get(name) for img, name in zip(actual, HOME_IMAGES))
                    and len({img["box"]["y"] for img in actual[1:4]}) == 1
                    and report.get("overviewTop", 0) > actual[-1]["box"]["y"] > report["tableBottom"]
                )
                failures += not ok
                page.screenshot(path=args.out / f"readme-{theme}-{width}.png", full_page=True)
                print(f"{'PASS' if ok else 'FAIL'} {theme} {width} {json.dumps(report, ensure_ascii=False)}")
                page.close()
        browser.close()
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
