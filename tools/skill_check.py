"""Check the local Skill index, its entry points and the versions they describe."""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from readme_check import MD, NPM_ALT, NPM_BADGE, NPM_VERSION, anchors, elements, link_error


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def data(name):
    return json.loads(read(name))


def verify():
    index = data("skill/contracts.json")
    skill = read("skill/SKILL.md")
    if not re.match(r"---\nname: tight-surface-ui\ndescription: \S", skill):
        yield "skill/SKILL.md: check name and description in front matter"
    docs = ["AGENTS.md", "skill/SKILL.md", "README.md", "design-system/github-readme.md",
            "docs/readme-contract/ADR-001.md"]
    for doc in docs:
        text = read(doc)
        for line, tag, attrs in elements(MD.parse(text)):
            if tag == "a" and "href" in attrs:
                href = attrs["href"]
                if reason := link_error(ROOT / doc, href, ROOT):
                    yield f"{doc}:{line}: {href}: {reason}"
        commands = re.sub(r"\\\n[ \t]*", "", text)
        for script in re.findall(r"\b(?:python3(?: -[A-Z]+)?|node) (tools/[\w./-]+\.(?:py|mjs))\b", commands):
            if link_error(ROOT / "README.md", script, ROOT) or not (ROOT / script).is_file():
                yield f"{doc}: missing script {script}"

    for path, expected in index["versions"].items():
        if not re.fullmatch(r"[\w./-]+\.json", path):
            yield f"versions/{path}: use a local JSON path"
            continue
        if reason := link_error(ROOT / "README.md", path, ROOT):
            yield f"versions/{path}: {reason}"
            continue
        actual = data(path)
        for key, value in expected.items():
            if actual.get(key) != value:
                yield f"{path}#{key}: expected {value}, found {actual.get(key)}"

    readme = read("README.md")
    package = data("package.json")
    version = package["version"]
    if index["target"] != NPM_VERSION:
        yield "skill/contracts.json: target must match the npm badge"
    if f"v{index['target']}" not in readme or f"{package['name']}@{version}" not in readme:
        yield "README.md: check development target and source version"
    badges = [a for _, tag, a in elements(MD.parse(readme)) if tag == "img"]
    if not any(a.get("src") == NPM_BADGE and a.get("alt") == NPM_ALT for a in badges):
        yield f"README.md: check badge and alt against {NPM_ALT}"
    if f"@meetrust/tight-surface@{NPM_VERSION}" not in readme:
        yield f"README.md: check pinned install against {NPM_ALT}"

    css = read("design-system/tokens.css")
    for token in data("design-system/tokens.json")["spacing"]["tokens"]:
        if f"--{token['name']}: {token['value']};" not in css:
            yield f"design-system/tokens.css: spacing differs for {token['name']}"

    rules = {
        "Content": {r["id"] for r in data("tools/content/rules.json")["rules"]},
        "Control": {r["id"] for r in data("tools/control-contract/rules.json")["rules"]},
        "Surface": set(re.findall(r'"(surface-[a-z-]+)"', read("tools/surface/engine.js"))),
        "Interaction": anchors(ROOT / "tools/control-contract/reference/interaction-lab/guide/index.html"),
        "README": set(),
    }
    contracts = index["contracts"]
    if contracts.keys() != rules.keys():
        yield f"skill/contracts.json: contract mismatch {sorted(contracts.keys() ^ rules.keys())}"
    mentioned = set(re.findall(r"(?<![\w-])(?:surface-[a-z-]+|(?:CC|CTL)-[A-Z]+-\d+|IR-\d+)\b", skill))
    for name, contract in contracts.items():
        for key in ("entry", "guide", "example"):
            if key not in contract:
                yield f"skill/contracts.json: missing {name}.{key}"
        for key, ref in contract.items():
            if key == "rules":
                continue
            if key == "entry" and ref not in skill:
                yield f"skill/SKILL.md: missing {name} entry {ref}"
            if ":" in ref:
                yield f"skill/contracts.json {name}.{key}: use a local reference"
            elif reason := link_error(ROOT / "README.md", ref, ROOT):
                yield f"skill/contracts.json {name}.{key}: {ref}: {reason}"
        for rule in contract.get("rules", []):
            if rule not in rules.get(name, set()) or rule not in mentioned:
                yield f"skill/contracts.json {name}.rules: check {rule} against source and SKILL.md"
            mentioned.discard(rule)
    if mentioned:
        yield f"skill/SKILL.md: unindexed rules {sorted(mentioned)}"


if __name__ == "__main__":
    try:
        problems = list(verify())
    except (OSError, KeyError, ValueError) as exc:
        sys.exit(f"ERROR {exc}")
    for problem in problems:
        print("ERROR", problem)
    print(f"Skill references and versions: {len(problems)} errors")
    sys.exit(int(bool(problems)))
