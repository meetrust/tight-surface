"""Tight Surface page check.

Opens a finished page (a local HTML file or a served URL) in Chromium at 1440 / 390 / 320 px
and checks the QA items that need the whole page, not one component. The rules are Tight
Surface's own; the checks were suggested by Taste Skill's page checker (MIT) and Impeccable's
design rules (Apache-2.0). No code is taken from either.

  placeholder   leftovers that must not ship: lorem ipsum, TODO / TBD / FIXME, XXX, {{...}},
                待补充 / 待定 / 此处填写 ..., a bracketed stand-in noun ([公司名称], [Your name]),
                stand-in contacts (example.com, 555-01xx, a phone number of one repeated digit,
                1234567) and links to "#", "" or javascript:
  button-copy   a button whose whole label is generic: 了解更多 / 查看更多 / 更多 / 详情 /
                点击这里 / 提交 / 确定 / 确认 / 是 / 否 / OK / Submit / Learn more ...
  field-label   a form field named only by a placeholder, aria-label, title or a hidden
                <label>; placeholder text under 4.5:1 (Kumo Pagination's page-number box, named
                by labels.pageNumber, is the one exception)
  primary       more than one primary action (.act.primary, TsButton tone="primary") in one
                group: a form, dialog, fieldset or toolbar, else the nearest bordered or filled box
  row-align     boxes 40px or taller side by side in one row of a grid or flex container
                whose tops differ by more than 1px
  line-length   a line of running text wider than 75ch (about 42 CJK characters in Noto Sans SC);
                headings, captions, labels, table cells and code are not running text
  edge-gap      at 760px and narrower, text closer than 16px (sp-4) to the left or right edge
                of the screen (text in a sideways-scrolling table or code block is exempt)
  blank         a band across the page taller than 240px with no text, picture, control or
                drawn mark in it
  section-gap   (WARN) the space above a section heading differs from the page's median by
                more than 25%. A section heading is an h2 outside nav / aside / footer / dialogs and
                not the only h2 in a bordered or filled box (that is a card title); the space above
                it is measured to the content in its own column, so a SideToc beside the main
                column does not count
  surface-gap   the surface rules of design-system/README.md, run by tools/surface/engine.js (the one
                implementation, shared with LoopLab; contract in tools/surface/README.md). Findings
                carry the engine's rule ids:
                  surface-overlap          two independent surfaces intersect on both axes
                  surface-gap              stacked surfaces touch or sit closer than their kind
                                           allows: sp-5 between different surfaces or groups,
                                           sp-2 between repeated items of one declared group or
                                           list and inside a surface
                  surface-inline-gap       side-by-side surfaces touch
                  surface-focus            items of a data-ts-role="control-list" no more than the
                                           5px a focus ring reaches apart
                  surface-contract         a declared data-ts-gap missed, a required surface
                                           missing, an invalid declaration, a missing scan root or
                                           spacing token (the scan is then blocked)
                  surface-classification   (WARN) a candidate the engine could not classify, a
                                           declaration that conflicts with a role, geometry it
                                           can only approximate
                The scan root is <main> (--surface-root to change it). Nested scopes and visible
                dialogs are scanned separately, including portals outside the default <main>.
                --coverage FILE writes the full scan results (surfaces, exclusions, pairs, issues).

  Motion (rules in design-system/motion.md):
  motion-reduce    with prefers-reduced-motion: reduce, an animation or transition still playing
                   after load, or smooth scrolling still on
  motion-readable  after load and the entrance choreography (1.5 s), visible text whose opacity,
                   ancestors included, is under 0.2: content hidden until a script or a scroll
                   reveals it (decorative text inside aria-hidden is exempt)
  motion-pause     an endless animation with no page-wide pause button ([data-motion-pause], or a
                   button named 暂停 / Pause), or one that still plays after the button is pressed;
                   a script that keeps moving SVG or HTML (rAF, timers) must also stop. Running-state
                   indicators (.trace-dot, .ring-arc, [data-motion-status]) need no button of their
                   own but must stop when it is pressed. With no button, a script that keeps moving
                   things is a WARN: confirm by hand. Canvas and WebGL loops are invisible here.
  motion-token     (WARN) a transition or animation whose duration is not dur / dur-drawer /
                   dur-loop, or whose easing is not ease (or linear for loops); CSS and el.animate()

Usage:  pip install playwright && python3 -m playwright install chromium
        python3 tools/page_check.py <page.html | URL> [--widths 1440,390,320] [--theme day] [--json]
                                    [--surface-root main] [--coverage scans.json]
        Add --strict-surface to gate surface geometry in every view and discovered scope.
        --theme day,night scans both themes; --surface-required SELECTOR is repeatable.
        --allow-surface-na REASON accepts observed not-applicable scopes with recorded evidence.
The default check exits 1 on FAIL. The strict gate also rejects blocked, review and unapproved N/A.
Invalid command-line options exit 2.
"""
import argparse
import json
import os
from pathlib import Path
import sys

from playwright.sync_api import Error as PlaywrightError, sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import surface_engine

WIDTHS = [1440, 390, 320]
CHECKS = ["placeholder", "button-copy", "field-label", "primary", "row-align",
          "line-length", "edge-gap", "blank", "section-gap", "surface-gap"]
MOTION_CHECKS = ["motion-reduce", "motion-readable", "motion-pause", "motion-token"]
SETTLE_MS = 1500            # entrance choreography: stagger-max + a few dur, with room to spare

