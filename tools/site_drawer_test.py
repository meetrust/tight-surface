"""Check navigation and focus after the Astro build, without a preview server."""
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


def resize(page, width, height):
    page.set_viewport_size({"width": width, "height": height})
    page.evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")


def check_visible(item, focused=True):
    assert item.evaluate("""(el, focused) => {
        const r = el.getBoundingClientRect();
        const top = document.querySelector(el.closest('#drawer') ? '#drawer form' : '.nav');
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const pad = focused ? 5 : 0;
        return (!focused || document.activeElement === el) && el.contains(hit)
            && r.top >= top.getBoundingClientRect().bottom + pad && r.bottom <= innerHeight - pad
            && r.left >= pad && r.right <= innerWidth - pad;
    }""", focused), item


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
    resize(page, 568, 320)
    for link in links.all():
        page.keyboard.press("Tab")
        check_visible(link)
    resize(page, 390, 844)
    resize(page, 568, 320)
    check_visible(links.last)
    page.keyboard.press("Escape")

    resize(page, 320, 700)
    page.goto(BASE)
    for _ in range(12):
        page.keyboard.press("Tab")
        if page.locator('.cover a[href="#compare"]:focus').count():
            break
    else:
        raise AssertionError("Space ruler shortcut not reachable")
    page.keyboard.press("Enter")
    page.keyboard.press("Tab")
    switch = page.locator("#compare .switch-plate")
    check_visible(switch)
    resize(page, 700, 320)
    check_visible(switch)
    resize(page, 760, 720)
    check_visible(switch)
    resize(page, 761, 720)
    check_visible(page.locator('.plates a[aria-current][href="#compare"]'))

    resize(page, 320, 680)
    page.goto(BASE + "components/index.html")
    page.locator("#compact").check()
    trigger = page.locator("#control button")
    trigger.click()
    resize(page, 680, 320)
    check_visible(trigger)
    check_visible(page.locator("#tip:popover-open"), focused=False)
    page.keyboard.press("Escape")
    assert not page.locator("#tip:popover-open").count()
    check_visible(trigger)
    print("Focus visible in short drawer, plate switch and spacing popover after resize")
    resize(page, 320, 900)
    page.goto(BASE + "start/index.html#upgrade")
    page.wait_for_selector("html.ready")
    page.keyboard.press("Tab")
    copy = page.locator("#upgrade ~ .term [data-copy]")
    check_visible(copy)
    for width in (389, 1440, 320):
        resize(page, width, 900)
        check_visible(copy)
    page.keyboard.press("Tab")
    check_visible(page.locator("#upgrade ~ .term pre"))
    print("Upgrade command and copy button stay visible after keyboard reflow")
    browser.close()
