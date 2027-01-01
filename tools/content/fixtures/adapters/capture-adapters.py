"""Capture equivalent rendered controls and one actual wheel at each adapter."""

import argparse
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import platform
from threading import Thread

from playwright.sync_api import sync_playwright


OBSERVE = r'''() => {
  const rect = r => r.toJSON();
  const field = id => {
    const control = document.getElementById(id);
    const labels = Array.from(control.labels).map(label => {
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      const text = [];
      for (let node; (node = walker.nextNode());) {
        if (!node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const element = node.parentElement;
        const style = getComputedStyle(element);
        text.push({ text: node.textContent, ranges: Array.from(range.getClientRects(), rect),
          style: { clip: style.clip, overflow: style.overflow, position: style.position },
          box: rect(element.getBoundingClientRect()) });
      }
      return { mode: label.htmlFor, control: label.control?.id, text, html: label.outerHTML };
    });
    return { html: control.outerHTML, labels };
  };
  const anchor = id => {
    const a = document.getElementById(id);
    return { html: a.outerHTML, target: document.getElementById(a.hash.slice(1))?.id ?? null };
  };
  const textBox = id => {
    const box = document.getElementById(id);
    const range = document.createRange();
    range.selectNodeContents(box);
    return { box: rect(box.getBoundingClientRect()), ranges: Array.from(range.getClientRects(), rect) };
  };
  const body = getComputedStyle(document.body);
  return {
    product_theme: document.documentElement.dataset.theme,
    calculated_color_scheme: getComputedStyle(document.documentElement).colorScheme,
    foreground: body.color, background: body.backgroundColor,
    system_color_scheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    viewport: { width: innerWidth, height: innerHeight, documentWidth: document.documentElement.scrollWidth },
    visible: field('visible-label'), hidden: field('hidden-label'),
    exists: anchor('existing-anchor'), missing: anchor('missing-anchor'),
    wrapped: textBox('wrapped-run'), clipped: textBox('clipped-run'),
  };
}'''

SCROLL = r'''() => {
  const scroller = document.querySelector('#results');
  const terminal = scroller.querySelector('.terminal');
  return { left: scroller.scrollLeft, width: scroller.scrollWidth, client: scroller.clientWidth,
    scroller: scroller.getBoundingClientRect().toJSON(), terminal: terminal.getBoundingClientRect().toJSON(),
    text: terminal.textContent, events: window.proofEvents ?? [] };
}'''

WHEEL_START = r'''() => {
  window.proofEvents = [];
  document.getElementById('results').addEventListener('wheel', ev => {
    window.proofEvents.push({ trusted: ev.isTrusted, deltaX: ev.deltaX, deltaY: ev.deltaY });
  }, { passive: true });
}'''


def run(root, output):
    output.mkdir(parents=True, exist_ok=True)
    handler = functools.partial(SimpleHTTPRequestHandler, directory=root)
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        url = f'http://127.0.0.1:{server.server_port}'
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                for engine in (pw.chromium, pw.webkit):
                    with engine.launch() as browser:
                        for adapter in ('native', 'kumo', 'base-ui'):
                            for width in (320, 1440):
                                for theme in ('day', 'night'):
                                    state = f'{engine.name}-{adapter}-{width}-{theme}'
                                    with browser.new_page(viewport={'width': width, 'height': 850}, color_scheme='dark' if theme == 'day' else 'light') as page:
                                        exceptions = []
                                        page.on('pageerror', lambda error: exceptions.append(str(error)))
                                        page.goto(f'{url}/{adapter}.html?theme={theme}', wait_until='load')
                                        if adapter != 'native':
                                            page.wait_for_selector('html[data-fixture-ready="true"]')
                                        page.wait_for_function("document.fonts.status === 'loaded'")
                                        if exceptions:
                                            raise AssertionError(exceptions)
                                        measured = page.evaluate(OBSERVE)
                                        measured['visible_name'] = page.locator('#visible-label').aria_snapshot()
                                        measured['hidden_name'] = page.locator('#hidden-label').aria_snapshot()
                                        assert measured['product_theme'] == theme
                                        assert measured['calculated_color_scheme'] == ('light' if theme == 'day' else 'dark')
                                        assert measured['calculated_color_scheme'] != measured['system_color_scheme']
                                        assert measured['background'] == ('rgb(244, 246, 249)' if theme == 'day' else 'rgb(10, 13, 20)')
                                        assert 'Run ID' in measured['visible_name'] and 'Owner' in measured['hidden_name']
                                        visible = measured['visible']['labels'][0]['text'][0]
                                        hidden = measured['hidden']['labels'][0]['text'][0]
                                        assert visible['box']['width'] > 1 and visible['box']['height'] > 1
                                        assert hidden['box']['width'] == hidden['box']['height'] == 1
                                        assert hidden['style']['clip'] == 'rect(0px, 0px, 0px, 0px)'
                                        assert measured['exists']['target'] == 'run-summary' and measured['missing']['target'] is None
                                        assert len(measured['wrapped']['ranges']) > 1
                                        assert measured['clipped']['ranges'][0]['right'] > measured['clipped']['box']['right']
                                        assert measured['viewport']['documentWidth'] == width
                                        measured['table_before'] = page.evaluate(SCROLL)
                                        if width == 320 and theme == 'day':
                                            page.evaluate(WHEEL_START)
                                            page.locator('#results').hover()
                                            page.mouse.wheel(650, 0)
                                            page.wait_for_function('''() => {
                                              const e = document.querySelector('#results');
                                              return e.scrollLeft >= e.scrollWidth - e.clientWidth - 1;
                                            }''')
                                            measured['table_after_real_wheel'] = page.evaluate(SCROLL)
                                            after = measured['table_after_real_wheel']
                                            assert any(event['trusted'] for event in after['events'])
                                            assert after['scroller']['right'] >= after['terminal']['right']
                                        payload = {'kind': 'adapter measurement', 'adapter': adapter,
                                                   'os': platform.platform(), 'engine': engine.name,
                                                   'version': browser.version, 'url': page.url, 'result': measured}
                                        (output / f'{state}.json').write_text(json.dumps(payload, indent=2) + '\n')
                                        print(state, 'PASS', flush=True)
        finally:
            server.shutdown()


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('dist', type=Path)
    cli.add_argument('output', type=Path)
    args = cli.parse_args()
    run(args.dist, args.output)