# One function, run in the page. opts: {checks: [...], root: CSS selector, links: bool}
PAGE_JS = r"""
(opts) => {
  const want = new Set(opts.checks), out = [];
  const root = document.querySelector(opts.root || 'body') || document.body;
  const VW = document.documentElement.clientWidth, SY = window.scrollY;
  const CS = (e) => getComputedStyle(e);
  const add = (check, sev, el, msg) => out.push({ check, sev, sel: selOf(el), text: textOf(el), msg });
  const selOf = (el) => {
    if (!el || el.nodeType !== 1) return '';
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 4; e = e.parentElement) {
      let s = e.tagName.toLowerCase();
      if (e.id) { parts.unshift(s + '#' + e.id); break; }
      const c = (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
      if (c.length) s += '.' + c.join('.');
      parts.unshift(s);
    }
    return parts.join(' > ');
  };
  const textOf = (el) => (el && el.innerText ? el.innerText : el && el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const SKIP = 'script, style, noscript, template, title, head';
  const CODE = 'code, pre, kbd, samp, textarea';
  const srOnly = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const c = CS(e);
      if (c.display === 'none' || c.visibility === 'hidden') return true;
      if (c.position === 'absolute' && (parseFloat(c.width) <= 1 || parseFloat(c.height) <= 1) && c.overflow !== 'visible') return true;
      if (c.clip && c.clip !== 'auto' && /rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(c.clip)) return true;
      if (c.clipPath && /inset\(50%/.test(c.clipPath)) return true;
    }
    return false;
  };
  // content of a closed <details> is not painted, but Chromium may still report boxes for it
  const folded = (el) => { for (let e = el; e && e.parentElement; e = e.parentElement) if (e.parentElement.tagName === 'DETAILS' && !e.parentElement.open && e.tagName !== 'SUMMARY') return true; return false; };
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !srOnly(el); };
  // colour
  const srgb = (s) => {
    if (!s) return null;
    let m = s.match(/color\(srgb ([^)]+)\)/); if (m) { const p = m[1].split(/[ \/]+/).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; }
    m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null;
    const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const over = (t, u) => { const a = t[3]; return [t[0] * a + u[0] * (1 - a), t[1] * a + u[1] * (1 - a), t[2] * a + u[2] * (1 - a), 1]; };
  const bgOf = (el) => {
    const layers = []; for (let e = el; e; e = e.parentElement) { const c = srgb(CS(e).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
    let base = [255, 255, 255, 1]; if (!layers.length || layers[layers.length - 1][3] < 1) base = srgb(CS(document.body).backgroundColor) || base;
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base); return base;
  };
  const ratio = (fg, bg) => { const a = lum(fg), b = lum(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const boxed = (el) => {
    const c = CS(el); const bc = srgb(c.borderTopColor), bg = srgb(c.backgroundColor);
    return (parseFloat(c.borderTopWidth) >= 1 && c.borderTopStyle !== 'none' && bc && bc[3] > 0) || (bg && bg[3] > 0) || c.backgroundImage !== 'none';
  };
  // an h2 that is the only h2 inside a bordered or filled box is that box's title (a card), not a section heading
  const cardTitle = (h) => { for (let e = h.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) if (boxed(e)) return e.querySelectorAll('h2').length === 1; return false; };
  // text lines: [{el, r}] for every visible text fragment line
  const lines = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement; if (!el || el.closest(SKIP) || srOnly(el) || folded(el)) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const r of rg.getClientRects()) if (r.width > 0 && r.height > 0) lines.push({ el, r });
  }

  // ---- placeholder
  if (want.has('placeholder')) {
    const PH = /\bTODO\b|\bTBD\b|\bTBC\b|\bFIXME\b|\bX{3,}\b|\{\{[^}\n]{1,40}\}\}|待补充|待完善|待填写|待定(?!系数)|此处填写|这里填写|在此填写|在此输入|占位文字|占位文本|示例文字|示例文本/;
    const PH_WORD = /名称|姓名|名字|公司|品牌|客户|日期|时间|价格|金额|地址|电话|手机|邮箱|链接|网址|标题|图片|照片|作者|职位|\b(name|company|client|brand|date|price|city|address|e-?mail|phone|logo|photo|image|picture|title|link|url|number|author|role|product|headline|tagline|insert|placeholder)\b/i;
    const ADDR = /\bexample\.(?:com|org|net)\b|@example\.|\.example\b/i;
    const PHONE = /(?<!\d)555[-. ]?01\d\d(?!\d)|(?<!\d)1234567(?!\d)|(?<![\d.,])(\d)\1{6,}(?![\d.,])/;
    const STAND = new RegExp(ADDR.source + '|' + PHONE.source, 'i');
    const seen = new Set();
    for (const { el } of lines) {
      if (seen.has(el) || el.closest(CODE)) continue; seen.add(el);
      const t = [...el.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join(' ');
      let m = t.match(PH) || t.match(/\blorem ipsum\b/i);
      if (!m) for (const b of t.matchAll(/[\[【［]([^\]】］\n]{1,24})[\]】］]/g)) if (PH_WORD.test(b[1])) { m = b; break; }
      if (m) { add('placeholder', 'FAIL', el, `占位文字“${m[0]}”留在页面上`); continue; }
      const s = t.match(STAND); if (s) add('placeholder', 'FAIL', el, `示例联系方式“${s[0]}”留在页面上`);
    }
    if (opts.links !== false) for (const a of root.querySelectorAll('a')) {
      const h = a.getAttribute('href');
      if (h === null) continue;
      if (h.trim() === '#' || h.trim() === '' || /^javascript:/i.test(h.trim())) add('placeholder', 'FAIL', a, `占位链接 href="${h}"：链接要指向真实地址或页内锚点，页内操作用 <button>`);
      else if (/^tel:/i.test(h.trim()) ? PHONE.test(h.replace(/[^\d]/g, '')) : ADDR.test(h)) add('placeholder', 'FAIL', a, `链接指向示例地址 ${h}`);
    }
  }

  // ---- button-copy
  if (want.has('button-copy')) {
    const BANNED = new Set(['了解更多', '查看更多', '阅读更多', '显示更多', '更多', '更多信息', '详情', '查看详情', '点击这里', '点击此处', '点此', '这里', '提交', '确定', '确认', '好', '好的', '是', '否',
      'learn more', 'read more', 'view more', 'show more', 'see more', 'more', 'more info', 'details', 'click here', 'here', 'find out more', 'discover', 'explore', 'go', 'submit', 'ok', 'okay', 'yes', 'no']);
    const norm = (s) => s.replace(/\s+/g, ' ').trim().replace(/[\s.…→›»>:：。!！]+$/u, '').trim().toLowerCase();
    for (const b of root.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"], input[type="reset"], .act, .btn, .fbtn')) {
      if (!shown(b)) continue;
      const label = b.matches('input') ? (b.value || '') : (b.innerText || '');
      const k = norm(label); if (!k) continue;
      if (BANNED.has(k)) add('button-copy', 'FAIL', b, `按钮文案“${label.trim()}”没有说明会发生什么：写成动词加对象，如“导出 CSV”“采用所选方案”`);
    }
  }

  // ---- field-label (+ placeholder contrast)
  if (want.has('field-label')) {
    const visText = (e) => e && shown(e) && (e.innerText || '').trim();
    for (const f of root.querySelectorAll('input, select, textarea, [role="textbox"], [role="combobox"], [role="searchbox"], [role="spinbutton"]')) {
      if (f.matches('input[type="hidden"], input[type="submit"], input[type="button"], input[type="reset"], input[type="image"]')) continue;
      if (f.closest('[aria-hidden="true"], [inert]')) continue;
      if (!f.getClientRects().length) continue;   // not rendered (a hidden step, a collapsed panel): nobody sees it
      // Kumo Pagination's page-number box is part of the pager, named by labels.pageNumber (see kumo.md)
      if (f.closest('[data-slot="pagination-controls"]') && f.getAttribute('aria-label')) continue;
      const own = f.getBoundingClientRect();
      const isToggle = f.matches('input[type="checkbox"], input[type="radio"]');
      if (!isToggle && (own.width === 0 || own.height === 0 || srOnly(f))) continue;
      let named = false;
      for (const l of f.labels || []) {
        const clone = l.cloneNode(true); clone.querySelectorAll('input, select, textarea').forEach((x) => x.remove());
        if (shown(l) && clone.textContent.trim()) { named = true; break; }
      }
      if (!named) for (const id of (f.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)) if (visText(document.getElementById(id))) { named = true; break; }
      if (!named) {
        const by = f.getAttribute('placeholder') ? `只有占位符“${f.getAttribute('placeholder')}”` : f.getAttribute('aria-label') ? `只有 aria-label“${f.getAttribute('aria-label')}”` : f.getAttribute('title') ? '只有 title' : (f.labels && f.labels.length) ? '<label> 被隐藏' : '没有任何名称';
        add('field-label', 'FAIL', f, `表单字段没有可见标签（${by}）：加一个看得见的 <label>，占位符只写示例`);
      }
      const ph = f.getAttribute('placeholder');
      if (ph && !isToggle) {
        const fg = srgb(getComputedStyle(f, '::placeholder').color), bg = bgOf(f);
        if (fg) { const r = ratio(over(fg, bg), bg); if (r < 4.5) add('field-label', 'FAIL', f, `占位文字对比度 ${r.toFixed(2)}:1，低于 4.5:1`); }
      }
    }
  }

  // ---- primary: one per group
  if (want.has('primary')) {
    const GROUP = 'form, dialog, [role="dialog"], [role="alertdialog"], fieldset, [role="toolbar"], [role="group"]';
    const groups = new Map();
    for (const p of root.querySelectorAll('.act.primary, [data-ts-variant="primary"]')) {
      if (!shown(p)) continue;
      let g = null;
      for (let e = p.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
        if (e.matches(GROUP) || (boxed(e) && e.getBoundingClientRect().width < VW * 0.98)) { g = e; break; }
      }
      g = g || p.parentElement;
      if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p);
    }
    for (const [g, ps] of groups) if (ps.length > 1) add('primary', 'FAIL', g, `同一组里有 ${ps.length} 个主操作（${ps.map(textOf).join('、')}）：每组只留一个，其余用默认样式`);
  }

  // ---- row-align
  if (want.has('row-align')) {
    for (const c of root.querySelectorAll('*')) {
      const cs = CS(c); const d = cs.display;
      const grid = /grid/.test(d), flexRow = /flex/.test(d) && /^row/.test(cs.flexDirection);
      if (!grid && !flexRow) continue;
      if (c.closest('svg, foreignObject')) continue;
      const kids = [...c.children].filter((k) => { const kc = CS(k); return kc.position !== 'absolute' && kc.position !== 'fixed' && shown(k) && k.getBoundingClientRect().height >= 40 && boxed(k); }).map((k) => ({ k, r: k.getBoundingClientRect() }));
      if (kids.length < 2) continue;
      const rows = [];
      for (const it of kids) {
        const row = rows.find((rw) => rw.some((o) => Math.min(o.r.bottom, it.r.bottom) - Math.max(o.r.top, it.r.top) > 8 && (it.r.left >= o.r.right - 1 || it.r.right <= o.r.left + 1)));
        if (row) row.push(it); else rows.push([it]);
      }
      for (const rw of rows) {
        if (rw.length < 2) continue;
        const tops = rw.map((o) => o.r.top), spread = Math.max(...tops) - Math.min(...tops);
        if (spread > 1) add('row-align', 'FAIL', c, `并排的 ${rw.length} 个盒子顶边相差 ${spread.toFixed(1)}px：同一行的卡片顶边对齐`);
      }
    }
  }

  // ---- line-length: a line is measured inside the block its text flows in (a flex or grid cell is
  // its own block, so a caption bar with a label at each end is two short lines, not one long one)
  if (want.has('line-length')) {
    const blockOf = (el) => { let e = el; while (e && e !== root && /^(inline|contents)$/.test(CS(e).display)) e = e.parentElement; return e; };
    const ctx = document.createElement('canvas').getContext('2d');
    const byBlock = new Map();
    for (const { el, r } of lines) { if (el.closest('svg')) continue; const b = blockOf(el); if (!byBlock.has(b)) byBlock.set(b, []); byBlock.get(b).push(r); }
    for (const [b, rs] of byBlock) {
      if (!b || b === root || b.matches('h1, h2, h3, h4, h5, h6, figcaption, label, legend, th, td, button, summary') || b.closest('table, nav, button, a.btn, figcaption, ' + CODE + ', [role="dialog"]')) continue;
      const c = CS(b), fs = parseFloat(c.fontSize) || 16;
      ctx.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
      const ch = ctx.measureText('0').width || fs * 0.55;
      const rows = [];
      for (const r of rs) {
        const row = rows.find((x) => Math.abs(x.top - r.top) < fs * 0.6);
        if (row) { row.left = Math.min(row.left, r.left); row.right = Math.max(row.right, r.right); } else rows.push({ top: r.top, left: r.left, right: r.right });
      }
      const w = Math.max(0, ...rows.map((x) => x.right - x.left));
      if (w / ch > 75.5) add('line-length', 'FAIL', b, `一行 ${Math.round(w / ch)}ch（约 ${Math.round(w / fs)} 个汉字）：正文每行不超过 75ch，给段落设 max-width: 75ch`);
    }
  }

  // ---- edge-gap (narrow screens only)
  if (want.has('edge-gap') && VW <= 760) {
    const scrolls = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const c = CS(e); if (c.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) return true; } return false; };
    const seen = new Set();
    for (const { el, r } of lines) {
      if (seen.has(el) || el.closest('[aria-hidden="true"]') || scrolls(el)) continue;
      const gap = Math.min(r.left, VW - r.right);
      if (gap < 15.5) { seen.add(el); add('edge-gap', 'FAIL', el, `文字距屏幕边缘只有 ${Math.max(0, gap).toFixed(0)}px：手机宽度下至少留 16px（sp-4）`); }
    }
  }

  // ---- content intervals (blank, section-gap)
  let items = null;
  // the part of a box that is actually painted, vertically: clipped by ancestors with overflow other than
  // visible or a clip-path inset (NumberRoll's digit columns, collapsed panels), or null when nothing shows
  const clipY = (from, r) => {
    let top = r.top, bottom = r.bottom;
    for (let e = from; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const c = CS(e);
      if (c.overflowX !== 'visible' || c.overflowY !== 'visible' || /^inset\(/.test(c.clipPath || '')) {
        const b = e.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom);
        if (bottom - top < 1) return null;
      }
    }
    return { top: top + SY, bottom: bottom + SY, left: r.left, right: r.right };
  };
  const contentItems = () => {
    if (items) return items;
    items = lines.filter(({ el }) => CS(el).position !== 'fixed').map(({ el, r }) => clipY(el, r)).filter(Boolean);
    for (const el of root.querySelectorAll('img, svg, canvas, video, iframe, picture, input, select, textarea, button, hr, *')) {
      const c = CS(el); if (c.position === 'fixed' || el.closest(SKIP)) continue;
      const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 1) continue;
      const media = el.matches('img, svg, canvas, video, iframe, picture, input, select, textarea, button, hr');
      if (!media && !(boxed(el) && r.width < VW * 0.95)) continue;
      if (srOnly(el) || folded(el)) continue;
      const v = clipY(el.parentElement, r); if (v) items.push(v);
    }
    items.sort((a, b) => a.top - b.top);
    return items;
  };
  if (want.has('blank')) {
    const it = contentItems(); let cur = null, worst = null;
    for (const x of it) {
      if (cur && x.top - cur.bottom > (worst ? worst.h : 0)) worst = { h: x.top - cur.bottom, from: cur.bottom, to: x.top };
      if (!cur || x.top > cur.bottom) cur = { top: x.top, bottom: x.bottom }; else cur.bottom = Math.max(cur.bottom, x.bottom);
    }
    if (worst && worst.h > 240) {
      const y0 = window.scrollY; window.scrollTo(0, Math.max(0, worst.from + worst.h / 2 - innerHeight / 2));
      const el = document.elementFromPoint(VW / 2, worst.from + worst.h / 2 - window.scrollY) || document.body;
      window.scrollTo(0, y0);
      add('blank', 'FAIL', el, `页面 ${Math.round(worst.from)}–${Math.round(worst.to)}px 之间有 ${Math.round(worst.h)}px 高的空白，没有文字、图片、控件或数据标记`);
    }
  }
  if (want.has('section-gap')) {
    const heads = [...root.querySelectorAll('h2')].filter((h) => shown(h) && !h.closest('nav, aside, footer, dialog, [role="dialog"], header.nav') && !cardTitle(h));
    const it = contentItems(), gaps = [];
    for (const h of heads.slice(1)) {
      const blk = h.closest('.sec-head, .sh') || h;
      const b = blk.getBoundingClientRect(), top = b.top + SY;
      // only content in the heading's own column: a sticky SideToc beside the main column is not "above" it
      let prev = -Infinity; for (const x of it) if (x.right > b.left && x.left < b.right && x.bottom <= top + 1 && x.bottom > prev) prev = x.bottom;
      if (prev > -Infinity) gaps.push({ h, gap: top - prev });
    }
    if (gaps.length >= 3) {
      const s = gaps.map((g) => g.gap).sort((a, b) => a - b), med = s[Math.floor(s.length / 2)];
      for (const g of gaps) if (med > 0 && Math.abs(g.gap - med) > med * 0.25) add('section-gap', 'WARN', g.h, `章节上方间距 ${Math.round(g.gap)}px，与全页中位数 ${Math.round(med)}px 相差超过 25%`);
    }
  }

  // surface rules live in tools/surface/engine.js (the one implementation); run() calls it after this function
  return out;
}
"""


