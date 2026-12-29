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
  const feedback = document.querySelector('#feedback');
  const message = document.querySelector('#message');
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'keyup', 'click', 'focusin', 'input']) {
    document.addEventListener(type, event => {
      events.push({ type, time: performance.now(), trusted: event.isTrusted, pointer: event.pointerType,
        x: event.clientX, y: event.clientY, key: event.key, alt: event.altKey,
        target: event.target.id || event.target.value, path: event.composedPath().map(e => e.id || e.nodeName) });
    }, true);
  }
  new MutationObserver(records => {
    events.push({ type: 'update', time: performance.now(), ...feedback.dataset, text: message.textContent,
      announcements: records.filter(r => r.target === message).length,
      busy: document.querySelector('#work').getAttribute('aria-busy'),
      value: document.querySelector('#progress').getAttribute('aria-valuenow'),
      amount: document.querySelector('#amount').textContent, focus: document.activeElement.id, loop: document.querySelector('[data-loop]')?.dataset.loader });
  }).observe(feedback, { subtree: true, childList: true, attributeFilter: ['data-state', 'aria-valuenow'] });
}

async function exercise(page, log) {
  const at = selector => page.locator(selector);
  const generate = at('#generate');
  const cancel = at('#cancel');
  const state = name => at(`#feedback[data-state="${name}"]`).waitFor();
  const tab = log.engine === 'webkit' ? 'Alt+Tab' : 'Tab';
  async function reach(control, reverse = false) {
    for (let i = 0; i < 12; i++) {
      if (await control.evaluate(el => el === document.activeElement)) break;
      await page.keyboard.press(reverse ? 'Shift+' + tab : tab);
    }
    const focus = await control.evaluate(el => ({ id: el.id, visible: el.matches(':focus-visible'),
      outline: getComputedStyle(el).outline, active: el === document.activeElement }));
    log.focus.push(focus);
    assert.ok(focus.visible && focus.active && /2px/.test(focus.outline));
  }
  async function snapshot(step) {
    const row = await page.evaluate(() => {
      const byId = id => document.getElementById(id);
      const button = byId('generate');
      const box = button.getBoundingClientRect();
      return { ...byId('feedback').dataset, message: byId('message').textContent, origin: byId('origin').textContent,
        result: byId('markdown').textContent, focus: document.activeElement.id, box: box.toJSON(),
        hit: document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.id,
        busy: byId('work').getAttribute('aria-busy'), pressed: button.hasAttribute('data-pressed'),
        statusOutsideBusy: !byId('message').closest('[aria-busy]'), loops: document.querySelectorAll('[data-loop]').length,
        graphics: [...document.querySelectorAll('#indicator, .choices .glyph')].every(e => e.getAttribute('aria-hidden') === 'true'),
        visibleMarks: [...document.querySelectorAll('.status-ring path')].filter(el => el.getClientRects().length).map(el => el.classList[0]),
        progress: byId('progress').getAttribute('aria-valuenow'), value: byId('progress').getAttribute('value'),
        unit: byId('progress').getAttribute('aria-valuetext'), amount: byId('amount').textContent };
    });
    log.steps[step] = row;
    assert.equal(row.hit, 'generate');
    assert.ok(row.statusOutsideBusy && row.graphics);
    assert.equal(row.value, row.progress);
    assert.equal(row.unit, row.amount || null);
    if (step !== 'idle') assert.deepEqual(row.box, log.steps.idle.box);
    if (row.state === 'Pending') {
      assert.equal(row.busy, 'true');
      assert.equal(row.loops, 1);
      assert.equal(row.amount, row.progress === null ? '' : row.progress + '%');
    } else {
      assert.equal(row.busy, 'false');
      assert.equal(row.loops, 0);
      assert.equal(row.progress, null);
    }
    return row;
  }

  await state('Idle');
  await page.evaluate(observe);
  const idle = await snapshot('idle');
  assert.equal(idle.attempt, '');
  const { x, y, width, height } = idle.box;
  const center = [x + width / 2, y + height / 2];
  await page.mouse.move(...center);
  await page.mouse.down();
  assert.ok((await snapshot('press')).pressed);
  await page.mouse.move(x - 14, center[1], { steps: 4 });
  assert.equal((await snapshot('outside')).pressed, false);
  await page.mouse.move(...center);
  await page.mouse.up();
  assert.equal((await snapshot('dragBack')).state, 'Idle');
  await page.mouse.click(...center);
  await state('Pending');
  const first = await snapshot('started');
  await page.mouse.click(...center);
  assert.equal((await snapshot('duplicate')).attempt, first.attempt);
  await reach(cancel);
  await page.keyboard.press('Space');
  await state('Cancelled');
  const stopped = await snapshot('cancelled');
  assert.equal(stopped.focus, 'cancel');
  assert.match(stopped.message, /已取消/);
  assert.deepEqual(stopped.visibleMarks, ['ring-stop']);
  await reach(generate);
  await page.keyboard.press('Enter');
  await state('Pending');
  const retry = await snapshot('retry');
  assert.equal(retry.operation, first.operation);
  assert.notEqual(retry.attempt, first.attempt);
  await cancel.click();
  await state('Cancelled');
  const stoppedAgain = await snapshot('cancelledAgain');
  await at('#baseline').fill('x');
  await reach(generate);
  await page.keyboard.press('Space');
  await state('Error');
  const error = await snapshot('error');
  assert.match(error.message, /失败.*基准组.*请输入/);
  assert.deepEqual(error.visibleMarks, ['ring-no']);
  log.errorAX = await at('main').ariaSnapshot();
  await reach(at('#baseline'), true);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('1 2');
  await reach(at('#comparison'));
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('3 4');
  await reach(generate);
  await page.keyboard.press('Enter');
  await state('Success');
  const ok = await snapshot('success');
  assert.equal(ok.operation, first.operation);
  assert.equal(ok.focus, 'generate');
  assert.match(ok.message, /报告已生成/);
  assert.deepEqual(ok.visibleMarks, ['ring-ok']);
  assert.match(ok.result, /1\.50 毫秒[\s\S]*3\.50 毫秒[\s\S]*2 \/ 6（33\.33%）/);
  log.successAX = await at('main').ariaSnapshot();
  assert.match(log.successAX, /status: 报告已生成/);
  await at('#comparison').fill('4 5');
  assert.match((await snapshot('modified')).origin, /修改前/);
  await generate.click();
  await state('Success');
  const next = await snapshot('updated');
  assert.notEqual(ok.operation, next.operation);
  assert.match(next.result, /4\.50 毫秒/);
  await at('#reset').click();
  assert.equal((await snapshot('cleared')).result, '');
  assert.equal(log.workers.length, 5);
  assert.match(log.errorAX, /status: 生成失败/);
  assert.match(log.successAX, /button "生成报告"/);
  const updates = await page.evaluate(() => window.events.filter(e => e.type === 'update'));
  assert.ok(updates.some(e => e.state === 'Retrying'));
  assert.ok(updates.some(e => e.state === 'Pending' && e.value === null && e.amount === ''));
  for (const terminal of [stopped, stoppedAgain, error, ok, next]) {
    const rows = updates.filter(e => e.attempt === terminal.attempt && e.state === terminal.state);
    assert.equal(rows.reduce((n, e) => n + e.announcements, 0), 1);
  }
}

for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch();
  try {
    for (const adapter of ['native', 'react']) {
      const key = engine.name() + '-' + adapter;
      const log = { engine: engine.name(), adapter, version: browser.version(), steps: {}, focus: [], errors: [], workers: [] };
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.setDefaultTimeout(5000);
      page.on('pageerror', error => log.errors.push(error.stack));
      page.on('worker', worker => log.workers.push(worker.url()));
      try {
        target.search = new URLSearchParams({ adapter, theme: 'night' });
        await page.goto(target.href);
        await exercise(page, log);
        assert.deepEqual(log.errors, []);
        log.status = 'PASS';
      } catch (error) {
        process.exitCode = 1;
        log.status = 'FAIL';
        log.failure = error.stack;
        await page.screenshot({ path: `${directory}/${key}-failure.png` }).catch(() => {});
      } finally {
        log.events = await page.evaluate(() => window.events).catch(() => null);
        await writeFile(`${directory}/${key}.json`, JSON.stringify(log, null, 2));
        console.log(key, log.status, log.failure ?? '');
        await page.close();
      }
    }
  } finally { await browser.close(); }
}
