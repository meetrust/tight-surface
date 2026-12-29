import assert from 'node:assert/strict';
import { keyboardFocus, overlaps, verifyReadable } from './context-regression.mjs';

const rows = [
  ['run-a-local', 'Run A · Local', 'local', 12],
  ['run-a-remote', 'Run A · Remote', 'remote', 8],
  ['run-b-local', 'Run B · Local', 'local', 8],
  ['run-c-remote', 'Run C · Remote', 'remote', 4],
  ['run-b-remote', 'Run B · Remote', 'remote', 0],
  ['run-c-local', 'Run C · Local', 'local', null],
];
const table = [['Run', 'Local', 'Remote'], ['Run A', '12', '8'], ['Run B', '8', '0'], ['Run C', 'Missing', '4']];
const legend = [['local', 'Local · 20 requests'], ['remote', 'Remote · 12 requests']];
const value = count => count === null ? 'Missing' : `${count} requests`;

function readChart() {
  const figure = document.querySelector('.request-figure');
  const box = element => element.getBoundingClientRect().toJSON();
  const shown = element => element.getClientRects().length > 0;
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const luminance = ([r, g, b]) => [r, g, b].map(channel => {
    const level = channel / 255;
    return level <= .04045 ? level / 12.92 : ((level + .055) / 1.055) ** 2.4;
  }).reduce((sum, level, index) => sum + level * [.2126, .7152, .0722][index], 0);
  function paint(color) {
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    return [...canvas.getImageData(0, 0, 1, 1).data];
  }
  function appearance(element) {
    const style = getComputedStyle(element);
    const ancestry = [];
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      const current = getComputedStyle(ancestor);
      ancestry.unshift([ancestor.id || ancestor.classList.value || ancestor.localName, Number(current.opacity), current.backgroundColor]);
    }
    canvas.clearRect(0, 0, 1, 1);
    for (const [, , background] of ancestry) paint(background);
    const background = [...canvas.getImageData(0, 0, 1, 1).data];
    const foreground = paint(style.color);
    const levels = [luminance(background), luminance(foreground)];
    return { ancestry, color: style.color, background, contrast: (Math.max(...levels) + .05) / (Math.min(...levels) + .05),
      opacity: ancestry.reduce((product, [, opacity]) => product * opacity, 1), size: parseFloat(style.fontSize) };
  }
  const seriesColors = [0, 1].map(index => {
    canvas.clearRect(0, 0, 1, 1);
    const [r, g, b] = paint(getComputedStyle(figure).getPropertyValue(`--l${index}`).trim());
    return `rgb(${r}, ${g}, ${b})`;
  });
  function sample(button) {
    const style = getComputedStyle(button);
    const track = button.querySelector('.chart-track');
    const fill = button.querySelector('.chart-fill');
    const swatch = button.querySelector('.chart-swatch');
    const graphic = fill ?? swatch;
    return { id: button.id, shown: shown(button), box: box(button), pressed: button.getAttribute('aria-pressed'),
      text: [...button.children].filter(element => element.textContent).map(element => element.textContent),
      track: track ? box(track) : null, fill: fill ? box(fill) : null,
      missingStyle: track ? getComputedStyle(track).borderBottomStyle : null,
      background: style.backgroundColor, border: style.borderTopStyle, borderColor: style.borderTopColor,
      graphic: graphic ? { actual: getComputedStyle(graphic).backgroundColor, opacity: appearance(graphic).opacity } : null,
    };
  }
  const status = document.getElementById('chart-status');
  const axis = document.getElementById('chart-axis');
  const active = document.activeElement;
  const rect = box(active);
  const style = getComputedStyle(active);
  const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const table = document.getElementById('request-data');
  const bounds = box(figure.closest('main'));
  return {
    theme: document.documentElement.dataset.theme, forced: matchMedia('(forced-colors: active)').matches,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, width: innerWidth, height: innerHeight,
    scrollWidth: document.documentElement.scrollWidth, figure: bounds, animations: figure.getAnimations({ subtree: true }).length,
    table: [...table.rows].map(row => [...row.cells].map(cell => cell.textContent)),
    headers: [...table.querySelectorAll('th')].map(cell => [cell.scope, cell.textContent]),
    caption: table.caption.textContent, source: document.getElementById('chart-source').textContent.trim(),
    status: status.textContent, axis: shown(axis) ? [...axis.children].map(element => element.textContent) : null,
    seriesColors, legend: [...figure.querySelectorAll('.fig-key button')].map(sample),
    bars: [...figure.querySelectorAll('.bar-list button')].map(sample),
    text: [...document.querySelectorAll('.chart-page :is(h2, figcaption p, #chart-status, .bars-axis span, button > span, caption, th, td)')]
      .filter(element => shown(element) && element.textContent.trim()).map(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return { text: element.textContent.trim(), bounds: box(element), rect: range.getBoundingClientRect().toJSON(), ...appearance(element) };
      }),
    focus: { id: active.id, visible: active.matches(':focus-visible'), hit: !!hit && active.contains(hit),
      outline: [style.outlineWidth, style.outlineStyle, style.outlineColor, style.outlineOffset] },
    resources: performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource'))
      .map(entry => ({ path: new URL(entry.name).pathname, type: entry.entryType, transfer: entry.transferSize,
        encoded: entry.encodedBodySize, decoded: entry.decodedBodySize })),
  };
}