# Motion checks. One function, run in the page. opts: {mode, root}
MOTION_JS = r"""
(opts) => {
  const root = document.querySelector(opts.root || 'body') || document.body;
  const CS = (e, p) => getComputedStyle(e, p);
  const selOf = (el) => {
    if (!el || el.nodeType !== 1) return '';
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 4; e = e.parentElement) {
      let s = e.tagName.toLowerCase();
      if (e.id) { parts.unshift(s + '#' + e.id); break; }
      const c = (typeof e.className === 'string' ? e.className : (e.getAttribute('class') || '')).trim().split(/\s+/).filter(Boolean).slice(0, 2);
      if (c.length) s += '.' + c.join('.');
      parts.unshift(s);
    }
    return parts.join(' > ');
  };
  const textOf = (el) => (el && el.innerText ? el.innerText : el && el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const inRoot = (el) => el && el.nodeType === 1 && (root === document.body || root.contains(el));
  const STATUS = '.trace-dot, .ring-arc, [data-motion-status], [data-motion-status] *';
  const target = (a) => a.effect && a.effect.target;
  const loops = () => document.getAnimations().filter((a) => {
    const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
    return t && t.iterations === Infinity && a.playState === 'running' && inRoot(target(a));
  });
  const nameOf = (a) => a.animationName || a.transitionProperty || (a.id ? a.id : 'el.animate()');
  const out = [];
  const add = (check, sev, el, msg) => out.push({ check, sev, sel: selOf(el), text: textOf(el), msg });

  if (opts.mode === 'reduce') {
    for (const a of document.getAnimations()) {
      if (a.playState !== 'running' || !inRoot(target(a))) continue;
      add('motion-reduce', 'FAIL', target(a), `减弱动效下仍在播放：${nameOf(a)}`);
    }
    for (const e of [document.documentElement, document.body])
      if (CS(e).scrollBehavior === 'smooth') out.push({ check: 'motion-reduce', sev: 'FAIL', sel: e.tagName.toLowerCase(), text: '', msg: '减弱动效下仍是平滑滚动（scroll-behavior: smooth）' });
  }

  if (opts.mode === 'readable') {
    for (const el of root.querySelectorAll('*')) {
      if (el.closest('script, style, noscript, template, [aria-hidden="true"], .sr-only')) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const r = el.getBoundingClientRect(), c = CS(el);
      if (!r.width || !r.height || c.visibility === 'hidden') continue;
      let op = 1;
      for (let e = el; e && op >= 0.2; e = e.parentElement) op *= parseFloat(CS(e).opacity);
      if (op < 0.2) add('motion-readable', 'FAIL', el, `加载 ${opts.settle / 1000} 秒后不透明度 ${op.toFixed(2)}，文字看不清：页面的初始状态应当就是最终状态`);
    }
  }

  if (opts.mode === 'loops') {
    return loops().map((a) => ({ sel: selOf(target(a)), status: !!(target(a).closest && target(a).closest(STATUS)), name: nameOf(a) }));
  }

  if (opts.mode === 'token') {
    const css = CS(document.documentElement);
    const sec = (v) => { v = String(v).trim(); return v.endsWith('ms') ? parseFloat(v) / 1000 : parseFloat(v); };
    const okDur = ['--dur', '--dur-drawer', '--dur-loop'].map((n) => sec(css.getPropertyValue(n) || '0')).filter((x) => x > 0);
    if (!okDur.length) okDur.push(0.28, 0.35, 1.6);
    const curve = (v) => { const m = String(v).match(/cubic-bezier\(([^)]+)\)/); return m ? m[1].split(',').map((x) => +parseFloat(x).toFixed(3)).join(',') : String(v).trim(); };
    const ease = curve(css.getPropertyValue('--ease') || 'cubic-bezier(.2, .7, .2, 1)');
    const okEase = (v) => { const c = curve(v); return c === ease || c === 'linear'; };
    const fname = (f) => (f === 'ease' ? 'CSS 默认的 ease（transition 里漏写了缓动）' : f);
    const okD = (d) => d === 0 || okDur.some((x) => Math.abs(x - d) < 0.005);
    const seen = new Set();
    const flag = (el, what) => { const k = selOf(el) + what; if (seen.has(k)) return; seen.add(k); add('motion-token', 'WARN', el, what); };
    const split = (v) => String(v).split(/,(?![^(]*\))/).map((x) => x.trim());
    const look = (el, pseudo) => {
      const c = CS(el, pseudo), tag = pseudo ? ' ' + pseudo : '';
      const td = split(c.transitionDuration).map(sec), tf = split(c.transitionTimingFunction), tp = split(c.transitionProperty);
      td.forEach((d, i) => {
        if (!d || tp[i % tp.length] === 'none') return;
        if (!okD(d)) flag(el, `过渡时长 ${d}s 不是 token（${tp[i % tp.length]}${tag}）`);
        const f = tf[i % tf.length]; if (!okEase(f)) flag(el, `过渡缓动 ${fname(f)}，不是 token ease（${tp[i % tp.length]}${tag}）`);
      });
      if (c.animationName && c.animationName !== 'none') {
        const ad = split(c.animationDuration).map(sec), af = split(c.animationTimingFunction), an = split(c.animationName);
        an.forEach((n, i) => {
          const d = ad[i % ad.length]; if (d && !okD(d)) flag(el, `动画时长 ${d}s 不是 token（${n}${tag}）`);
          const f = af[i % af.length]; if (!okEase(f)) flag(el, `动画缓动 ${fname(f)}，不是 token ease 或 linear（${n}${tag}）`);
        });
      }
    };
    for (const el of root.querySelectorAll('*')) { look(el, null); look(el, '::before'); look(el, '::after'); }
    for (const a of document.getAnimations()) {
      if (a.animationName !== undefined || a.transitionProperty !== undefined || !inRoot(target(a))) continue;   // CSS ones are covered above
      const t = a.effect.getTiming(), d = (t.duration || 0) / 1000;
      if (d && !okD(d)) flag(target(a), `el.animate() 时长 ${d}s 不是 token`);
      if (!okEase(t.easing)) flag(target(a), `el.animate() 缓动 ${fname(t.easing)}，不是 token ease`);
    }
  }
  return out;
}
"""

