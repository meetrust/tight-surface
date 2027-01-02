"""Check the homepage navigation after the Astro build, without a preview server."""
from pathlib import Path
from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[1] / "site/dist"
BASE = "http://127.0.0.1/tight-surface/"


def serve(route):
    url = route.request.url
    path = (DIST / (url.removeprefix(BASE) or "index.html")).resolve()
    if url.startswith(BASE) and path.is_relative_to(DIST) and path.is_file():
        route.fulfill(path=path)
    else:
        route.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    page.route("**/*", serve)
    page.goto(BASE)
    page.locator('button[aria-controls="drawer"]').click()
    links = page.locator("#drawer > ol a")
    assert links.count() == 8
    assert links.first.evaluate("a => a.matches('.start-link:not([aria-current])')")
    for link in links.all():
        shape = link.evaluate("""a => {
            const s = getComputedStyle(a);
            return [s.paddingInlineStart, s.paddingInlineEnd, s.borderRadius, s.height];
        }""")
        assert shape == ["12px", "12px", "8px", "40px"], (link.inner_text(), shape)
    print(f"Homepage drawer: {links.count()} links with padding and rounded corners")
    browser.close()
