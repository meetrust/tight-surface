"""Shared contract for the surface engine, Python side (LoopLab runs the same fixtures through its
TypeScript adapter, see tools/surface/README.md).

Each fixture page is scanned and checked twice:
  1 against its hand-written expectation in tools/surface/fixtures.json (status, issues, surfaces,
    exclusions, unclassified candidates, diagnostics, nested scopes, mode)
  2 against tools/surface/golden.json, the complete normalized output both adapters must reproduce
Fixtures marked fallbackToo are run again on the visibility fallback path and must not change.
The judge table and colour table check the pure threshold and colour functions at their boundaries.
Fixture and golden IDs must match one-to-one. The engine's declared and runtime versions must
agree with the fixtures and manifest. The manifest lists the SHA-256 of each contract file.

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
import re
import sys
from collections import Counter

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import surface_engine  # noqa: E402
from surface_raw_assertions import verify_raw  # noqa: E402

SURFACE = os.path.join(HERE, "surface")
FIXTURES = os.path.join(SURFACE, "fixtures.json")
GOLDEN = os.path.join(SURFACE, "golden.json")
MANIFEST = os.path.join(SURFACE, "manifest.json")
CONTRACT_FILES = ["engine.js", "fixtures.json", "golden.json", "README.md", "CANDIDATE.md"]
VERSION_CONSTANTS = {
    "schemaVersion": "SCHEMA_VERSION",
    "engineVersion": "ENGINE_VERSION",
    "ruleSetVersion": "RULESET_VERSION",
}


class ContractError(ValueError):
    pass


def unique_json_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate key {key!r}")
        result[key] = value
    return result


def read_json(path):
    try:
        with open(path, encoding="utf-8") as file:
            return json.load(file, object_pairs_hook=unique_json_object)
    except (OSError, ValueError) as error:
        raise ContractError(f"{os.path.basename(path)}: {error}") from error


def read_contract(skip_golden, baseline=False):
    fixtures = read_json(FIXTURES)
    ids = [case["id"] for case in fixtures["cases"]]
    if any(not isinstance(case_id, str) or not case_id.strip() for case_id in ids):
        raise ContractError("fixtures.json: fixture IDs must be non-empty strings")
    duplicates = sorted(case_id for case_id, count in Counter(ids).items() if count > 1)
    if duplicates:
        raise ContractError(f"fixtures.json: duplicate fixture IDs: {', '.join(duplicates)}")

    case_ids = set(ids)
    golden = {}
    if not skip_golden:
        golden = read_json(GOLDEN)
        if not isinstance(golden, dict):
            raise ContractError("golden.json: expected an object keyed by fixture ID")
        missing = sorted(case_ids - golden.keys())
        extra = sorted(golden.keys() - case_ids)
        if missing or extra:
            raise ContractError(f"golden.json: fixture ID mismatch (missing={missing}, extra={extra})")

    source = surface_engine.engine_source()
    versions = {}
    for key, name in VERSION_CONSTANTS.items():
        match = re.search(rf"^\s*const {name}\s*=\s*([^;\n]+);", source, re.MULTILINE)
        if not match:
            raise ContractError(f"engine.js: missing version constant {name}")
        try:
            versions[key] = json.loads(match[1])
        except ValueError as error:
            raise ContractError(f"engine.js: invalid version constant {name}") from error
    if type(versions["schemaVersion"]) is not int or any(
        not isinstance(versions[key], str) for key in ("engineVersion", "ruleSetVersion")
    ):
        raise ContractError("engine.js: schemaVersion must be an integer and engine and ruleset versions must be strings")
    if not baseline:
        check_versions("fixtures.json", {"schemaVersion": versions["schemaVersion"]}, fixtures)
    return fixtures, golden, versions


def check_versions(label, expected, actual):
    for key, version in expected.items():
        value = actual.get(key)
        if type(value) is not type(version) or value != version:
            raise ContractError(f"{label}: {key} {value!r} does not match engine.js {version!r}")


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


def run(fx, golden, versions, write_golden=False, out=None, *, browser_name="chromium", raw_out=None):
    results = {"engineSha256": surface_engine.engine_sha256(), "cases": {}, "judge": [], "declaredJudge": [], "colors": []}
    raw_results = {"engineSha256": results["engineSha256"], "cases": {}}
    case_failures = 0
    failures = 0
    with sync_playwright() as p:
        browser = getattr(p, browser_name).launch()
        results["browser"] = raw_results["browser"] = f"{browser_name} {browser.version}"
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
            check_versions(f'scan result for {case["id"]}', versions, res)
            norm = surface_engine.normalize(page, res)
            bad = compare(case["expect"], norm) + verify_raw(page, case["id"], res)
            if case.get("fallbackToo"):
                res2 = surface_engine.scan(page, o.get("root"), mode=o.get("mode", "strict"), required=o.get("required"), force_visibility_fallback=True)
                check_versions(f'fallback scan result for {case["id"]}', versions, res2)
                if surface_engine.normalize(page, res2) != norm:
                    bad.append("visibility fallback path changes the result")
            if golden and golden[case["id"]] != norm:
                bad.append("normalized output differs from golden.json")
            results["cases"][case["id"]] = norm
            if raw_out:
                raw_results["cases"][case["id"]] = res
            page.close()
            case_failures += bool(bad)
            print(("PASS " if not bad else "FAIL ") + case["id"] + ("" if not bad else "\n    " + "\n    ".join(bad)))
        page = contexts[1].new_page()
        page.set_content("<main></main>")
        surface_engine.install(page)
        api_versions = page.evaluate(
            "(keys) => Object.fromEntries(keys.map(key => [key, globalThis.TightSurfaceSurfaceEngine[key]]))",
            list(versions),
        )
        check_versions("engine API", versions, api_versions)
        for row in fx["judge"]:
            got = surface_engine.judge(page, {k: row[k] for k in ("gap", "relation", "axis", "focusable")})
            results["judge"].append({**row, "got": got["verdict"]})
            if got["verdict"] != row["verdict"]:
                failures += 1
                print(f"FAIL judge {row} -> {got['verdict']}")
        for row in fx.get("declaredJudge", []):
            got = page.evaluate(
                "(input) => globalThis.TightSurfaceSurfaceEngine.judgeDeclaredGap?.(input) ?? null",
                {k: row[k] for k in ("gap", "target", "floor")},
            )
            results["declaredJudge"].append({**row, "got": got})
            if got is None or got["verdict"] != row["verdict"]:
                failures += 1
                print(f"FAIL judgeDeclaredGap {row} -> {got}")
        for row in fx["colors"]:
            got = page.evaluate("(c) => globalThis.TightSurfaceSurfaceEngine.colorAlpha(c)", row["color"])
            results["colors"].append({**row, "got": got})
            ok = (got is None and row["alpha"] is None) or (got is not None and row["alpha"] is not None and abs(got - row["alpha"]) <= 0.01)
            if not ok:
                failures += 1
                print(f"FAIL colorAlpha({row['color']}) -> {got}, want {row['alpha']}")
        browser.close()
    print(f"judge {len(fx['judge'])} rows · declared judge {len(fx.get('declaredJudge', []))} rows · colours {len(fx['colors'])} rows · {results['browser']}")
    total = len(fx["cases"])
    print(f"{total - case_failures} / {total} fixture pages pass (fixture failures: {case_failures}, threshold / colour failures: {failures})")
    if raw_out:
        with open(raw_out, "w", encoding="utf-8") as file:
            json.dump(raw_results, file, ensure_ascii=False, indent=1, sort_keys=True)
    if write_golden and not (case_failures or failures):
        json.dump(results["cases"], open(GOLDEN, "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
        print(f"wrote {GOLDEN}")
    if out:
        json.dump(results, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
    return case_failures + failures


def manifest(fx, versions, write=False):
    want = {
        **versions,
        "fixtureSetVersion": fx["fixtureSetVersion"],
        "files": {name: sha256(os.path.join(SURFACE, name)) for name in CONTRACT_FILES},
    }
    if write:
        json.dump(want, open(MANIFEST, "w", encoding="utf-8"), ensure_ascii=False, indent=1, sort_keys=True)
        print(f"wrote {MANIFEST}")
        return 0
    have = read_json(MANIFEST)
    if not isinstance(have, dict):
        raise ContractError("manifest.json: expected an object with versions and contract file hashes")
    check_versions("manifest.json", versions, have)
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
    ap.add_argument("--raw-out", help="write raw geometry, identity and coverage for every fixture")
    ap.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    ap.add_argument("--expect-only", action="store_true", help="run frozen expectations against the checked-out baseline engine")
    a = ap.parse_args()
    if a.expect_only and (a.write_golden or a.write_manifest):
        ap.error("--expect-only cannot write the Golden or manifest")
    if a.write_golden and a.browser != "chromium":
        ap.error("only Chromium can write the Golden")
    try:
        fx, golden, versions = read_contract(a.expect_only or (a.write_golden and not a.write_manifest), baseline=a.expect_only)
        if a.write_manifest:
            return manifest(fx, versions, write=True)
        failures = run(fx, golden, versions, write_golden=a.write_golden, out=a.out,
                       browser_name=a.browser, raw_out=a.raw_out)
        if not (a.write_golden or a.expect_only):
            failures += manifest(fx, versions)
    except ContractError as error:
        print(f"FAIL {error}")
        return 1
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(main())