# counts attribute changes (style, transform, SVG geometry) for a while: a script that keeps moving things
MUTATION_JS = r"""
(ms) => new Promise((done) => {
  let n = 0;
  const mo = new MutationObserver((list) => { for (const m of list) if (m.type === 'attributes') n++; });
  mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style', 'transform', 'd', 'x', 'y', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2', 'points', 'stroke-dashoffset', 'opacity'] });
  setTimeout(() => { mo.disconnect(); done(n); }, ms);
})
"""

PAUSE_JS = r"""
() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  let b = [...document.querySelectorAll('[data-motion-pause]')].find(vis);
  if (!b) b = [...document.querySelectorAll('button, [role="button"]')].find((e) => vis(e) && /暂停|pause/i.test((e.getAttribute('aria-label') || '') + ' ' + e.textContent));
  if (!b) return false;
  b.setAttribute('data-page-check-pause', '');
  return true;
}
"""


def motion(page, mode, root="body", settle=SETTLE_MS):
    """Motion checks in an already loaded page. mode: reduce | readable | token | pause.
    reduce runs under prefers-reduced-motion: reduce; the others under no-preference."""
    if mode != "pause":
        return page.evaluate(MOTION_JS, {"mode": mode, "root": root, "settle": settle})
    out = []
    loops = page.evaluate(MOTION_JS, {"mode": "loops", "root": root})
    moving = page.evaluate(MUTATION_JS, 1500)
    if not loops and moving <= 4:
        return out
    if not page.evaluate(PAUSE_JS):
        for x in [l for l in loops if not l["status"]][:3]:
            out.append({"check": "motion-pause", "sev": "FAIL", "sel": x["sel"], "text": "", "msg": f"无限循环的动画 {x['name']} 没有全页暂停按钮（WCAG 2.2.2）"})
        if moving > 4 and not any(not l["status"] for l in loops):
            out.append({"check": "motion-pause", "sev": "WARN", "sel": "body", "text": "", "msg": f"1.5 秒内脚本改动了 {moving} 次画面属性，又没有暂停按钮：人工确认它会自己停下，否则加 PauseMotion"})
        return out
    btn = page.locator("[data-page-check-pause]").first
    btn.click()
    page.wait_for_timeout(300)
    still = page.evaluate(MOTION_JS, {"mode": "loops", "root": root})
    for x in still[:3]:
        out.append({"check": "motion-pause", "sev": "FAIL", "sel": x["sel"], "text": "", "msg": f"按下暂停后 {x['name']} 仍在播放"})
    after = page.evaluate(MUTATION_JS, 1500)
    if after > 4:
        out.append({"check": "motion-pause", "sev": "FAIL", "sel": "body", "text": "", "msg": f"按下暂停后，脚本在 1.5 秒内仍改动了 {after} 次画面属性（暂停前 {moving} 次）"})
    btn.click()                      # restore
    page.wait_for_timeout(100)
    return out


