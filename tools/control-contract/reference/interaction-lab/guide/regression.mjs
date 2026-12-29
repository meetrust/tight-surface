import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, webkit, firefox } from 'playwright';

const [url, directory] = process.argv.slice(2);
const target = new URL(url);
assert.equal(target.protocol, 'http:');
assert.equal(target.hostname, '127.0.0.1');
await mkdir(directory);

function observe() {
  const events = window.events = [];
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'keyup', 'click', 'input', 'change', 'focusin', 'hashchange', 'toggle']) {
    window.addEventListener(type, event => {
      const t = event.target;
      events.push({ type, time: performance.now(), trusted: event.isTrusted, pointer: event.pointerType,
        x: event.clientX, y: event.clientY, key: event.key, alt: event.altKey, hash: location.hash,
        target: t.id || t.nodeName, value: t.value, path: event.composedPath().map(e => e.id || e.hash || e.nodeName) });
    }, true);
  }
  new MutationObserver(() => events.push({ type: 'count', time: performance.now(),
    value: document.querySelector('#total').textContent })).observe(document.querySelector('#total'), { childList: true });
}

async function exercise(page, log) {
  const tab = log.engine === 'webkit' ? 'Alt+Tab' : 'Tab';
  const press = key => page.keyboard.press(key);
  const at = selector => page.locator(selector);
  const shown = selector => at(selector).waitFor();
  const link = id => at(`.entry[href="#${id}"]`);
  const group = name => page.getByLabel(name, { exact: true }).check();
  const settle = () => page.evaluate(async () => {
    const running = () => document.getAnimations().filter(a => a.playState === 'running' || a.pending);
    while (running().length) await Promise.allSettled(running().map(a => a.finished));
  });
  async function check(step, ids) {
    const row = await page.evaluate(() => {
      const find = s => document.querySelector(s);
      const active = document.activeElement;
      const rect = active.getBoundingClientRect();
      const at = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      const detail = find('article:not([hidden])');
      return { time: performance.now(), url: location.href, history: history.length, term: find('#query').value,
        family: find('#families :checked').value, expanded: find('#directory').getAttribute('aria-expanded'),
        ids: [...document.querySelectorAll('#rows ul li:not([hidden]) a')].map(a => a.hash.slice(1)),
        count: find('#total').textContent, digits: find('.roll').textContent, empty: !find('#empty').hidden,
        id: detail?.querySelector('h2').id, view: detail?.querySelector('[role=tabpanel]:not([hidden])').getAttribute('aria-labelledby'),
        selected: find('[role=tab][aria-selected=true]').id, open: detail?.querySelector('details').open,
        focus: active.id || active.hash || active.tagName, tag: active.tagName, outline: getComputedStyle(active).outline,
        keyboard: active.matches(':focus-visible'), hit: active.contains(at), rect: rect.toJSON(),
        live: document.getAnimations().map(a => [a.effect.target.tagName, a.transitionProperty, a.currentTime]),
        copies: document.querySelectorAll('.exit').length,
        isolated: [...document.querySelectorAll('.exit')].every(node => node.inert &&
          node.getAttribute('aria-hidden') === 'true' && !node.querySelector('[href]') &&
          getComputedStyle(node).pointerEvents === 'none') };
    });
    log.steps[step] = row;
    assert.deepEqual(row.ids, ids.map(id => 'IR-' + String(id).padStart(2, '0')));
    assert.equal(row.count, `显示 ${ids.length} / 25 项`);
    assert.equal(row.digits, String(ids.length));
    assert.equal(row.empty, ids.length === 0);
    assert.ok(row.isolated);
    if (row.id) assert.equal(row.view, row.selected);
    return row;
  }

  const all = Array.from({ length: 25 }, (_, i) => i + 1);
  const spatial = [15, 16, 17, 18, 19];
  const transitions = [16, 17, 19, 20, 21, 23];
  const initial = await check('initial', all);
  assert.equal(initial.live.length, 0);
  for (const [term, ids] of [['IR-1', all.slice(9, 19)], ['IR-15', [15]], ['IR-26', []]]) {
    await at('#query').fill(term);
    const row = await check(term, ids);
    assert.equal(row.history, initial.history);
  }
  await at('#clear').click();
  await settle();
  assert.equal((await check('clear', all)).focus, 'query');
  for (const [term, ids] of [['重排', [15]], ['ir-15', [15]], ['[', []]]) {
    await at('#query').fill(term);
    await check(term, ids);
  }
  await settle();
  await at('#clear').click();
  await press(tab);
  await press(tab);
  const directory = await check('directory', all);
  assert.ok(directory.focus === 'directory' && directory.keyboard && directory.hit && directory.outline.includes('2px'));
  await press(tab);
  assert.equal((await check('first-after-empty', all)).focus, '#IR-01');
  await press('Shift+' + tab);
  await press('Space');
  await group('Spatial');
  await settle();
  assert.equal((await check('spatial', spatial)).expanded, 'true');
  await link('IR-15').hover();
  await settle();
  await check('hover', spatial);
  await page.mouse.move(1, 1);
  await settle();
  await press(tab);
  const focus = await check('link', spatial);
  assert.ok(focus.focus === '#IR-15' && focus.keyboard && focus.hit && focus.outline.includes('2px'));
  await press('Enter');
  await shown('#IR-15');
  const opened = await check('opened', spatial);
  assert.equal(opened.tag, 'H2');
  assert.equal(opened.focus, 'IR-15');
  assert.equal(opened.id, 'IR-15');
  await press(tab);
  for (const [key, id] of [['ArrowRight', 'checks'], ['ArrowLeft', 'usage'], ['End', 'checks'], ['Home', 'usage'], ['End', 'checks']]) {
    await press(key);
    const row = await check(key + '-' + log.keys++, spatial);
    assert.equal(row.focus, id);
    assert.equal(row.selected, id);
  }
  await press(tab);
  assert.equal((await check('panel', spatial)).focus, 'IR-15-checks');
  await press(tab);
  await press('Space');
  assert.equal((await check('misuse', spatial)).open, true);
  await settle();
  await press(tab);
  assert.equal((await check('inside', spatial)).focus, '#catalog');
  await press('Shift+' + tab);
  await press('Enter');
  assert.equal((await check('fold', spatial)).open, false);
  await press(tab);
  assert.notEqual((await check('tab-after-close', spatial)).focus, '#catalog');
  await page.goBack();
  await shown('#catalog');
  const back = await check('back', spatial);
  assert.equal(back.family, 'Spatial');
  assert.equal(back.focus, '#IR-15');
  await page.goForward();
  await shown('#IR-15');
  assert.equal((await check('forward', spatial)).id, 'IR-15');
  await at('#back').click();
  await shown('#query');
  await at('#clear').click();
  await at('#query').fill('Transition');
  await settle();
  await check('six', transitions);
  await group('Spatial');
  await check('three', [16, 17, 19]);
  await group('全部');
  await settle();
  const restored = await check('restored', transitions);
  assert.equal(restored.live.length + restored.copies, 0);
  await link('IR-16').click();
  await shown('#IR-16');
  await page.goBack();
  await shown('#query');
  const end = await check('return-query', transitions);
  assert.equal(end.term, 'Transition');
  assert.equal(end.focus, '#IR-16');
}

for (const [engine, api] of Object.entries({ chromium, webkit, firefox })) {
  const browser = await api.launch();
  try {
    for (const adapter of ['native', 'react']) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const log = { engine, adapter, version: browser.version(), steps: {}, keys: 0, errors: [] };
      page.on('pageerror', error => log.errors.push(error.stack));
      try {
        target.searchParams.set('adapter', adapter);
        await page.goto(target.href);
        await page.waitForSelector('main[data-guide]');
        await page.evaluate(observe);
        await exercise(page, log);
        assert.deepEqual(log.errors, []);
      } catch (error) {
        log.failure = error.stack;
        process.exitCode = 1;
      } finally {
        log.events = await page.evaluate(() => window.events);
        await writeFile(`${directory}/${engine}-${adapter}.json`, JSON.stringify(log, null, 2));
        console.log(engine, adapter, Object.keys(log.steps).at(-1), log.failure || 'PASS');
        await page.close();
      }
    }
  } finally { await browser.close(); }
}