async function verify(page, evidence, checkpoint, enabled = ['local', 'remote'], selected = null, staticOnly = false) {
  const state = await page.evaluate(readChart);
  evidence.steps[checkpoint] = state;
  assert.equal(state.scrollWidth, state.width, checkpoint + ': no page horizontal overflow');
  assert.equal(state.animations, 0, checkpoint + ': synchronous feedback');
  assert.deepEqual(state.table, table, 'Authoritative static table values and series relationships');
  assert.deepEqual(state.headers, [['col', 'Run'], ['col', 'Local'], ['col', 'Remote'],
    ['row', 'Run A'], ['row', 'Run B'], ['row', 'Run C']]);
  assert.equal(state.caption, 'All runs (requests)');
  assert.match(state.source, /Source: synthetic Interaction Lab fixture.*for one run and series/s);
  assert.match(state.source, /Missing means a count was not recorded\. Totals sum recorded requests\./);
  for (const [index, sample] of state.text.entries()) {
    verifyReadable(sample, false, sample.text);
    const { bounds, rect } = sample;
    const inset = 1;
    assert.ok(rect.width > 0 && rect.left >= Math.max(state.figure.left, bounds.left) - inset &&
      rect.right <= Math.min(state.figure.right, bounds.right) + inset &&
      rect.top >= bounds.top - inset && rect.bottom <= bounds.bottom + inset, 'Unclipped text: ' + sample.text);
    assert.ok(state.text.slice(index + 1).every(other => !overlaps(rect, other.rect)), 'Separated labels: ' + sample.text);
  }
  if (staticOnly) {
    assert.equal(state.theme, 'night');
    assert.deepEqual([state.bars, state.legend, state.axis, state.status], [[], [], null, '']);
    return state;
  }
  assert.equal(state.theme, evidence.theme);
  const visible = rows.filter(row => enabled.includes(row[2]));
  const total = visible.reduce((sum, row) => sum + (row[3] ?? 0), 0);
  const selection = rows.find(row => row[0] === selected);
  const detail = selection ? `Selected: ${selection[1]} · ${value(selection[3])}.` : 'No run selected.';
  assert.equal(state.status, enabled.length ? `Shown total: ${total} requests. ${detail}` : 'No series shown. No run selected.');
  assert.deepEqual(state.axis, enabled.length ? ['0', '12 requests'] : null);
  assert.deepEqual(state.bars.map(bar => bar.id), rows.map(([id]) => id), 'Stable descending order and tied observations');
  assert.deepEqual(state.bars.filter(bar => bar.shown).map(bar => bar.id), visible.map(([id]) => id));
  assert.deepEqual(state.legend.map(button => button.id), legend.map(([id]) => 'filter-' + id));
  assert.equal(new Set(state.legend.map(button => button.box.height)).size, 1, 'Legend controls retain the same height');
  for (const [[id, label], button] of legend.map((group, index) => [group, state.legend[index]])) {
    const on = enabled.includes(id);
    assert.deepEqual([button.pressed, ...button.text], [String(on), label, on ? selection?.[2] === id ? 'Selected' : 'Shown' : 'Hidden']);
    assert.ok(button.box.width >= 44 && button.box.height >= 44);
    assert.equal(button.graphic.opacity, 1);
    assert.equal(button.border, on ? 'solid' : 'dashed');
  }
  for (const [[id, name, group, count], bar] of rows.map((row, index) => [row, state.bars[index]])) {
    assert.deepEqual(bar.text, [name, value(count)], id);
    assert.equal(bar.pressed, String(id === selected), id);
    if (!bar.shown) {
      assert.equal(bar.box.width, 0, id + ' is removed from layout');
      assert.notEqual(state.focus.id, id, id + ' has no hidden focus');
      continue;
    }
    assert.ok(bar.box.width >= 44 && bar.box.height >= 44 && bar.track.width > 0, id);
    assert.equal(bar.border, id === selected ? 'dashed' : 'solid', id);
    assert.equal(bar.missingStyle === 'dashed', count === null, id + ' missing treatment');
    if (count === null) {
      assert.equal(bar.fill, null, id + ' has no numeric glyph');
    } else {
      assert.equal(bar.fill.left, bar.track.left, id + ' uses the common origin');
      if (count === 0) assert.equal(bar.fill.width, 0, id + ' has zero length');
      assert.ok(Math.abs(bar.fill.width - bar.track.width * count / 12) <= 0.1, id + ' has the stable linear scale');
      assert.equal(bar.graphic.actual, state.legend.find(entry => entry.id === 'filter-' + group).graphic.actual, id + ' matches its legend');
      assert.equal(bar.graphic.opacity, 1);
    }
  }
  if (!state.forced) assert.deepEqual(state.legend.map(button => button.graphic.actual), state.seriesColors);
  return state;
}

