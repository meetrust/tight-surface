"""Exercise the strict gate through actual subprocesses and verify returned DOM selectors."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from playwright.sync_api import sync_playwright

CLI = Path(__file__).with_name("page_check.py")
TOKENS = ":root { --sp-2: 8px; --sp-3: 12px; --sp-4: 16px; --sp-5: 24px; }"
CARDS = """
body { margin: 24px; }
.cards { display: flex; flex-direction: column; gap: 24px; }
.card { width: 160px; height: 48px; border: 1px solid; }
"""


def card(identity, extra=""):
    return f'<div id="{identity}" class="card" data-ts-surface="card" {extra}>Same label</div>'


class StrictSurfaceCLI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "fixture.html"
        self.coverage = Path(self.temp.name) / "coverage.json"

    def page(self, markup, *, css="", attributes="", tokens=TOKENS):
        self.path.write_text(f'<!doctype html><html {attributes}><meta charset="utf-8">'
                             f'<style>{tokens}{CARDS}{css}</style><body>{markup}', encoding="utf-8")

    def call(self, *args):
        return subprocess.run([sys.executable, str(CLI), str(self.path), *args],
                              capture_output=True, encoding="utf-8", timeout=60)

    def strict(self, *args, exit_code, widths="390"):
        run = self.call("--strict-surface", "--widths", widths, "--json", *args)
        self.assertEqual(run.returncode, exit_code, f"{run.args}\n{run.stdout}\n{run.stderr}")
        report = json.loads(run.stdout)
        self.assertEqual(report["schemaVersion"], 1)
        self.assertEqual(report["gatePassed"], exit_code == 0)
        return report

    def assert_locator(self, selector, expected_id):
        with self.browser.new_page() as page:
            page.goto(self.path.as_uri())
            self.assertEqual(page.locator(selector).evaluate_all("els => els.map(el => el.id)"), [expected_id])

    def test_passes_both_requested_themes_and_widths(self):
        self.page(f'<main id="root" class="cards">{card("a")}{card("b")}</main>',
                  css=':root[data-theme="day"] .cards { gap: 25px; }')
        report = self.strict("--theme", "day,night", "--coverage", str(self.coverage),
                             exit_code=0, widths="390,880")
        self.assertEqual(report, json.loads(self.coverage.read_text()))
        self.assertEqual(report["status"], "pass")
        views = report["scans"]
        self.assertEqual({(s["themeRequested"], s["theme"], s["width"], s["status"]) for s in views},
                         {(t, t, w, "pass") for t in ("day", "night") for w in (390, 880)})
        for view in views:
            self.assertEqual(view["result"]["options"]["root"], "main")
            self.assertEqual(view["result"]["mode"], "strict")
            self.assertEqual(view["scopes"][0]["status"], "pass")
            self.assert_locator(view["scopes"][0]["id"], "root")
            self.assertIn(25 if view["theme"] == "day" else 24,
                          [p["gap"] for p in view["result"]["pairs"]])

    def test_combined_root_failure_preserves_every_view_and_locator(self):
        self.page(f'<main id="real" class="cards">{card("a")}{card("target")}</main>'
                  f'<aside>{card("aside-a")}{card("wrong")}</aside>', css='.cards { gap: 12px; }',
                  attributes='data-theme="day"')
        report = self.strict("--surface-root", "main, aside", "--theme", "day,night",
                             exit_code=1, widths="390,880")
        self.assertEqual(report["status"], "fail")
        hits = [f for f in report["findings"] if f["check"] == "surface-gap"]
        self.assertEqual({(f["width"], f["theme"]) for f in hits},
                         {(w, theme) for w in (390, 880) for theme in ("day", "night")})
        for hit in hits:
            self.assert_locator(hit["sel"], "target")
        for view in report["scans"]:
            root = view["result"]["scope"]["id"]
            self.assertEqual(view["result"]["options"]["root"], "main, aside")
            self.assert_locator(root, "real")

    def test_legacy_json_list_and_actual_authored_theme(self):
        self.page(f'<main class="cards">{card("a")}{card("target")}</main>'
                  f'<aside>{card("aside-a")}{card("wrong")}</aside>', css='.cards { gap: 12px; }',
                  attributes='data-theme="day"')
        run = self.call("--surface-root", "main, aside", "--widths", "390,880", "--json",
                        "--coverage", str(self.coverage))
        self.assertEqual(run.returncode, 1, run.stderr)
        findings = json.loads(run.stdout)
        self.assertIsInstance(findings, list)
        hits = [f for f in findings if f["check"] == "surface-gap"]
        self.assertEqual({f["width"] for f in hits}, {390, 880})
        for hit in hits:
            self.assertEqual(set(hit), {"check", "sev", "sel", "text", "msg", "width"})
            self.assert_locator(hit["sel"], "target")
        scans = json.loads(self.coverage.read_text())["scans"]
        self.assertEqual({v["theme"] for v in scans}, {"day"})

    def test_nested_and_portal_scope_locator_and_custom_root(self):
        self.page(f'<main id="root" class="cards">{card("main-a")}{card("main-b")}'
                  f'<section id="nested" data-ts-scope class="cards tight">{card("nest-a")}{card("nest-b")}</section></main>'
                  f'<div id="portal" role="dialog" class="cards tight">{card("portal-a")}{card("portal-b")}</div>',
                  css='.tight { gap: 12px; }')
        default = self.strict(exit_code=1)
        custom = self.strict("--surface-root", "#root", exit_code=1)
        self.assertEqual({self.locator_id(f["sel"]) for f in default["findings"] if f["check"] == "surface-gap"},
                         {"nest-b", "portal-b"})
        self.assertEqual({self.locator_id(f["sel"]) for f in custom["findings"] if f["check"] == "surface-gap"},
                         {"nest-b"})
        for report, expected in ((default, {"root", "nested", "portal"}), (custom, {"root", "nested"})):
            scopes = report["scans"][0]["scopes"]
            self.assertEqual({self.locator_id(s["id"]) for s in scopes}, expected)
            self.assertEqual({self.locator_id(s["id"]): s["status"] for s in scopes},
                             {name: "pass" if name == "root" else "fail" for name in expected})
            self.assertEqual(report["scans"][0]["theme"], None)

    def locator_id(self, selector):
        with self.browser.new_page() as page:
            page.goto(self.path.as_uri())
            return page.locator(selector).get_attribute("id", timeout=2_000)

    def test_required_omissions_locate_same_label_instances(self):
        self.page(f'<main id="root"><section id="nested" data-ts-scope>{card("one", "data-need hidden")}</section></main>'
                  f'<div id="portal" role="dialog">{card("two", "data-need hidden")}{card("three")}</div>')
        report = self.strict("--surface-required", "[data-need]", exit_code=1)
        hits = [f for f in report["findings"] if f["check"] == "surface-contract"]
        self.assertEqual({self.locator_id(f["sel"]) for f in hits}, {"one", "two"})
        self.assertEqual({f["text"] for f in hits}, {"Same label"})

    def test_blocked_root_missing_and_tokens_missing(self):
        self.page('<aside>There is no main region.</aside>')
        run = self.call("--strict-surface", "--widths", "390")
        self.assertEqual(run.returncode, 1)
        self.assertIn("BLOCKED", run.stdout)
        self.assertIn("main", run.stdout + run.stderr)
        absent = self.strict(exit_code=1)
        self.assertEqual(absent["scans"][0]["result"]["statusReason"], "root-missing")
        self.page('<main id="has-root">There are no tokens.</main>', tokens="")
        blocked = self.strict(exit_code=1)
        self.assertEqual(blocked["status"], "blocked")
        self.assertEqual(blocked["scans"][0]["result"]["statusReason"], "tokens-missing")
        self.assert_locator(blocked["findings"][0]["sel"], "has-root")

    def test_review_blocks_strict_and_keeps_legacy_exit(self):
        self.page('<main><div id="ambiguous" class="card" style="background: silver; border: 0">A swatch box</div></main>')
        report = self.strict("--allow-surface-na", "There is one visible sample.", exit_code=1)
        self.assertEqual(report["status"], "review")
        self.assert_locator(report["findings"][0]["sel"], "ambiguous")
        legacy = self.call("--widths", "390", "--json")
        self.assertEqual(legacy.returncode, 0, legacy.stdout + legacy.stderr)
        self.assertTrue(any(f["sev"] == "WARN" for f in json.loads(legacy.stdout)))

    def test_na_requires_a_reason_and_records_actual_coverage(self):
        self.page(f'<main id="root">{card("single")}</main>')
        denied = self.strict(exit_code=1)
        allowed = self.strict("--allow-surface-na", "The empty state has one content surface.", exit_code=0)
        self.assertEqual(denied["status"], "not-applicable")
        self.assertEqual(allowed["status"], "not-applicable")
        evidence = allowed["scans"][0]["scopes"][0]["notApplicableEvidence"]
        self.assertEqual(evidence["surfaceCount"], 1)
        self.assertEqual(evidence["pairCount"], 0)
        self.assertEqual(evidence["reason"], "The empty state has one content surface.")

    def test_na_scope_not_hidden_by_aggregate_pass(self):
        self.page(f'<main id="root" class="cards">{card("a")}{card("b")}'
                  f'<section id="nested" data-ts-scope>{card("single")}</section></main>')
        report = self.strict(exit_code=1)
        self.assertEqual(report["status"], "not-applicable")
        view = report["scans"][0]
        self.assertEqual(view["result"]["status"], "pass")
        self.assertEqual([scope["status"] for scope in view["scopes"]], ["pass", "not-applicable"])

    def test_control_list_passes_only_after_a_valid_pair(self):
        markup = ('<main><div class="cards" data-ts-role="control-list">'
                  '<button id="open">Open panel</button><button id="close">Close panel</button></div></main>')
        self.page(markup, css='.cards { gap: 6px; align-items: flex-start; }')
        passed = self.strict(exit_code=0)
        self.assertEqual(passed["status"], "pass")
        self.page(markup, css='.cards { gap: 5px; align-items: flex-start; }')
        failed = self.strict(exit_code=1)
        self.assertEqual(failed["status"], "fail")
        self.assert_locator(next(f["sel"] for f in failed["findings"] if f["check"] == "surface-focus"), "close")

    def test_actual_theme_mismatch_blocks(self):
        self.page(f'<main class="cards">{card("a")}{card("b")}</main>'
                  '<script>new MutationObserver(() => { if (document.documentElement.dataset.theme !== "night") '
                  'document.documentElement.dataset.theme = "night"; }).observe(document.documentElement, '
                  '{attributes: true, attributeFilter: ["data-theme"]});</script>', attributes='data-theme="night"')
        report = self.strict("--theme", "day", exit_code=1)
        self.assertEqual(report["status"], "blocked")
        view = report["scans"][0]
        self.assertEqual((view["themeRequested"], view["theme"], view["statusReason"]),
                         ("day", "night", "theme-mismatch"))

    def test_invalid_cli_options_are_clear_and_nonzero(self):
        self.page('<main></main>')
        for args, message in ((["--widths", "390,no"], "--widths"), (["--theme", "sepia"], "--theme"),
                              (["--surface-root"], "--surface-root"), (["--allow-surface-na", " "], "--allow-surface-na"),
                              (["--surface-mode", "fallback"], "--surface-mode")):
            with self.subTest(args=args):
                run = self.call("--strict-surface", *args)
                self.assertEqual(run.returncode, 2, run.stdout + run.stderr)
                self.assertIn(message, run.stderr)
                self.assertNotIn("Traceback", run.stderr)
        self.assertEqual(self.strict("--surface-root", "[", exit_code=1)["scans"][0]["result"]["statusReason"],
                         "invalid-options")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--page-check", type=Path, default=CLI)
    args, unittest_args = parser.parse_known_args()
    CLI = args.page_check
    unittest.main(argv=[sys.argv[0], *unittest_args], verbosity=2)
