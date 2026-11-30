"""Shared contract for the surface engine, Python side (LoopLab runs the same fixtures through its
TypeScript adapter, see tools/surface/README.md).

Each fixture page is scanned and checked twice:
  1 against its hand-written expectation in tools/surface/fixtures.json (status, issues, surfaces,
    exclusions, unclassified candidates, diagnostics, nested scopes, mode)
  2 against tools/surface/golden.json, the complete normalized output both adapters must reproduce
Fixtures marked fallbackToo are run again on the visibility fallback path and must not change.
The judge table and colour table check the pure threshold and colour functions at their boundaries.
Finally tools/surface/manifest.json must list the SHA-256 of every contract file.

Usage:
  python3 tools/surface_contract_test.py                  # check; exit 1 on any mismatch
  python3 tools/surface_contract_test.py --out FILE       # also write the normalized outputs
  python3 tools/surface_contract_test.py --write-golden   # regenerate golden.json (review the diff!)
  python3 tools/surface_contract_test.py --write-manifest # regenerate manifest.json after a reviewed change
"""
import argparse
import hashlib
import json
import os
import sys

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import surface_engine  # noqa: E402

SURFACE = os.path.join(HERE, "surface")
FIXTURES = os.path.join(SURFACE, "fixtures.json")
GOLDEN = os.path.join(SURFACE, "golden.json")
MANIFEST = os.path.join(SURFACE, "manifest.json")
CONTRACT_FILES = ["engine.js", "fixtures.json", "golden.json", "README.md"]