async function point(page, id, position) {
  const button = page.locator('#' + id);
  await button.scrollIntoViewIfNeeded();
  const hit = await button.evaluate((element, where) => {
    const label = element.querySelector('.chart-label').getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    const x = Math.round(label.x + label.width / 2);
    const y = where === 'top' ? Math.ceil(rect.top) + 2 : where === 'bottom' ? Math.floor(rect.bottom) - 2 :
      Math.round(label.y + label.height / 2);
    return { x, y, target: document.elementFromPoint(x, y)?.id, rect: rect.toJSON(), label: label.toJSON(),
      text: element.querySelector('.chart-label').textContent };
  }, position);
  assert.equal(hit.target, id, `${position} hit of ${hit.text}`);
  return hit;
}

async function activate(page, id, position = 'label', touch = false) {
  const hit = await point(page, id, position);
  const start = await page.evaluate(() => window.labEvents.length);
  const input = touch ? page.touchscreen : page.mouse;
  if (touch) await input.tap(hit.x, hit.y);
  else await input.click(hit.x, hit.y);
  const events = await page.evaluate(index => window.labEvents.slice(index), start);
  const pointer = touch ? 'touch' : 'mouse';
  assert.ok(events.some(event => event.type === 'pointerdown' && event.trusted && event.pointer === pointer && event.target === id));
  assert.deepEqual(events.filter(event => event.type === 'click').map(event => [event.trusted, event.target]), [[true, id]]);
  return { ...hit, pointer, events };
}

