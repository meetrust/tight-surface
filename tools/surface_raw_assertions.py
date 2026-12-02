"""Hand-authored checks of fields intentionally omitted from the portable Golden."""

import math


def verify_raw(page, case_id, result):
    failures = []

    def check(condition, message):
        if not condition:
            failures.append("raw " + message)

    def selects(selector, expected, what):
        matched = selector and page.evaluate(
            "([locator, expected]) => { const matches = document.querySelectorAll(locator);"
            " return matches.length === 1 && matches[0] === document.querySelector(expected); }",
            [selector, expected],
        )
        check(matched, f"{what} does not uniquely resolve {expected}: {selector!r}")

    def number(actual, expected, what):
        check(isinstance(actual, (float, int)) and math.isclose(actual, expected, abs_tol=.02),
              f"{what} was {actual!r}, expected {expected}")

    def required_geometry(scope, item, expected, what):
        selects(item.get("nodeSelector"), expected, what)
        check(item.get("scopeId") == scope.get("scope", {}).get("id"), f"{what} has the wrong scope")

    coverage = result.get("coverage") or {}
    scope = result.get("scope") or {}
    scopes = result.get("scopes") or []

    if case_id == "new-vis-partial-clip":
        surface = next((s for s in coverage.get("surfaces", []) if s["label"] == "P1"), {})
        selects(surface.get("selector"), "main > div:first-child > .card", "clipped surface")
        clipper = surface.get("clipper") or {}
        selects(clipper.get("selector"), "main > div:first-child", "clipping ancestor")
        number((surface.get("rawRect") or {}).get("bottom"), 80, "raw border-box bottom")
        number((surface.get("rect") or {}).get("bottom"), 56, "visible box bottom")
        number((clipper.get("rect") or {}).get("bottom"), 56, "clip rect bottom")
        check(surface.get("partial") and len(surface.get("clips", [])) == 1, "partial clip evidence missing")
    elif case_id == "new-required-all-visible-matches":
        selects(scope.get("id"), "main", "main scope")
        missing = {item["reason"]: item for item in coverage.get("requiredMissing", [])}
        for reason, expected in (("hidden", "main > .must[hidden]"), ("declared-none", "main > .must[data-ts-surface=none]")):
            item = missing.get(reason, {})
            check(item.get("selector") == ".must", "Required input selector lost")
            required_geometry(result, item, expected, f"Required {reason} omission")
        check(len(coverage.get("requiredMissing", [])) == 2, "wrong Required omission count")
    elif case_id in {"new-portal-native-modal", "new-required-across-nested-scope"}:
        check(len(scopes) == 1, "missing child scope")
        child = scopes[0] if scopes else {}
        is_portal = case_id == "new-portal-native-modal"
        expected = "body > dialog#portal" if is_portal else "main > section[data-ts-scope]"
        selects(scope.get("id"), "main", "main scope")
        selects(child.get("scope", {}).get("id"), expected, "Portal/nested scope")
        members = (child.get("coverage") or {}).get("surfaces", [])
        check(len(members) == 2, "unexpected scoped surface coverage")
        if members:
            selects(members[0].get("selector"), expected + " .card", "scoped surface")
        if is_portal:
            issues = child.get("issues", [])
            check(len(issues) == 1, "expected one Portal issue")
            if issues:
                required_geometry(child, issues[0], expected + " .note", "Portal warning")
    elif case_id in {"p2-attached-visible-semi-transparent", "p2-attached-visible-perceptual-color",
                     "p2-attached-inline-reverse", "p2-attached-projection-at-half"}:
        seams = result.get("exemptions", [])
        check(len(seams) == 1, "expected one proven Attached seam")
        seam = seams[0] if seams else {}
        inline = case_id in {"p2-attached-visible-perceptual-color", "p2-attached-inline-reverse"}
        reverse = case_id == "p2-attached-inline-reverse"
        check(seam.get("axis") == ("inline" if inline else "block"), "wrong Attached axis")
        number(seam.get("overlap"), 2, "Attached overlap")
        number(seam.get("projectionRatio"), .5 if case_id == "p2-attached-projection-at-half" else 1, "Attached projection ratio")
        selects(seam.get("containerSelector"), "main > [data-surface-attached]", "Attached container")
        selects(seam.get("aSelector"), f"main > div > :nth-child({2 if reverse else 1})", "leading seam member")
        selects(seam.get("bSelector"), f"main > div > :nth-child({1 if reverse else 2})", "trailing seam member")
        borders = seam.get("facingBorders") or {}
        a, b = borders.get("a", {}), borders.get("b", {})
        check((a.get("side"), b.get("side")) == (("right", "left") if inline else ("bottom", "top")), "wrong facing border sides")
        number(max(a.get("visibleWidth", 0), b.get("visibleWidth", 0)), 2, "visible facing border width")
        if case_id == "p2-attached-visible-semi-transparent":
            number(a.get("alpha"), .35, "visible facing border alpha")
            number(b.get("alpha"), 0, "transparent facing border alpha")
    elif case_id in {"p2-control-inline-duplicate-labels", "new-control-list-5"}:
        inline = case_id == "p2-control-inline-duplicate-labels"
        pairs = result.get("controlPairs", [])
        check(len(pairs) == 1, "expected one executed control pair")
        check("surface-focus" in coverage.get("executedRules", []), "executed rule surface-focus is missing")
        pair = pairs[0] if pairs else {}
        check(pair.get("axis") == ("inline" if inline else "block"), "wrong control axis")
        check(pair.get("verdict") == ("ok" if inline else "focus-unsafe"), "wrong control verdict")
        number(pair.get("gap"), 6 if inline else 5, "control gap")
        if inline:
            check(pair.get("aLabel") == pair.get("bLabel") == "Action", "duplicate control labels lost")
        selects(pair.get("aSelector"), "#first" if inline else "main li:first-child", "first control row")
        selects(pair.get("bSelector"), "#second" if inline else "main li:last-child", "second control row")
    elif case_id == "p2-ambiguous-native-li":
        diagnostic = next((d for d in result.get("diagnostics", []) if d["verdict"] == "ambiguous-list-member"), {})
        required_geometry(result, diagnostic, "main li:first-child", "ambiguous native list member")

    return failures