def surface_findings(result):
    """Use the engine's verified, document-absolute CSS selector for each located finding."""
    out = []
    for issue in (*result["issues"], *result["diagnostics"]):
        out.append({"check": issue["ruleId"], "sev": issue["severity"], "sel": issue.get("nodeSelector") or "",
                    "text": issue.get("bLabel") or issue.get("label") or "", "msg": issue["message"]})
    for scope in result["scopes"]:
        out.extend(surface_findings(scope))
    return out


def surface(page, root="main", mode="strict", required=None):
    """Runs tools/surface/engine.js; returns (full result, findings)."""
    res = surface_engine.scan(page, root, mode=mode, required=required)
    return res, surface_findings(res)


def run(page, checks, root="body", links=True, surface_root=None, scans=None, surface_required=None):
    """Run checks on a loaded page and optionally collect the full surface result in scans."""
    found = page.evaluate(PAGE_JS, {"checks": [c for c in checks if c != "surface-gap"], "root": root, "links": links})
    if "surface-gap" in checks:
        selector = surface_root if surface_root is not None else ("main" if root == "body" else root)
        res, findings = surface(page, selector, required=surface_required)
        if scans is not None:
            scans.append(res)
        found.extend(findings)
    return found


# A successful scope does not hide a different scope in which the rules were inapplicable.
SURFACE_STATUS_ORDER = ["pass", "not-applicable", "review", "fail", "blocked"]