async function keyboardStep(page, tab, id, reverse = false) {
  await tab(reverse);
  const sample = await page.evaluate(() => {
    const active = document.activeElement;
    const rect = active.getBoundingClientRect();
    const style = getComputedStyle(active);
    return { focus: { id: active.id, visible: active.matches(':focus-visible'),
      hit: active.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
      outline: [style.outlineWidth, style.outlineStyle, style.outlineColor] } };
  });
  keyboardFocus(sample, id);
  return sample.focus;
}

async function interaction({ page, evidence, shot, tab, audit }) {
  evidence.steps = {};
  evidence.hits = {};
  const initial = await verify(page, evidence, 'initial');
  let nodes = await page.locator('#chart-bars button').elementHandles();
  const snapshot = await page.locator('main').ariaSnapshot();
  evidence.accessibility = { initial: snapshot };
  assert.match(snapshot, /table "All runs \(requests\)"/);
  for (const [id, label] of legend) {
    assert.equal(await page.getByRole('button', { name: label, pressed: true, exact: true }).getAttribute('id'), 'filter-' + id);
  }
  for (const [id, name, , count] of rows) {
    assert.equal(await page.getByRole('button', { name: name + ' ' + value(count), exact: true }).getAttribute('id'), id);
  }
  evidence.tabOrder = [];
  for (const id of ['lab-home', 'filter-local', 'filter-remote', 'run-a-local', 'run-a-remote']) {
    evidence.tabOrder.push(await keyboardStep(page, tab, id));
  }
  evidence.tabOrder.push(await keyboardStep(page, tab, 'run-a-local', true));
  await page.keyboard.press('Enter');
  await verify(page, evidence, 'keyboard-select', undefined, 'run-a-local');
  for (const id of ['filter-remote', 'filter-local']) {
    evidence.tabOrder.push(await keyboardStep(page, tab, id, true));
  }
  await page.keyboard.press('Enter');
  let state = await verify(page, evidence, 'keyboard-hide-selected', ['remote']);
  keyboardFocus(state, 'filter-local');
  for (const id of ['filter-remote', 'run-a-remote']) {
    evidence.tabOrder.push(await keyboardStep(page, tab, id));
  }
  for (const id of ['filter-remote', 'filter-local']) {
    evidence.tabOrder.push(await keyboardStep(page, tab, id, true));
  }
  await page.keyboard.press('Space');
  state = await verify(page, evidence, 'keyboard-restore');
  keyboardFocus(state, 'filter-local');

  for (const id of ['filter-remote', 'run-a-local']) evidence.tabOrder.push(await keyboardStep(page, tab, id));
  await page.keyboard.press('Enter');
  keyboardFocus(await verify(page, evidence, 'before-pointer-hide', undefined, 'run-a-local'), 'run-a-local');
  evidence.hits['mouse-hide-focused'] = await activate(page, 'filter-local');
  state = await verify(page, evidence, 'mouse-hide-focused', ['remote']);
  assert.equal(state.focus.id, 'filter-local', 'Filtering a focused row returns focus to its visible filter');
  evidence.hits['mouse-restore-focused'] = await activate(page, 'filter-local');
  await verify(page, evidence, 'mouse-restore-focused');

  if (evidence.hasTouch) {
    // Traverse to an unrelated focused row before touching its filter.
    await page.reload();
    await page.locator('#filter-local').waitFor();
    nodes = await page.locator('#chart-bars button').elementHandles();
    for (const id of ['lab-home', 'filter-local', 'filter-remote', 'run-a-local']) {
      evidence.tabOrder.push(await keyboardStep(page, tab, id));
    }
    await page.keyboard.press('Enter');
    evidence.tabOrder.push(await keyboardStep(page, tab, 'run-a-remote'));
    await verify(page, evidence, 'before-tap-hide-unselected', undefined, 'run-a-local');
    const press = await activate(page, 'filter-remote', 'label', true);
    evidence.hits['tap-hide-unselected'] = press;
    assert.ok(press.events.some(event => event.type === 'pointerdown' && event.focus === 'run-a-remote'));
    state = await verify(page, evidence, 'tap-hide-unselected', ['local'], 'run-a-local');
    assert.equal(state.focus.id, 'filter-remote');
    evidence.tabOrder.push(await keyboardStep(page, tab, 'run-a-local'));
    await verify(page, evidence, 'tab-after-tap-hide', ['local'], 'run-a-local');

    await keyboardStep(page, tab, 'filter-remote', true);
    await page.keyboard.press('Space');
    await keyboardStep(page, tab, 'run-a-local');
    await keyboardStep(page, tab, 'run-a-remote');
    // Simulate another component assigning a valid focus target during activation.
    await page.evaluate(() => {
      document.getElementById('filter-remote').addEventListener('click', () => {
        document.getElementById('run-b-local').focus();
      }, { capture: true, once: true });
    });
    evidence.hits['tap-with-new-focus'] = await activate(page, 'filter-remote', 'label', true);
    state = await verify(page, evidence, 'tap-with-new-focus', ['local'], 'run-a-local');
    assert.equal(state.focus.id, 'run-b-local', 'A new valid focus owner takes precedence');
    await activate(page, 'filter-remote', 'label', true);
    await activate(page, 'run-a-local');
    await verify(page, evidence, 'after-mixed-focus-tests');
  }

  evidence.hits['mouse-tied-first'] = await activate(page, 'run-a-remote', 'bottom');
  await verify(page, evidence, 'mouse-tied-first', undefined, 'run-a-remote');
  evidence.hits['mouse-tied-second'] = await activate(page, 'run-b-local', 'top');
  await verify(page, evidence, 'mouse-tied-second', undefined, 'run-b-local');
  const dragStart = await point(page, 'run-b-local', 'top');
  const dragEnd = await point(page, 'run-a-remote', 'bottom');
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  await page.mouse.move(dragEnd.x, dragEnd.y);
  await page.mouse.up();
  await verify(page, evidence, 'drag-out-keeps-selection', undefined, 'run-b-local');
  evidence.hits['mouse-label'] = await activate(page, 'run-b-local');
  await verify(page, evidence, 'mouse-label-clears');
  if (evidence.hasTouch) {
    for (const [id, edge] of [['run-a-remote', 'bottom'], ['run-b-local', 'top'], ['run-b-remote', 'label'], ['run-c-local', 'label']]) {
      evidence.hits[id] = await activate(page, id, edge, true);
      await verify(page, evidence, 'tap-' + id, undefined, id);
    }
  }
  const filterInput = evidence.hasTouch;
  if (!filterInput) evidence.hits.missing = await activate(page, 'run-c-local');
  evidence.accessibility.selected = await page.locator('main').ariaSnapshot();
  assert.match(evidence.accessibility.selected, /"Run C · Local Missing" \[pressed\]/);
  await shot('selected');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal((await verify(page, evidence, 'reduced-selected', undefined, 'run-c-local')).reduced, true);
  if (evidence.viewport.width === 390) {
    await page.setViewportSize({ width: 780, height: 390 });
    await verify(page, evidence, 'landscape-selected', undefined, 'run-c-local');
    await page.setViewportSize(evidence.viewport);
    await verify(page, evidence, 'portrait-restored', undefined, 'run-c-local');
  }
  for (const [checkpoint, id, groups] of [
    ['hide-current', 'filter-local', ['remote']], ['empty', 'filter-remote', []],
    ['restore-local', 'filter-local', ['local']], ['restore-all', 'filter-remote', ['local', 'remote']],
  ]) {
    evidence.hits[checkpoint] = await activate(page, id, 'label', filterInput);
    state = await verify(page, evidence, checkpoint, groups);
    if (checkpoint === 'empty') {
      evidence.accessibility.empty = await page.locator('main').ariaSnapshot();
      assert.equal(await page.locator('#chart-bars').getByRole('button').count(), 0);
      assert.match(evidence.accessibility.empty, /No series shown/);
      assert.doesNotMatch(evidence.accessibility.empty, /list "Recorded and missing request counts"/);
      await shot('empty');
    }
  }
  const local = await point(page, 'filter-local', 'label');
  await page.evaluate(() => {
    window.rapidTotals = [];
    new MutationObserver(records => window.rapidTotals.push(...records.map(record => record.addedNodes[0]?.textContent)))
      .observe(document.getElementById('chart-status'), { childList: true });
  });
  await page.mouse.dblclick(local.x, local.y);
  evidence.rapidTotals = await page.evaluate(() => window.rapidTotals);
  assert.deepEqual(evidence.rapidTotals, ['Shown total: 12 requests. No run selected.', 'Shown total: 32 requests. No run selected.']);
  state = await verify(page, evidence, 'rapid-toggle-terminal');
  assert.deepEqual(state.bars.map(bar => [bar.id, bar.fill?.width]), initial.bars.map(bar => [bar.id, bar.fill?.width]));
  for (const node of nodes) {
    assert.ok(await node.evaluate(element => document.getElementById(element.id) === element), 'Filter keeps node identity');
  }

  for (const [checkpoint, filters, selected, groups] of [
    ['initial', [], null, undefined],
    ['selected', ['run-b-remote'], 'run-b-remote', undefined],
    ['empty', ['filter-local', 'filter-remote'], null, []],
  ]) {
    await audit(checkpoint, async auditPage => {
      await auditPage.locator('#filter-local').waitFor();
      for (const id of filters) await activate(auditPage, id);
      await verify(auditPage, evidence, 'axe-' + checkpoint, groups, selected);
    });
  }
}

