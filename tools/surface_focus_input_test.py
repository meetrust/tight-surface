"""Measure TS-UP-01 Surface decisions and browser focus independently.

Run against this checkout by default. To reproduce Red, pass the approved
v2.8.0 checkout to --engine-root. The test deliberately exits 1 on Red.
"""

import argparse
import hashlib
import json
import platform
import subprocess
from importlib.metadata import version
from pathlib import Path

from playwright.sync_api import sync_playwright

from surface_contract_test import compare, page_html, read_json

CANDIDATE_ROOT = Path(__file__).resolve().parents[1]
HISTORICAL_HTML = """<section style="display:flex;gap:4px;padding:20px">
 <div id="editable" data-ts-surface="card" contenteditable="true" style="width:140px;padding:12px;border:1px solid var(--rule)">Edit this card</div>
 <article id="nearby" data-ts-surface="card" style="width:140px;padding:12px;border:1px solid var(--rule)">Nearby card</article>
</section>"""
FOCUS_EVENTS = """() => {
  window.focusEvents = [];
  for (const type of ['keydown', 'focusin', 'pointerdown']) {
    document.addEventListener(type, event => {
      window.focusEvents.push({
        type, isTrusted: event.isTrusted, key: event.key ?? null,
        pointerType: event.pointerType ?? null,
        target: event.target.id || event.target.tagName,
        path: event.composedPath().map(node => node.id || node.nodeName).filter(Boolean),
      });
    }, true);
  }
}"""
FOCUS_FACTS = """selector => {
  const subject = document.querySelector(selector);
  const a = subject.getBoundingClientRect();
  const b = document.querySelector('#nearby').getBoundingClientRect();
  const computed = getComputedStyle(subject);
  return {
    activeElement: document.activeElement.id || document.activeElement.tagName,
    focusVisible: subject.matches(':focus-visible'),
    contentEditable: subject.contentEditable,
    isContentEditable: subject.isContentEditable,
    tabIndexAttribute: subject.getAttribute('tabindex'),
    tabIndexProperty: subject.tabIndex,
    outlineWidth: computed.outlineWidth,
    outlineOffset: computed.outlineOffset,
    outlineColor: computed.outlineColor,
    outlineStyle: computed.outlineStyle,
    gap: b.left - a.right,
    subjectRect: a.toJSON(),
    nearbyRect: b.toJSON(),
    scroll: {x: scrollX, y: scrollY},
    viewport: {width: innerWidth, height: innerHeight, devicePixelRatio},
  };
}"""


def pinned_revision(root, revision):
    return subprocess.check_output(
        ["git", "-C", str(root), "rev-parse", revision], text=True,
    ).strip()


def scan(page, engine, root, required):
    page.evaluate(engine)
    return page.evaluate(
        """options => {
          const engine = globalThis.TightSurfaceSurfaceEngine;
          const raw = engine.scan(options);
          return {raw, normalized: engine.normalize(raw)};
        }""",
        {"root": root, "required": required, "mode": "strict"},
    )


def has_visible_outline(facts):
    return (
        facts["focusVisible"]
        and facts["outlineWidth"] == "2px"
        and facts["outlineOffset"] == "3px"
        and facts["outlineStyle"] == "solid"
    )