def surface_status(statuses):
    return max(statuses, key=SURFACE_STATUS_ORDER.index)


def scope_results(result, na_reason=None, parent_id=None):
    scope = result.get("scope") or {}
    scope_id = scope.get("id")
    status = result["scopeStatus"]
    scanned = result.get("coverage")
    evidence = None
    if status == "not-applicable" and scanned is not None and na_reason:
        evidence = {"reason": na_reason, "candidateCount": scanned["candidates"],
                    "surfaceCount": len(scanned["surfaces"]), "pairCount": scanned["pairCount"],
                    "controlPairCount": scanned["controlPairCount"], "executedRules": scanned["executedRules"],
                    "declaredContainers": scanned["declaredContainers"]}
    entry = {"id": scope_id, "parentId": parent_id, "status": status, "aggregateStatus": result["status"],
             "gatePassed": status == "pass" or evidence is not None}
    if evidence is not None:
        entry["notApplicableEvidence"] = evidence
    yield entry
    for child in result["scopes"]:
        yield from scope_results(child, na_reason, scope_id)


def scan_record(target, viewport, theme_requested, theme, browser, result, na_reason=None):
    scopes = list(scope_results(result, na_reason))
    status_reason = result.get("statusReason")
    if result["mode"] != "strict":
        status_reason = "strict-mode-required"
    elif not status_reason and theme_requested is not None and theme != theme_requested:
        status_reason = "theme-mismatch"
    status = "blocked" if status_reason else surface_status([scope["status"] for scope in scopes])
    return {"target": target, **viewport, "themeRequested": theme_requested, "theme": theme,
            "browser": f"chromium {browser.version}", "status": status, "statusReason": status_reason,
            "gatePassed": not status_reason and all(scope["gatePassed"] for scope in scopes),
            "scopes": scopes, "result": result}