def sha256(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def page_html(fx, case):
    theme = f' data-theme="{case["theme"]}"' if case.get("theme") else ""
    return f'<!doctype html><html{theme}><head><meta charset="utf-8"><style>{fx["styles"][case["style"]]}</style></head><body><main>{case["html"]}</main></body></html>'


def issue_key(i):
    """Language-neutral key: a missing end (contract issues name no pair) is written "-"."""
    end = lambda v: "-" if v is None else v
    return f'{i["ruleId"]}:{i["verdict"]}:{end(i.get("a"))}->{end(i.get("b"))}'


def compare(expect, norm, path=""):
    """Returns a list of mismatch strings (empty when the expectation holds)."""
    bad = []
    if norm.get("status") != expect.get("status"):
        bad.append(f"{path}status {norm.get('status')} != {expect.get('status')}")
    if "statusReason" in expect and norm.get("statusReason") != expect["statusReason"]:
        bad.append(f"{path}statusReason {norm.get('statusReason')} != {expect['statusReason']}")
    if "mode" in expect and norm.get("mode") != expect["mode"]:
        bad.append(f"{path}mode {norm.get('mode')} != {expect['mode']}")
    if "issues" in expect:
        got = sorted(issue_key(i) for i in norm.get("issues", [])) if norm.get("issues") and isinstance(norm["issues"][0], dict) else sorted(norm.get("issues", []))
        want = sorted(expect["issues"])
        if got != want:
            bad.append(f"{path}issues {got} != {want}")
    if "surfaces" in expect:
        got = sorted(s["label"] for s in norm.get("surfaces", []))
        if got != sorted(expect["surfaces"]):
            bad.append(f"{path}surfaces {got} != {sorted(expect['surfaces'])}")
    if "excluded" in expect:
        got = {e["label"]: e["reason"] for e in norm.get("excluded", [])}
        for k, v in expect["excluded"].items():
            if got.get(k) != v:
                bad.append(f"{path}excluded[{k}] {got.get(k)} != {v}")
    if "unclassified" in expect:
        got = {e["label"]: e["reason"] for e in norm.get("unclassified", [])}
        if got != expect["unclassified"]:
            bad.append(f"{path}unclassified {got} != {expect['unclassified']}")
    if "diagnostics" in expect:
        got = {f'{d["ruleId"]}:{d["verdict"]}:{d["label"]}' for d in norm.get("diagnostics", [])}
        for d in expect["diagnostics"]:
            if d not in got:
                bad.append(f"{path}diagnostic missing {d}")
    if "scopes" in expect:
        got = norm.get("scopes", [])
        if len(got) != len(expect["scopes"]):
            bad.append(f"{path}scopes {len(got)} != {len(expect['scopes'])}")
        else:
            for k, (e, g) in enumerate(zip(expect["scopes"], got)):
                bad += compare(e, g, f"{path}scopes[{k}].")
    return bad


def run(write_golden=False, out=None):
    fx = json.load(open(FIXTURES, encoding="utf-8"))
    golden = {} if write_golden or not os.path.exists(GOLDEN) else json.load(open(GOLDEN, encoding="utf-8"))
    results = {"engineSha256": surface_engine.engine_sha256(), "cases": {}, "judge": [], "colors": []}
    failures = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        results["browser"] = f"chromium {browser.version}"
        contexts = {}
        for case in fx["cases"]:
            dpr = case.get("dpr", 1)
            if dpr not in contexts:
                contexts[dpr] = browser.new_context(device_scale_factor=dpr)
            page = contexts[dpr].new_page()
            page.set_viewport_size(case["viewport"])
            page.set_content(page_html(fx, case))
            o = case["options"]
            res = surface_engine.scan(page, o.get("root"), mode=o.get("mode", "strict"), required=o.get("required"))
            norm = surface_engine.normalize(page, res)
            bad = compare(case["expect"], norm)
            if case.get("fallbackToo"):
                res2 = surface_engine.scan(page, o.get("root"), mode=o.get("mode", "strict"), required=o.get("required"), force_visibility_fallback=True)
                if surface_engine.normalize(page, res2) != norm:
                    bad.append("visibility fallback path changes the result")
            if not write_golden:
                if case["id"] not in golden:
                    bad.append("missing from golden.json")
                elif golden[case["id"]] != norm:
                    bad.append("normalized output differs from golden.json")
            results["cases"][case["id"]] = norm
            page.close()
            failures += bool(bad)
            print(("PASS " if not bad else "FAIL ") + case["id"] + ("" if not bad else "\n    " + "\n    ".join(bad)))
        page = contexts[1].new_page()
        page.set_content("<main></main>")
        surface_engine.install(page)
        for row in fx["judge"]:
            got = surface_engine.judge(page, {k: row[k] for k in ("gap", "relation", "axis", "focusable")})
            results["judge"].append({**row, "got": got["verdict"]})
            if got["verdict"] != row["verdict"]:
                failures += 1
                print(f"FAIL judge {row} -> {got['verdict']}")
        for row in fx["colors"]:
            got = page.evaluate("(c) => globalThis.TightSurfaceSurfaceEngine.colorAlpha(c)", row["color"])
            results["colors"].append({**row, "got": got})
            ok = (got is None and row["alpha"] is None) or (got is not None and row["alpha"] is not None and abs(got - row["alpha"]) <= 0.01)
            if not ok:
                failures += 1
                print(f"FAIL colorAlpha({row['color']}) -> {got}, want {row['alpha']}")
        browser.close()
    print(f"judge {len(fx['judge'])} rows · colours {len(fx['colors'])} rows · {results['browser']}")
    if write_golden:
        json.dump(results["cases"], open(GOLDEN, "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
        print(f"wrote {GOLDEN}")
    if out:
        json.dump(results, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
    return failures


def manifest(write=False):
    fx = json.load(open(FIXTURES, encoding="utf-8"))
    want = {
        "schemaVersion": fx["schemaVersion"],
        "fixtureSetVersion": fx["fixtureSetVersion"],
        "files": {name: sha256(os.path.join(SURFACE, name)) for name in CONTRACT_FILES},
    }
    with open(os.path.join(SURFACE, "engine.js"), encoding="utf-8") as f:
        src = f.read()
    for key, const in (("engineVersion", "ENGINE_VERSION"), ("ruleSetVersion", "RULESET_VERSION")):
        mark = f'const {const} = "'
        want[key] = src.split(mark, 1)[1].split('"', 1)[0]
    if write:
        json.dump(want, open(MANIFEST, "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
        print(f"wrote {MANIFEST}")
        return 0
    have = json.load(open(MANIFEST, encoding="utf-8")) if os.path.exists(MANIFEST) else None
    if have != want:
        print("FAIL manifest.json does not match the contract files:")
        print("  have", json.dumps(have, sort_keys=True))
        print("  want", json.dumps(want, sort_keys=True))
        return 1
    print(f"manifest OK · engine {want['engineVersion']} · ruleset {want['ruleSetVersion']} · engine.js {want['files']['engine.js'][:12]}")
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--write-golden", action="store_true")
    ap.add_argument("--write-manifest", action="store_true")
    ap.add_argument("--out")
    a = ap.parse_args()
    if a.write_manifest:
        sys.exit(manifest(write=True))
    failures = run(write_golden=a.write_golden, out=a.out)
    total = len(json.load(open(FIXTURES, encoding="utf-8"))["cases"])
    print(f"{total - min(failures, total)} / {total} fixture pages pass (failures incl. judge / colour rows: {failures})")
    failures += manifest() if not a.write_golden else 0
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