def historical(page, engine, approved_root, explicit, screenshot):
    source = HISTORICAL_HTML
    if explicit:
        source = source.replace('id="editable"', 'id="editable" tabindex="0"')
    # Reuse the same product bundle and wrapper as the original TS-P01 focus probe.
    from check_components import page as component_page

    styles = ("design-system/tokens.css", "design-system/components/bundle.css")
    for name in styles:
        if (CANDIDATE_ROOT / name).read_bytes() != (approved_root / name).read_bytes():
            raise ValueError(f"The CSS for the historic probe changed: {name}")
    html = component_page(None, "void", 390, source)
    page.set_content(html)
    page.evaluate(FOCUS_EVENTS)
    initial = page.evaluate(FOCUS_FACTS, "#editable")
    page.keyboard.press("Tab")
    focus = page.evaluate(FOCUS_FACTS, "#editable")
    checks = scan(page, engine, "main", ["#editable", "#nearby"])
    page.screenshot(path=screenshot)
    events = page.evaluate("window.focusEvents")
    raw = checks["raw"]
    errors = []
    if not any(event["type"] == "keydown" and event["key"] == "Tab" and event["isTrusted"] for event in events):
        errors.append("trusted Tab keydown was not captured")
    if focus["activeElement"] != "editable" or not has_visible_outline(focus) or focus["gap"] != 4:
        errors.append("historical fixture must yield actual Tab focus and the 2px/3px ring across a 4px gap")
    if raw["status"] != "fail" or not any(
        item["ruleId"] == "surface-focus" and item["verdict"] == "focus-unsafe"
        and item["actualGap"] == 4 and item["need"] == 5 for item in raw["issues"]
    ):
        errors.append("expected strict surface-focus/focus-unsafe with actual gap 4 and reach 5")
    return {"initial": initial, "focus": focus, "events": events, **checks, "errors": errors}


def alternate_focus(page, html, target):
    # Programmatic focus is an explicitly separate observation. Mouse events come
    # from Playwright's browser input API and use the rendered box.
    page.set_content(html)
    page.evaluate(FOCUS_EVENTS)
    target_box = page.locator(target).bounding_box()
    if not target_box:
        raise ValueError(f"{target} has no pointer geometry")
    page.mouse.click(target_box["x"] + target_box["width"] / 2, target_box["y"] + target_box["height"] / 2)
    pointer = {"focus": page.evaluate(FOCUS_FACTS, target), "events": page.evaluate("window.focusEvents")}
    page.set_content(html)
    page.evaluate(FOCUS_EVENTS)
    page.locator(target).evaluate("element => element.focus()")
    programmatic = {"focus": page.evaluate(FOCUS_FACTS, target), "events": page.evaluate("window.focusEvents")}
    return {"pointer": pointer, "programmatic": programmatic}


