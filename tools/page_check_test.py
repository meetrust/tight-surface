"""Fixtures for tools/page_check.py.
Each fixture is a small page; the check must report exactly what is listed (verdict, upper kind ->
lower kind) and nothing else. Only surface-gap has fixtures so far: the 16 cases first run in
LoopLab (apps/web/tests/e2e/surface-gap-detector.spec.ts) when the check was written there, plus
a tab bar above its panel (found on the SlideTabs preview); three cases compare two states of
one page, so there are 20 pages.
Usage:  python3 tools/page_check_test.py      # exit 1 on any mismatch
"""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_check

TOKENS = """
  :root { --sp-2: 8px; --sp-3: 12px; --sp-5: 24px; --h-tag: 20px; --h-pill: 26px; --h-copy: 28px; --h-filter: 36px;
          --h-nav-link: 40px; --h-totop: 44px; --h-btn: 48px; --rule: #243049; --panel: #111723; --void: #0a0d14; }
  [data-theme="day"] { --rule: #dfe4ec; --panel: #ffffff; --void: #f4f6f9; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--void); color: #888; font: 14px/1.6 sans-serif; }
  main { width: 640px; padding: 16px; }
  a.card { display: block; }
  .card, .note, .fig { border: 1px solid var(--rule); border-radius: 12px; background: var(--panel); padding: 16px; min-height: 64px; }
  .stack { display: flex; flex-direction: column; gap: 12px; }
  .stack.lg { gap: 24px; }
  ul { list-style: none; margin: 0; padding: 0; }
"""

GROUP = lambda attr: (f'<div {attr}><div class="card" style="border-radius:12px 12px 0 0">上段</div>'
                      '<div class="card" style="border-radius:0 0 12px 12px;margin-top:-1px">下段</div></div>')
DETAILS = lambda open_: (f'<section><details{open_} style="border:0"><summary>展开</summary><div class="card">表格</div>'
                         '<div class="note">提醒</div></details><div class="note">外面</div></section>')
REFLOW = ('<style>.duo{display:grid;grid-template-columns:1fr 1fr;gap:12px}'
          '@media (max-width:600px){.duo{grid-template-columns:minmax(0,1fr)}}</style>'
          '<div class="duo"><div class="card">卡片</div><figure class="fig" style="margin:0">图</figure></div>')

# (name, body, viewport width, theme, expected findings as "verdict:upper->lower")
CASES = [
    ("same container at sp-5", '<div class="stack lg"><div class="card">A</div><div class="card">B</div><div class="note">N</div></div>', 800, None, []),
    ("borders touch", '<section><div class="card">A</div><div class="note">N</div></section>', 800, None, ["touching:DIV.card->DIV.note"]),
    ("negative gap", '<section><div class="card">A</div><div class="note" style="margin-top:-8px">N</div></section>', 800, None, ["overlap:DIV.card->DIV.note"]),
    ("touch across a borderless wrapper",
     '<section><h2>标题</h2><div class="stack lg"><article class="card">A</article><article class="card">B</article></div><div class="note">N</div></section>',
     800, None, ["touching:ARTICLE.card->DIV.note"]),
    ("different kinds at sp-3", '<div class="stack"><details class="card" open><summary>Q</summary>…</details><div class="note">N</div></div>', 800, None,
     ["too-close:DETAILS.card->DIV.note"]),
    ("repeated items in li wrappers at sp-3",
     '<ul class="stack"><li><a class="card" href="/a">A</a></li><li><a class="card" href="/b">B</a></li><li><a class="card" href="/c">C</a></li></ul>'
     '<div class="stack" style="margin-top:24px"><details class="card"><summary>1</summary></details><details class="card"><summary>2</summary></details></div>',
     800, None, []),
    ("repeated items closer than the focus ring", '<div class="stack" style="gap:4px"><div class="card">A</div><div class="card">B</div></div>', 800, None,
     ["too-close:DIV.card->DIV.card"]),
    ("note nested in a card", '<div class="card"><div class="note">内部提醒</div><p>正文</p></div>', 800, None, []),
    ("two boxes touch inside a card", '<div class="card"><div class="note">a</div><div class="note">b</div></div>', 800, None, ["touching:DIV.note->DIV.note"]),
    ("declared attached group", GROUP("data-surface-attached"), 800, None, []),
    ("same group, not declared", GROUP(""), 800, None, ["touching:DIV.card->DIV.card"]),
    ("side by side", '<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px"><div class="card">A</div><div class="note">B</div></div>', 800, None, []),
    ("hidden boxes",
     '<section><div class="card">A</div><div class="note" style="visibility:hidden">h</div><div class="note" hidden>x</div>'
     '<div class="note" style="display:none">y</div><div class="note" style="opacity:0">z</div></section>', 800, None, []),
    ("folded details", DETAILS(""), 800, None, []),
    ("opened details", DETAILS(" open"), 800, None, ["touching:DIV.card->DIV.note", "touching:DIV.note->DIV.note"]),
    ("controls, chips and layers",
     '<section><div class="card">A</div><button style="display:block;width:200px;height:40px;border:1px solid red">按钮</button>'
     '<div style="width:200px;min-height:var(--h-pill);border:1px solid red">规格条换行后变高<br>第二行<br>第三行</div>'
     '<div style="position:relative"><div class="card" style="position:absolute;top:-30px;width:300px">浮层</div></div></section>', 800, None, []),
    ("tab bar above its panel at sp-3",
     '<div class="stack"><div role="tablist" aria-label="视图" style="display:flex;gap:2px;padding:3px;border:1px solid var(--rule);border-radius:8px;width:300px">'
     '<button role="tab" aria-selected="true" style="height:28px">图</button><button role="tab" aria-selected="false" style="height:28px">表</button></div>'
     '<div class="card" role="tabpanel">面板</div></div>', 800, None, []),
    ("reflow: side by side", REFLOW, 800, None, []),
    ("reflow: stacked at sp-3", REFLOW, 500, None, ["too-close:DIV.card->FIGURE.fig"]),
    ("day theme, same geometry", '<section><div class="stack lg"><div class="card">A</div></div><div class="note">N</div></section>', 800, "day",
     ["touching:DIV.card->DIV.note"]),
]

KIND = re.compile(r"上方的 (.+?) (?:重叠|边框相接|只隔)")


def verdict(f):
    m = f["msg"]
    v = "overlap" if "重叠" in m else "touching" if "相接" in m else "too-close"
    up = KIND.search(m).group(1).split(" > ")[-1]
    lo = f["sel"].split(" > ")[-1]
    norm = lambda s: s.split(".")[0].upper() + ("." + s.split(".")[1] if "." in s else "")
    return f"{v}:{norm(up)}->{norm(lo)}"


def main():
    bad = 0
    with sync_playwright() as p:
        b = p.chromium.launch()
        for name, body, width, theme, want in CASES:
            pg = b.new_page(viewport={"width": width, "height": 900})
            attr = f' data-theme="{theme}"' if theme else ""
            pg.set_content(f"<!doctype html><html{attr}><head><style>{TOKENS}</style></head><body><main>{body}</main></body></html>")
            got = [verdict(f) for f in page_check.run(pg, ["surface-gap"])]
            pg.close()
            ok = got == want
            bad += not ok
            print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  want {want}  got {got}"))
        b.close()
    print(f"{len(CASES) - bad} / {len(CASES)} fixtures pass")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
