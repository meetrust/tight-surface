"""Replay the 13 P1 integrity mutations and legal controls against this candidate."""

import copy
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from surface_contract_test import CONTRACT_FILES

source = Path(__file__).resolve().parents[1]
manifest_arg = "--write-manifest"
golden_arg = "--write-golden"


def read(path):
    return json.loads(path.read_text())


def put(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1))


def rehash(surface, changed, fields=None):
    original = read(surface / "manifest.json")
    original.update(fields or {})
    for name in changed:
        original["files"][name] = hashlib.sha256((surface / name).read_bytes()).hexdigest()
    put(surface / "manifest.json", original)


def duplicate_fixture(surface):
    doc = read(surface / "fixtures.json")
    doc["cases"].append(copy.deepcopy(doc["cases"][0]))
    put(surface / "fixtures.json", doc)
    rehash(surface, ["fixtures.json"])


def stale_golden(surface):
    doc = read(surface / "golden.json")
    doc["obsolete-fixture"] = next(iter(doc.values()))
    put(surface / "golden.json", doc)
    rehash(surface, ["golden.json"])


def missing_golden(surface):
    doc = read(surface / "golden.json")
    del doc[next(iter(doc))]
    put(surface / "golden.json", doc)
    rehash(surface, ["golden.json"])


def duplicate_golden(surface):
    path = surface / "golden.json"
    original = path.read_text().rstrip()
    key, value = next(iter(read(path).items()))
    path.write_text(original[:-1] + ",\n " + json.dumps(key) + ": " + json.dumps(value, ensure_ascii=False) + "\n}")
    rehash(surface, ["golden.json"])


def schema_fixture_drift(surface):
    doc = read(surface / "fixtures.json")
    doc["schemaVersion"] += 1
    put(surface / "fixtures.json", doc)
    rehash(surface, ["fixtures.json"], {"schemaVersion": doc["schemaVersion"]})


def schema_engine_drift(surface):
    path = surface / "engine.js"
    original = path.read_text()
    modified, count = re.subn(r"(const SCHEMA_VERSION = )(\d+);", lambda m: f"{m[1]}{int(m[2]) + 1};", original, count=1)
    assert count == 1
    path.write_text(modified)
    rehash(surface, ["engine.js"])


def runtime_scan_schema_drift(surface):
    path = surface / "engine.js"
    original = path.read_text()
    modified, count = re.subn(r"(const head = \{ schemaVersion: SCHEMA_VERSION)(,)", r"\1 + 1\2", original, count=1)
    assert count == 1
    path.write_text(modified)
    rehash(surface, ["engine.js"])


def schema_manifest_drift(surface):
    doc = read(surface / "manifest.json")
    doc["schemaVersion"] += 1
    put(surface / "manifest.json", doc)


def clean(_surface):
    pass


cases = [
    ("clean", clean, [], 0),
    ("duplicate-fixture", duplicate_fixture, [], 1),
    ("stale-golden", stale_golden, [], 1),
    ("missing-golden", missing_golden, [], 1),
    ("duplicate-golden", duplicate_golden, [], 1),
    ("fixture-schema-drift-with-rehash", schema_fixture_drift, [], 1),
    ("engine-schema-drift-with-rehash", schema_engine_drift, [], 1),
    ("scan-schema-drift-with-rehash", runtime_scan_schema_drift, [], 1),
    ("manifest-schema-drift", schema_manifest_drift, [], 1),
    ("duplicate-fixture-write-golden", duplicate_fixture, [golden_arg], 1),
    ("fixture-schema-drift-write-manifest", schema_fixture_drift, [manifest_arg], 1),
    ("stale-golden-write-manifest", stale_golden, [manifest_arg], 1),
    ("stale-golden-regenerated", stale_golden, [golden_arg], 0),
]

regressions = 0
for name, mutate, args, expected in cases:
    with tempfile.TemporaryDirectory(prefix=f"surface-integrity-{name}.") as sandbox:
        copied_tools = Path(sandbox) / "tools"
        copied_surface = copied_tools / "surface"
        copied_surface.mkdir(parents=True)
        for file in ("surface_contract_test.py", "surface_engine.py", "surface_raw_assertions.py"):
            shutil.copyfile(source / "tools" / file, copied_tools / file)
        for file in (*CONTRACT_FILES, "manifest.json"):
            shutil.copyfile(source / "tools" / "surface" / file, copied_surface / file)
        if "--compact" in sys.argv[1:]:
            fixture_path = copied_surface / "fixtures.json"
            golden_path = copied_surface / "golden.json"
            fixtures = read(fixture_path)
            golden = read(golden_path)
            fixture = next(c for c in fixtures["cases"] if c.get("dpr", 1) == 1 and c["id"] in golden)
            fixtures["cases"] = [fixture]
            put(fixture_path, fixtures)
            put(golden_path, {fixture["id"]: golden[fixture["id"]]})
            rehash(copied_surface, ["fixtures.json", "golden.json"])
        mutate(copied_surface)
        golden_before = (copied_surface / "golden.json").read_bytes()
        manifest_before = (copied_surface / "manifest.json").read_bytes()
        result = subprocess.run(
            [sys.executable, "-B", str(copied_tools / "surface_contract_test.py"), *args],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            encoding="utf-8",
        )
        lines = [line for line in result.stdout.splitlines() if not line.startswith("PASS ")]
        rewrote = []
        if (copied_surface / "golden.json").read_bytes() != golden_before:
            rewrote.append("golden.json")
        if (copied_surface / "manifest.json").read_bytes() != manifest_before:
            rewrote.append("manifest.json")
        matched = result.returncode == expected and not (expected and rewrote)
        if expected and not any(line.startswith("FAIL ") for line in lines):
            matched = False
        print(f"{'MATCH' if matched else 'DIFFERENT'} {name}: exit={result.returncode} expected={expected}; rewrote={rewrote}", flush=True)
        print("\n".join(f"  {line}" for line in lines), flush=True)
        if name == "stale-golden-regenerated":
            assert "obsolete-fixture" not in read(copied_surface / "golden.json")
        regressions += not matched

print(f"{len(cases) - regressions}/{len(cases)} case expectations matched.")
sys.exit(bool(regressions))
