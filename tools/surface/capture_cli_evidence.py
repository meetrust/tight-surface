"""Run the frozen page-check CLI tests and archive each actual subprocess result."""
import argparse
import hashlib
from importlib.metadata import version
import json
from pathlib import Path
import platform
import subprocess
import sys
import unittest
from unittest.mock import patch

from playwright.sync_api import sync_playwright

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
import page_check_cli_test  # noqa: E402


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--page-check", type=Path, default=TOOLS / "page_check.py",
                        help="CLI path, optionally from a different checkout to capture Red")
    args = parser.parse_args()
    cli = args.page_check.resolve()
    cli_root = cli.parents[1]
    test = Path(page_check_cli_test.__file__)
    test_root = test.parents[1]
    engine = cli.parent / "surface" / "engine.js"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        browser_version = browser.version
        browser.close()
    def git(root, *arguments):
        return subprocess.check_output(["git", "-C", root, *arguments], text=True).strip()

    report = {
        "command": [sys.executable, *sys.argv],
        "platform": platform.platform(),
        "python": platform.python_version(),
        "playwright": version("playwright"),
        "chromium": browser_version,
        "commit": git(cli_root, "rev-parse", "HEAD"),
        "testCommit": git(test_root, "rev-parse", "HEAD"),
        "sourceChanges": git(cli_root, "status", "--porcelain", "--", cli, engine).splitlines(),
        "testChanges": git(test_root, "status", "--porcelain", "--", test).splitlines(),
        "engineSha256": sha256(engine),
        "cliSha256": sha256(cli),
        "testSha256": sha256(test),
        "invocations": [],
    }
    run = subprocess.run

    def capture(*positional, **named):
        process = run(*positional, **named)
        command = process.args
        if isinstance(command, list) and len(command) > 2 and command[1] == str(cli):
            target = Path(command[2])
            invocation = {
                "command": command,
                "targetSha256": sha256(target),
                "targetHTML": target.read_text(encoding="utf-8"),
                "exitCode": process.returncode,
                "stdout": process.stdout,
                "stderr": process.stderr,
            }
            if "--coverage" in command:
                coverage = Path(command[command.index("--coverage") + 1])
                if coverage.is_file():
                    invocation["coverage"] = coverage.read_text(encoding="utf-8")
            report["invocations"].append(invocation)
        return process

    print(json.dumps({key: value for key, value in report.items() if key != "invocations"}), flush=True)
    page_check_cli_test.CLI = cli
    tests = unittest.defaultTestLoader.loadTestsFromModule(page_check_cli_test)
    with patch("subprocess.run", capture):
        result = unittest.TextTestRunner(verbosity=2).run(tests)
    report["exitCode"] = int(not result.wasSuccessful())
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Exit code: {report['exitCode']}", flush=True)
    return report["exitCode"]


if __name__ == "__main__":
    sys.exit(main())