async function noScript({ page, evidence, shot }) {
  evidence.steps = {};
  await verify(page, evidence, 'static-table', [], null, true);
  const snapshot = await page.locator('main').ariaSnapshot();
  evidence.accessibility = { static: snapshot };
  assert.match(snapshot, /table "All runs \(requests\)"/);
  assert.match(snapshot, /cell "Missing"/);
  assert.match(snapshot, /cell "0"/);
  assert.doesNotMatch(snapshot, /button/);
  await shot('static');
}

async function forced({ page, evidence, shot, tab, audit }) {
  evidence.steps = {};
  const initial = await verify(page, evidence, 'forced-initial');
  if (!initial.forced) return 'UNSUPPORTED';
  for (const id of ['lab-home', 'filter-local', 'filter-remote', 'run-a-local']) await keyboardStep(page, tab, id);
  await page.keyboard.press('Enter');
  const state = await verify(page, evidence, 'forced-selected', undefined, 'run-a-local');
  keyboardFocus(state, 'run-a-local');
  assert.notEqual(state.legend[0].graphic.actual, 'rgba(0, 0, 0, 0)');
  assert.notEqual(state.bars[0].borderColor, state.bars[1].borderColor);
  await shot('forced-selected');
  await audit('forced-selected', async auditPage => {
    await auditPage.locator('#filter-local').waitFor();
    await activate(auditPage, 'run-a-local');
    await verify(auditPage, evidence, 'axe-forced-selected', undefined, 'run-a-local');
  });
}

export function chartScenarios(normal, mobile, compact) {
  return [
    ...[normal, mobile, compact].flatMap(viewport => ['night', 'day'].map(theme => ({
      name: `chart-${viewport.width}-${theme}`, chart: true, hasTouch: viewport.width !== normal.width,
      input: 'keyboard', reducedMotion: 'no-preference', viewport, theme, run: interaction,
    }))),
    ...[normal, mobile, compact].map(viewport => ({
      name: 'chart-static-' + viewport.width, chart: true, noScript: true, viewport, theme: 'night', run: noScript,
    })),
    ...['night', 'day'].map(theme => ({
      name: 'chart-forced-' + theme, chart: true, input: 'keyboard', viewport: compact, theme, forcedColors: 'active', run: forced,
    })),
  ];
}
