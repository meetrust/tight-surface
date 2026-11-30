"""Adapter test for tools/page_check.py's surface check.

The surface rules themselves are tested once, in tools/surface_contract_test.py, against the shared
fixtures (tools/surface/fixtures.json). This file only checks that page_check passes those results
through faithfully: for every fixture page, page_check.run(..., ["surface-gap"]) must report one FAIL
per engine issue with the same rule id, one WARN per diagnostic, a blocked scan as a FAIL, and a
selector that finds exactly the element named. The 20 pages that used to live here are fixtures
ts270-* in the shared set.
Usage:  python3 tools/page_check_test.py      # exit 1 on any mismatch
"""
import json
import os
import sys
from collections import Counter

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import page_check  # noqa: E402
import surface_engine  # noqa: E402
from surface_contract_test import FIXTURES, page_html  # noqa: E402


def expected(res):
    """(check, severity) counts page_check must produce for one engine result, scopes included."""
    c = Counter()

    def walk(r):
        for i in r.get("issues", []):
            c[(i["ruleId"], "FAIL")] += 1
        for d in r.get("diagnostics", []):
            c[(d["ruleId"], d.get("severity", "WARN"))] += 1
        for sc in r.get("scopes", []):
            walk(sc)

    walk(res)
    return c


def main():
    fx = json.load(open(FIXTURES, encoding="utf-8"))
    bad = 0
    with sync_playwright() as p:
        b = p.chromium.launch()
        for case in fx["cases"]:
            root = case["options"].get("root")
            if not root or case["options"].get("mode", "strict") != "strict" or case["options"].get("required"):
                continue          # page_check always scans strictly from an explicit root, with no required list
            pg = b.new_page(viewport=case["viewport"])
            pg.set_content(page_html(fx, case))
            res = surface_engine.scan(pg, root)
            found = page_check.run(pg, ["surface-gap"], surface_root=root)
            problems = []
            got = Counter((f["check"], f["sev"]) for f in found)
            if got != expected(res):
                problems.append(f"findings {dict(got)} != engine {dict(expected(res))}")
            for f in found:
                if res["status"] == "blocked":
                    continue
                n = pg.evaluate("(s) => { try { return document.querySelectorAll(s).length } catch (e) { return -1 } }", f["sel"])
                if n != 1:
                    problems.append(f"selector matches {n} elements: {f['sel']}")
            pg.close()
            bad += bool(problems)
            print(("PASS " if not problems else "FAIL ") + case["id"] + ("" if not problems else "\n    " + "\n    ".join(problems)))
        b.close()
    print(f"page_check surface adapter · {'all pass' if not bad else f'{bad} fixture pages fail'}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
