"""Enumerate every P1 fixture and Golden result against a candidate checkout."""

import argparse
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
P1 = "aede01d75bea0f8f872e3e5c45102e4acefba1f3"
EXPECTATION_CHANGES = {
    "new-declared-24-at-23": "D-04: a 23px gap is below sp-5 minus 0.1px",
    "new-control-list-6": "D-09: a successful 6px control pair makes the scope applicable",
    "takeover-control-list-root-above-five": "D-09: the measured control gap is strictly above 5px",
}


def baseline(name):
    return json.loads(subprocess.check_output(
        ["git", "show", f"{P1}:tools/surface/{name}"], cwd=ROOT, text=True,
    ))


def current(name):
    return json.loads((ROOT / "tools/surface" / name).read_text(encoding="utf-8"))


def differences(before, after, path=""):
    if before == after:
        return []
    if isinstance(before, dict) and isinstance(after, dict):
        return [
            change for key in sorted(before.keys() | after.keys())
            for change in differences(before.get(key), after.get(key), f"{path}/{key}")
        ]
    if isinstance(before, list) and isinstance(after, list) and len(before) == len(after):
        return [
            change for i, (old, new) in enumerate(zip(before, after))
            for change in differences(old, new, f"{path}/{i}")
        ]
    return [{"path": path, "before": before, "after": after}]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    p1_fixtures = baseline("fixtures.json")
    candidate_fixtures = current("fixtures.json")
    p1 = {case["id"]: case for case in p1_fixtures["cases"]}
    candidate = {case["id"]: case for case in candidate_fixtures["cases"]}
    previous_golden, golden = baseline("golden.json"), current("golden.json")
    entries = []
    failures = [f"historical {kind} rows changed" for kind in ("judge", "colors")
                if p1_fixtures[kind] != candidate_fixtures[kind]]
    if p1_fixtures["styles"] != candidate_fixtures["styles"]:
        failures.append("historic fixture styles changed")
    if list(candidate)[:len(p1)] != list(p1):
        failures.append("historic fixture order or identities changed")
    for case_id, old in p1.items():
        new = candidate.get(case_id) or {}
        golden_diff = differences(previous_golden[case_id], golden.get(case_id))
        expected_diff = differences(old.get("expect"), new.get("expect"))
        approved = EXPECTATION_CHANGES.get(case_id)
        if {k: v for k, v in old.items() if k != "expect"} != {k: v for k, v in new.items() if k != "expect"}:
            failures.append(f"{case_id}: historical fixture input changed")
        if bool(expected_diff) != bool(approved):
            failures.append(f"{case_id}: expected diff does not agree with the approval record")
        if bool(golden_diff) != bool(approved):
            failures.append(f"{case_id}: historical Golden diff does not agree with the approval record")
        entries.append({"id": case_id, "approval": approved, "expectationDiff": expected_diff,
                        "goldenDiff": golden_diff, "hasGolden": case_id in golden})
    if not all(e["hasGolden"] for e in entries):
        failures.append("historical Golden IDs missing")
    report = {
        "baseline": P1, "preservedFixtureCount": len(p1), "candidateFixtureCount": len(candidate),
        "newFixtureIds": list(candidate.keys() - p1.keys()),
        "entries": entries, "failures": failures,
    }
    report["newFixtureIds"].sort()
    args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(p1)}/{len(p1)} historical IDs audited · "
          f"{sum(bool(e['expectationDiff']) for e in entries)} expectation updates · "
          f"{sum(bool(e['goldenDiff']) for e in entries)} Golden updates")
    for entry in entries:
        if entry["goldenDiff"]:
            print(entry["id"], "·", ", ".join(item["path"] for item in entry["goldenDiff"]))
    for failure in failures:
        print("FAIL " + failure)
    return bool(failures)


if __name__ == "__main__":
    sys.exit(main())