def nonempty(value):
    if not value.strip():
        raise argparse.ArgumentTypeError("must not be empty")
    return value.strip()


def parse_widths(value):
    try:
        widths = list(dict.fromkeys(int(part) for part in value.split(",")))
        if any(width <= 0 for width in widths):
            raise ValueError
    except ValueError:
        raise argparse.ArgumentTypeError("expected a comma-separated list of positive CSS pixel widths") from None
    return widths


def parse_themes(value):
    themes = [part.strip() for part in value.split(",")]
    if any(theme not in {"day", "night"} for theme in themes):
        raise argparse.ArgumentTypeError("expected day, night, or day,night")
    return themes


def load_page(page, url, theme_requested, reduced_motion, settle):
    page.emulate_media(reduced_motion=reduced_motion)
    page.goto(url, wait_until="load")
    if theme_requested:
        page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme_requested)
    page.evaluate("() => document.fonts && document.fonts.ready")
    page.wait_for_timeout(settle)


def scan_views(args, url):
    findings, scans = [], []
    themes = dict.fromkeys(theme for batch in args.theme for theme in batch) if args.theme else [None]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        for theme_requested in themes:
            for width in args.widths:
                viewport = {"width": width, "height": 900 if width > 760 else 844}
                with browser.new_page(viewport=viewport) as page:
                    if args.strict_surface:
                        load_page(page, url, theme_requested, "no-preference", SETTLE_MS)
                        result, hits = surface(page, args.surface_root, required=args.surface_required)
                    else:
                        load_page(page, url, theme_requested, "reduce", 400)
                        raw = []
                        hits = run(page, CHECKS, surface_root=args.surface_root, scans=raw,
                                   surface_required=args.surface_required) + motion(page, "reduce")
                        result = raw[0]
                    theme = page.evaluate("() => document.documentElement.getAttribute('data-theme')")
                view = scan_record(args.target, viewport, theme_requested, theme, browser, result, args.allow_surface_na)
                scans.append(view)
                if not args.strict_surface:
                    with browser.new_page(viewport=viewport) as page:
                        load_page(page, url, theme_requested, "no-preference", SETTLE_MS)
                        hits.extend(motion(page, "readable"))
                        if width == args.widths[0]:
                            hits.extend(motion(page, "token") + motion(page, "pause"))
                # Deduplicate within this view only, so another viewport or theme retains its finding.
                unique = {}
                for finding in hits:
                    key = (finding["check"], finding["sev"], finding["sel"], finding["msg"])
                    unique.setdefault(key, finding)
                findings.extend(dict(f, width=width, theme=theme) for f in unique.values())
        browser.close()
    return findings, scans