def regression(page, engine, fixtures, case):
    proof = case["focusInput"]
    target = proof["target"]
    options = case["options"]
    html = page_html(fixtures, case)
    ring = ":focus-visible { outline: 2px solid #f59e0b; outline-offset: 3px; border-radius: 4px; }"
    html = html.replace("</head>", f"<style>{ring}</style></head>")
    html = html.replace("<body><main>", '<body><span tabindex="0" id="start">Start</span><main>')
    html = html.replace("</main></body>", '</main><span tabindex="0" id="end">End</span></body>')
    page.set_content(html)
    page.evaluate(FOCUS_EVENTS)
    initial = page.evaluate(FOCUS_FACTS, target)
    checks = scan(page, engine, options["root"], options["required"])
    samples = []
    # The fixture contains two sentinels, at most one editable ancestor and at
    # most one independent target. Positive tabindex may place the target first.
    for _ in range(4):
        page.keyboard.press("Tab")
        focus = page.evaluate(FOCUS_FACTS, target)
        samples.append(focus)
        if focus["activeElement"] == "end":
            break
    events = page.evaluate("window.focusEvents")
    errors = compare(case["expect"], checks["normalized"])
    raw = checks["raw"]
    tab_positions = [sample["activeElement"] for sample in samples]
    if "start" not in tab_positions or "end" not in tab_positions:
        errors.append("the trusted Tab sequence did not reach both fixture boundaries")
    trusted_tabs = [event for event in events if event["type"] == "keydown" and event["key"] == "Tab" and event["isTrusted"]]
    if len(trusted_tabs) != len(samples):
        errors.append("one or more Tab observations lack a trusted browser keydown")
    focused = next((sample for sample in samples if sample["activeElement"] == target[1:]), None)
    if bool(focused) != proof["sequential"]:
        errors.append(f"sequential focus {bool(focused)} != {proof['sequential']}")
    if focused and not has_visible_outline(focused):
        errors.append("the keyboard-focused target did not show the styled outline")
    surfaces = raw["coverage"]["surfaces"]
    measured = next((surface for surface in surfaces if surface["label"] == "Editor"), None)
    if proof["hidden"]:
        if measured:
            errors.append("hidden editor was counted as visible")
    elif not measured or measured["focusable"] != proof["sequential"]:
        errors.append("Surface focusability disagrees with the declared and observed sequential scope")
    rules = raw["coverage"]["executedRules"]
    if ("surface-focus" in rules) != proof["sequential"]:
        errors.append("surface-focus execution did not match applicability")
    if initial["gap"] != proof["gap"]:
        errors.append(f"CSS gap {initial['gap']} != {proof['gap']}")
    evidence = {"initial": initial, "tab": samples, "events": events, **checks, "errors": errors}
    if case["id"] in {"ts-up-01-negative-tabindex-gap-4", "ts-up-01-other-negative-tabindex-gap-4", "ts-up-01-inert-explicit-zero-gap-4"}:
        alternate = alternate_focus(page, html, target)
        evidence.update(alternate)
        expected_receiver = target[1:] if case["id"] != "ts-up-01-inert-explicit-zero-gap-4" else "BODY"
        for input_kind, observation in alternate.items():
            if observation["focus"]["activeElement"] != expected_receiver:
                errors.append(f"{input_kind} focus did not reach {expected_receiver}")
        if not any(
            event["type"] == "pointerdown" and event["pointerType"] == "mouse" and event["isTrusted"]
            for event in alternate["pointer"]["events"]
        ):
            errors.append("trusted mouse pointerdown was not captured")
    return evidence


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=("chromium", "webkit"), required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--engine-root", type=Path, default=CANDIDATE_ROOT)
    parser.add_argument("--case", help="run one observation, for example historical-implicit")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    engine_path = args.engine_root / "tools/surface/engine.js"
    engine = engine_path.read_bytes()
    fixtures = read_json(CANDIDATE_ROOT / "tools/surface/fixtures.json")
    cases = [case for case in fixtures["cases"] if "focusInput" in case]
    if not cases:
        raise ValueError("TS-UP-01 fixtures are missing")
    historical_variants = ((False, "historical-implicit"), (True, "historical-explicit-zero"))
    if args.case and args.case not in {case["id"] for case in cases} | {name for _, name in historical_variants}:
        parser.error(f"unknown case {args.case}")
    with sync_playwright() as pw:
        browser_type = getattr(pw, args.browser)
        with browser_type.launch() as browser, browser.new_context(
            viewport={"width": 390, "height": 700}, reduced_motion="reduce",
        ) as context:
            context.tracing.start(screenshots=True, snapshots=True, sources=True)
            data = {
                "browser": args.browser,
                "browserVersion": browser.version,
                "browserExecutable": browser_type.executable_path,
                "playwright": version("playwright"),
                "python": platform.python_version(),
                "platform": platform.platform(),
                "engineSha256": hashlib.sha256(engine).hexdigest(),
                "engineCheckoutCommit": pinned_revision(args.engine_root, "HEAD"),
                "engineCheckoutTree": pinned_revision(args.engine_root, "HEAD^{tree}"),
                "results": {},
            }
            for explicit, label in historical_variants:
                if args.case and args.case != label:
                    continue
                with context.new_page() as page:
                    data["results"][label] = historical(
                        page, engine.decode(), args.engine_root, explicit, args.out / f"{label}.png",
                    )
            for case in cases:
                if args.case and args.case != case["id"]:
                    continue
                with context.new_page() as page:
                    data["results"][case["id"]] = regression(page, engine.decode(), fixtures, case)
            context.tracing.stop(path=args.out / "trace.zip")
    (args.out / "observations.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    for name, result in data["results"].items():
        print(f"{'FAIL' if result['errors'] else 'PASS'} {name}")
        for error in result["errors"]:
            print(f"  {error}")
    matched = sum(not result["errors"] for result in data["results"].values())
    print(f"{matched}/{len(data['results'])} TS-UP-01 observations matched on {args.browser} {data['browserVersion']}")
    return int(matched != len(data["results"]))


if __name__ == "__main__":
    raise SystemExit(main())
