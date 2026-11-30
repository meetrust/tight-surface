"""Python adapter for the canonical surface engine (tools/surface/engine.js).

The engine file is evaluated as is; this module adds no rules of its own. page_check.py and
check_components.py call scan(); tools/surface_contract_test.py runs the shared fixtures through it.
"""
import hashlib
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE_PATH = os.path.join(HERE, "surface", "engine.js")


def engine_source():
    with open(ENGINE_PATH, "rb") as f:
        return f.read().decode("utf-8")


def engine_sha256():
    with open(ENGINE_PATH, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def install(page):
    """Evaluate the engine bytes in the page; returns the engine version it reports."""
    return page.evaluate(engine_source())


def scan(page, root, mode="strict", required=None, force_visibility_fallback=False):
    """Run one scan. root is a CSS selector and is required: there is no silent fallback to <body>."""
    install(page)
    return page.evaluate(
        "(o) => globalThis.TightSurfaceSurfaceEngine.scan(o)",
        {"root": root, "mode": mode, "required": required or [], "forceVisibilityFallback": force_visibility_fallback},
    )


def normalize(page, result):
    return page.evaluate("(r) => globalThis.TightSurfaceSurfaceEngine.normalize(r)", result)


def judge(page, case):
    return page.evaluate("(c) => globalThis.TightSurfaceSurfaceEngine.judge(c)", case)