def print_finding(finding):
    print(f"{finding['sev']} {finding['check']} · {finding['width']}px · "
          f"{finding['theme'] or '(data-theme absent)'} · {finding['sel']} “{finding['text']}” · {finding['msg']}")


def print_strict(report, target):
    for finding in report["findings"]:
        print_finding(finding)
    for scan in report["scans"]:
        theme = scan["theme"] or "(data-theme absent)"
        heading = f"{scan['width']}px · {theme} · {scan['status'].upper()}"
        if scan["statusReason"]:
            heading += f" ({scan['statusReason']})"
        print(heading)
        if scan["statusReason"] == "theme-mismatch":
            print(f"  Requested data-theme {scan['themeRequested']} but observed {theme}")
        for scope in scan["scopes"]:
            root = scope["id"] or scan["result"]["options"]["root"]
            message = f"  {root} · {scope['status'].upper()}"
            if scope.get("notApplicableEvidence"):
                message += f" · allowed ({scope['notApplicableEvidence']['reason']})"
            print(message)
    gate = "gate passed" if report["gatePassed"] else "gate failed"
    print(f"{target} · strict surface {gate} · {report['status'].upper()}")


def print_legacy(findings, scans, args):
    for finding in findings:
        print_finding(finding)
    fails = sum(f["sev"] == "FAIL" for f in findings)
    warns = len(findings) - fails
    surface = "/".join(dict.fromkeys(s["status"].upper() for s in scans))

    def mark(check):
        n = sum(f["check"] == check and f["sev"] == "FAIL" for f in findings)
        w = sum(f["check"] == check and f["sev"] == "WARN" for f in findings)
        return f"{check} " + (f"{n} FAIL" if n else f"{w} WARN" if w else "PASS")

    print(" · ".join([*(mark(c) for c in CHECKS if c != "surface-gap"),
                     f"surface {surface}", *(mark(c) for c in MOTION_CHECKS)]))
    print(f"{args.target} · {'/'.join(map(str, args.widths))}px · {fails} FAIL · {warns} WARN")


def main():
    parser = argparse.ArgumentParser(description="Check a rendered page against the Tight Surface rules.",
                                     allow_abbrev=False)
    parser.add_argument("target", help="local HTML file or URL")
    parser.add_argument("--widths", type=parse_widths, default=WIDTHS, help="CSS px widths (default 1440,390,320)")
    parser.add_argument("--theme", action="append", type=parse_themes, help="day, night, or day,night")
    parser.add_argument("--json", action="store_true", help="write findings or the strict report as JSON")
    parser.add_argument("--surface-root", type=nonempty, default="main", help="scan-root CSS selector (default main)")
    parser.add_argument("--surface-required", type=nonempty, metavar="SELECTOR", action="append",
                        help="require every matched surface instance; repeat for multiple selectors")
    parser.add_argument("--coverage", type=Path, help="write raw scan coverage and per-view statuses as JSON")
    parser.add_argument("--strict-surface", action="store_true", help="gate every surface scan and discovered scope")
    parser.add_argument("--allow-surface-na", type=nonempty, metavar="REASON",
                        help="accept measured N/A scopes with this documented reason")
    if len(sys.argv) == 1:
        parser.print_help()
        return 0
    args = parser.parse_args()
    if args.allow_surface_na and not args.strict_surface:
        parser.error("--allow-surface-na requires --strict-surface")
    path = Path(args.target)
    if "://" in args.target:
        url = args.target
    elif path.is_file():
        url = path.absolute().as_uri()
    else:
        parser.exit(1, f"page_check: {args.target} not found\n")
    try:
        findings, scans = scan_views(args, url)
    except PlaywrightError as error:
        parser.exit(1, f"page_check: {error}\n")
    report = {"schemaVersion": 1 if args.strict_surface else 2,
              "engineVersion": scans[0]["result"]["engineVersion"],
              "engineSha256": surface_engine.engine_sha256(), "scans": scans}
    if args.strict_surface:
        report.update(status=surface_status([scan["status"] for scan in scans]),
                      gatePassed=all(scan["gatePassed"] for scan in scans), findings=findings)
    if args.coverage:
        try:
            with args.coverage.open("w", encoding="utf-8") as output:
                json.dump(report, output, ensure_ascii=False, indent=1)
                output.write("\n")
        except OSError as error:
            parser.exit(1, f"page_check: cannot write coverage: {error}\n")
    if args.strict_surface:
        if args.json:
            print(json.dumps(report, ensure_ascii=False, indent=1))
        else:
            print_strict(report, args.target)
        return int(not report["gatePassed"])
    if args.json:
        print(json.dumps([{key: value for key, value in f.items() if key != "theme"} for f in findings],
                         ensure_ascii=False, indent=1))
    else:
        print_legacy(findings, scans, args)
    return int(any(f["sev"] == "FAIL" for f in findings))


if __name__ == "__main__":
    sys.exit(main())
