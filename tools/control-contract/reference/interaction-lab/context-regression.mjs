import assert from 'node:assert/strict';
import { legacyLabels } from './context-legacy-regression.mjs';

export function observeContext() {
  const events = [];
  const mutations = [];
  const navigation = [];
  new MutationObserver(records => {
    for (const [index, record] of records.entries()) {
      const { target, attributeName: attr, oldValue } = record;
      if (!target.closest('.context-graph')) continue;
      const following = records.slice(index + 1).find(next => next.target === target && next.attributeName === attr);
      const value = following ? following.oldValue : target.getAttribute(attr);
      if (value !== oldValue) mutations.push({ target: target.id || 'graph', attr, oldValue, value, t: performance.now() });
    }
  }).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-active', 'aria-pressed'] });

  for (const type of ['pointerenter', 'pointerleave', 'pointerdown', 'pointerup', 'pointermove', 'pointercancel',
    'focusin', 'focusout', 'keydown', 'click', 'touchstart', 'touchend']) {
    document.addEventListener(type, event => {
      const target = event.target.closest?.('[id]');
      if (!target) return;
      events.push({ type, target: target.id, trusted: event.isTrusted, pointer: event.pointerType ?? null,
        key: event.key, alt: event.altKey, shift: event.shiftKey, x: event.clientX, y: event.clientY,
        t: performance.now(), buttons: event.buttons, focus: document.activeElement?.id, active: document.querySelector('.context-graph')?.dataset.active ?? null });
    }, true);
  }
  window.addEventListener('click', event => {
    const link = event.target.closest('[data-destination]');
    if (!link) return;
    navigation.push({ target: link.id, trusted: event.isTrusted, hash: location.hash, href: link.hash,
      active: document.querySelector('.context-graph').dataset.active ?? null,
      pins: [...document.querySelectorAll('button[aria-pressed="true"]')].map(button => button.id) });
  });
  window.addEventListener('hashchange', event => {
    navigation.push({ type: event.type, trusted: event.isTrusted, hash: location.hash, focus: document.activeElement?.id });
  });
  window.contextTrace = { events, mutations, navigation };
}

function readContext() {
  const graph = document.querySelector('.context-graph');
  function appearance(element) {
    const style = getComputedStyle(element);
    const ancestry = [];
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      ancestry.push([ancestor.id || ancestor.classList.value || ancestor.localName, Number(getComputedStyle(ancestor).opacity)]);
    }
    const bounds = element.getBoundingClientRect();
    const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    return {
      opacity: ancestry.reduce((product, [, opacity]) => product * opacity, 1),
      ancestry, rect: bounds.toJSON(), tag: element.tagName,
      color: style.color, background: style.backgroundColor, borderColor: style.borderColor,
      borderWidth: style.borderTopWidth, stroke: style.stroke, strokeWidth: style.strokeWidth,
      size: parseFloat(style.fontSize), hit: !!hit && element.contains(hit),
      outline: [style.outlineWidth, style.outlineStyle, style.outlineColor, style.outlineOffset],
    };
  }
  const styles = getComputedStyle(graph.querySelector('.context-map'));
  const ink = styles.getPropertyValue('--ink').trim();
  const panel = getComputedStyle(graph).backgroundColor;
  const dim = styles.getPropertyValue('--dim').trim();
  const edge = styles.getPropertyValue('--context-edge').trim();
  const label = styles.getPropertyValue('--context-label-ink').trim();
  const chip = styles.getPropertyValue('--chart-label-bg').trim();
  const pixel = document.createElement('canvas');
  pixel.width = pixel.height = 1;
  const canvas = pixel.getContext('2d', { willReadFrequently: true });
  function rgb(value) {
    canvas.fillStyle = '#000';
    canvas.fillStyle = value;
    return canvas.fillStyle;
  }
  function luminance(value) {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = value;
    canvas.fillRect(0, 0, 1, 1);
    const channels = [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).map(channel => channel / 255);
    const linear = channels.map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
    return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  }
  function textContrast(element, background) {
    const levels = [luminance(getComputedStyle(element).color), luminance(background)];
    return (Math.max(...levels) + .05) / (Math.min(...levels) + .05);
  }
  function graphItem(item) {
    const graphic = item.querySelector('.context-line, .context-node-shape');
    const text = item.querySelector('.context-edge-label, .context-node-text');
    const graphicStyle = appearance(graphic);
    const textStyle = appearance(text);
    let background = textStyle.background;
    let alpha = 1;
    if (graphic.tagName !== 'path') {
      // The node shape is a sibling painted behind the label over the graph panel.
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = panel;
      canvas.fillRect(0, 0, 1, 1);
      canvas.globalAlpha = graphicStyle.opacity;
      canvas.fillStyle = graphicStyle.background;
      canvas.fillRect(0, 0, 1, 1);
      canvas.globalAlpha = 1;
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
      alpha = a / 255;
      background = `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    return {
      unrelated: item.hasAttribute('data-unrelated'), root: appearance(item), graphic: graphicStyle, text: textStyle,
      contrast: { background, alpha, ratio: textContrast(text, background) },
    };
  }
  const active = document.activeElement;
  return {
    active: graph.dataset.active ?? null,
    pins: Object.fromEntries([...graph.querySelectorAll('[aria-pressed]')].map(button => [
      button.dataset.explore, { pressed: button.getAttribute('aria-pressed'), hidden: button.hidden,
        mark: getComputedStyle(button.firstElementChild).visibility, ...appearance(button) },
    ])),
    focus: { id: active.id, visible: active.matches(':focus-visible'), ...appearance(active) },
    hash: location.hash, viewport: [innerWidth, innerHeight, document.documentElement.scrollWidth],
    theme: document.documentElement.dataset.theme, coarse: matchMedia('(pointer: coarse)').matches, forced: matchMedia('(forced-colors: active)').matches,
    reduce: matchMedia('(prefers-reduced-motion: reduce)').matches, animations: graph.getAnimations({ subtree: true }).length,
    items: Object.fromEntries([...graph.querySelectorAll('[data-graph-item]')].map(item => [item.dataset.graphItem, graphItem(item)])),
    outside: [...graph.querySelectorAll('.context-key p, .context-key .context-node-text, .context-key .context-edge-label')].map(element => ({
      text: element.textContent, contrast: textContrast(element, panel), ...appearance(element),
    })),
    expected: { ink: rgb(ink), label: rgb(label), chip: rgb(chip), edge: rgb(edge),
      dimInk: rgb(`color-mix(in srgb, ${ink} 30%, ${dim})`),
      dimLabel: rgb(`color-mix(in srgb, ${label} 24%, ${dim})`),
      dimBorder: rgb(`color-mix(in srgb, ${edge} 30%, ${chip})`) },
    actualColors: Object.fromEntries([...graph.querySelectorAll('[data-graph-item]')].map(item => {
      const text = getComputedStyle(item.querySelector('.context-edge-label, .context-node-text'));
      return [item.dataset.graphItem, [rgb(text.color), rgb(text.backgroundColor), rgb(text.borderTopColor)]];
    })),
  };
}

const related = {
  draft: ['draft', 'request', 'review'],
  review: ['draft', 'request', 'review', 'approve', 'publish'],
  publish: ['review', 'approve', 'publish'],
  request: ['draft', 'request', 'review'],
  approve: ['review', 'approve', 'publish'],
};
export function verifyReadable(sample, forced, label) {
  assert.equal(sample.opacity, 1, label + ': effective opacity');
  assert.ok(sample.size >= 12, label + ': readable size');
  if (!forced) assert.ok(sample.contrast >= 4.5, label + ': text contrast stays at least 4.5:1');
}

export const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export async function verifyContext(page, evidence, label, active = null, pin = null) {
  const state = await page.evaluate(readContext);
  evidence.steps[label] = state;
  assert.equal(state.active, active, label);
  assert.equal(state.viewport[0], state.viewport[2], 'No horizontal overflow');
  assert.equal(state.animations, 0, 'IR-24 feedback changes without intermediate motion');
  for (const [key, button] of Object.entries(state.pins)) {
    assert.equal(button.pressed, String(pin === key));
    assert.equal(button.mark, pin === key ? 'visible' : 'hidden');
    if (!button.hidden) assert.ok(button.rect.height >= (state.coarse ? 44 : 36) && button.rect.width >= 44);
  }
  const clean = evidence.steps.initial;
  for (const [index, sample] of state.outside.entries()) {
    verifyReadable(sample, state.forced, 'Same-name element outside the map retains effective opacity');
    if (clean) {
      const style = ({ color, background, borderColor }) => [color, background, borderColor];
      assert.deepEqual(style(sample), style(clean.outside[index]), 'Scope leakage into the readable text alternative');
    }
  }
  const boxes = Object.values(state.items).map(item => item.text.rect);
  for (const [index, rect] of boxes.entries()) {
    assert.ok(rect.width > 0 && rect.left >= 0 && rect.right <= state.viewport[0]);
    assert.ok(boxes.slice(index + 1).every(other => !overlaps(rect, other)), 'Graph text does not overlap');
  }
  for (const [key, { unrelated, root, graphic, text, contrast }] of Object.entries(state.items)) {
    const dim = !!active && !related[active].includes(key);
    const edge = graphic.tag === 'path';
    assert.equal(unrelated, dim, key);
    assert.equal(text.opacity, 1, `${key}: label effectively opaque across ancestors`);
    assert.equal(root.opacity, 1, `${key}: ancestor group effectively opaque`);
    assert.equal(graphic.opacity, dim ? edge ? .12 : .30 : 1, key);
    assert.ok(text.size >= 12, `${key}: readable label size`);
    if (edge) assert.equal(graphic.strokeWidth, active && !dim ? '3px' : '2px');
    else assert.equal(graphic.borderWidth, active && !dim ? '2px' : '1px');
    if (state.forced) continue;
    assert.equal(contrast.alpha, 1, `${key}: effective text background is opaque`);
    assert.ok(contrast.ratio >= 4.5, `${key}: text contrast over ${contrast.background} is ${contrast.ratio}:1`);
    const { ink, label: labelInk, edge: edgeColor, chip, dimInk, dimLabel, dimBorder } = state.expected;
    const [color, background, border] = state.actualColors[key];
    assert.equal(color, edge ? dim ? dimLabel : labelInk : dim ? dimInk : ink, `${key}: ink mix`);
    if (edge) {
      assert.match(background, /^#[\da-f]{6}$/i, 'Chip fill is fully opaque');
      assert.equal(background, chip, 'Chip fill is stable in focus');
      assert.equal(border, dim ? dimBorder : edgeColor, 'Chip border color only');
      assert.deepEqual([text.size, text.rect.width, text.rect.height],
        [clean.items[key].text.size, clean.items[key].text.rect.width, clean.items[key].text.rect.height]);
    }
  }
  return state;
}

async function point(page, id) {
  const target = page.locator('#' + id);
  await target.scrollIntoViewIfNeeded();
  return target.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const center = [x + width / 2, y + height / 2];
    return { center, hit: element.contains(document.elementFromPoint(...center)) };
  }).then(({ center, hit }) => {
    assert.ok(hit, id + ' is the actual hit target');
    return center;
  });
}

export function keyboardFocus(state, id) {
  assert.equal(state.focus.id, id);
  assert.ok(state.focus.visible && state.focus.hit, id + ' has visible and hittable keyboard focus');
  assert.deepEqual(state.focus.outline.slice(0, 2), ['2px', 'solid']);
}

async function interaction({ page, evidence, shot, tab, audit }) {
  evidence.steps = {};
  const initial = await verifyContext(page, evidence, 'initial');
  evidence.timing = await page.evaluate(() => performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource'))
    .map(entry => ({ path: new URL(entry.name).pathname, type: entry.entryType, start: entry.startTime, duration: entry.duration,
      transfer: entry.transferSize, encoded: entry.encodedBodySize, decoded: entry.decodedBodySize })));
  assert.equal(initial.theme, evidence.theme);
  assert.equal(await page.locator('foreignObject').count(), 0);
  evidence.fallbackData = await page.locator('.context-key ol').innerText();
  assert.match(evidence.fallbackData, /Draft to Review · Request review/);
  assert.match(evidence.fallbackData, /Review to Publish · Approve draft/);

  await page.mouse.move(...await point(page, 'map-draft'));
  await verifyContext(page, evidence, 'hover-draft', 'draft');
  await shot('hover');
  await page.mouse.move(...await point(page, 'lab-home'));
  await verifyContext(page, evidence, 'mouse-left');
  assert.ok(await page.evaluate(() => window.contextTrace.events.some(event =>
    event.type === 'pointerleave' && event.target === 'map-draft' && event.pointer === 'mouse' && event.trusted)));

  await tab();
  keyboardFocus(await verifyContext(page, evidence, 'tab-home'), 'lab-home');
  await tab();
  keyboardFocus(await verifyContext(page, evidence, 'tab-draft', 'draft'), 'map-draft');
  await tab();
  keyboardFocus(await verifyContext(page, evidence, 'tab-review', 'review'), 'map-review');
  await tab(true);
  keyboardFocus(await verifyContext(page, evidence, 'shift-tab-draft', 'draft'), 'map-draft');
  await tab(true);
  keyboardFocus(await verifyContext(page, evidence, 'keyboard-left'), 'lab-home');
  await tab();
  await page.keyboard.press('Enter');
  await page.waitForURL(/#stage-draft$/);
  let state = await verifyContext(page, evidence, 'keyboard-details');
  assert.equal(state.focus.id, 'stage-draft');

  evidence.beforeReload = await page.evaluate(() => window.contextTrace);
  assert.deepEqual(evidence.beforeReload.navigation[0], {
    target: 'map-draft', trusted: true, hash: '', href: '#stage-draft', active: null, pins: [],
  });
  await page.reload();
  await page.locator('#pin-request').waitFor();
  await page.mouse.move(...await point(page, 'pin-request'));
  await verifyContext(page, evidence, 'preview-request', 'request');
  await page.mouse.click(...await point(page, 'pin-request'));
  await verifyContext(page, evidence, 'mouse-pin', 'request', 'request');
  await page.mouse.move(...await point(page, 'pin-approve'));
  await verifyContext(page, evidence, 'preview-other-while-pinned', 'approve', 'request');
  await page.mouse.move(...await point(page, 'key-second-review'));
  await verifyContext(page, evidence, 'restore-pin-after-mouse', 'request', 'request');

  const touch = async (id, label, active, pin, expected) => {
    const coordinates = await point(page, id);
    const before = await page.evaluate(() => ({
      lengths: Object.fromEntries(Object.entries(window.contextTrace).map(([key, rows]) => [key, rows.length])),
      pressed: [...document.querySelectorAll('.context-graph button[aria-pressed="true"]')].map(button => button.id),
    }));
    await page.touchscreen.tap(...coordinates);
    const href = await page.locator('#' + id).getAttribute('href');
    if (href) await page.waitForURL(new RegExp(href + '$'));
    const actual = await verifyContext(page, evidence, label, active, pin);
    const trace = await page.evaluate(start => Object.fromEntries(Object.entries(window.contextTrace).map(([key, rows]) =>
      [key, rows.slice(start[key])])), before.lengths);
    evidence.touch[label] = { coordinates, trace };
    assert.ok(trace.events.some(event => event.trusted && event.pointer === 'touch' && event.type === 'pointerdown' && event.target === id));
    assert.equal(trace.events.filter(event => event.trusted && event.type === 'click' && event.target === id).length, 1);
    assert.deepEqual(trace.mutations.filter(({ attr }) => attr === 'data-active').map(({ value }) => value), expected,
      label + ': observed semantic changes for a single tap');
    const previousPin = before.pressed[0];
    const nextPin = pin ? 'pin-' + pin : undefined;
    const expectedPresses = previousPin === nextPin ? [] : [
      ...(previousPin ? [[previousPin, 'false']] : []), ...(nextPin ? [[nextPin, 'true']] : []),
    ].sort();
    assert.deepEqual(trace.mutations.filter(({ attr }) => attr === 'aria-pressed').map(({ target, value }) =>
      [target, value]).sort(), expectedPresses);
    return actual;
  };
  // Same page from here on. Keep the saved pre-reload keyboard dispatch separately.
  evidence.touch = {};
  await touch('pin-request', 'tap-unpin', null, null, [null]);
  await touch('pin-request', 'tap-pin', 'request', 'request', ['request']);
  await page.mouse.move(...await point(page, 'pin-approve'));
  await verifyContext(page, evidence, 'mouse-after-touch', 'approve', 'request');
  await touch('pin-approve', 'tap-switch', 'approve', 'approve', []);
  await touch('pin-approve', 'tap-unpin-again', null, null, [null]);
  await touch('map-review', 'tap-unpinned-details', null, null, []);
  await page.waitForURL(/#stage-review$/);
  await page.mouse.move(...await point(page, 'pin-request'));
  await touch('pin-request', 'pin-during-mouse', 'request', 'request', []);
  await page.mouse.move(...await point(page, 'map-publish'));
  await verifyContext(page, evidence, 'mixed-preview', 'publish', 'request');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal((await verifyContext(page, evidence, 'mixed-reduced', 'publish', 'request')).reduce, true);
  state = await touch('map-publish', 'tap-pinned-details', null, null, [null]);
  assert.equal(state.hash, '#stage-publish');
  assert.equal(state.focus.id, 'stage-publish');
  assert.deepEqual(evidence.touch['tap-pinned-details'].trace.navigation[0], {
    target: 'map-publish', trusted: true, hash: '#stage-review', href: '#stage-publish', active: null, pins: [],
  });
  await shot('touch-details');
  await touch('pin-approve', 'tap-pin-for-text-equivalent', 'approve', 'approve', ['approve']);
  state = await touch('key-draft', 'tap-text-equivalent', null, null, [null]);
  assert.equal(state.focus.id, 'stage-draft');
  assert.equal(evidence.touch['tap-text-equivalent'].trace.navigation[0].active, null);

  // Use native keyboard traversal again after the touch activations.
  evidence.mixedTrace = await page.evaluate(() => window.contextTrace);
  await page.goto(new URL(evidence.route, page.url()).href);
  await page.locator('#pin-request').waitFor();
  for (const id of ['lab-home', 'map-draft', 'map-review', 'map-publish', 'key-draft', 'key-review', 'pin-request']) {
    await tab();
    assert.equal(await page.evaluate(() => document.activeElement.id), id);
  }
  keyboardFocus(await verifyContext(page, evidence, 'keyboard-pin-preview', 'request'), 'pin-request');
  await page.keyboard.press('Space');
  await verifyContext(page, evidence, 'keyboard-pin', 'request', 'request');
  await tab();
  await tab();
  await tab();
  keyboardFocus(await verifyContext(page, evidence, 'keyboard-other', 'approve', 'request'), 'pin-approve');
  await tab(true);
  keyboardFocus(await verifyContext(page, evidence, 'restore-pin-after-keyboard', 'request', 'request'), 'key-publish');
  await tab();
  await page.keyboard.press('Enter');
  await verifyContext(page, evidence, 'keyboard-switch', 'approve', 'approve');
  await page.keyboard.press('Enter');
  await verifyContext(page, evidence, 'keyboard-unpin', null);
  evidence.roleSnapshot = await page.locator('body').ariaSnapshot();
  assert.match(evidence.roleSnapshot, /group "Review workflow graph"/);
  assert.match(evidence.roleSnapshot, /button "Pin request review"/);
  for (const [name, active, pin, activate] of [
    ['initial', null, null],
    ['mouse-preview', 'draft', null, async auditPage => auditPage.mouse.move(...await point(auditPage, 'map-draft'))],
    ['keyboard-preview', 'draft', null, async auditPage => {
      const key = evidence.engine === 'webkit' ? 'Alt+Tab' : 'Tab';
      await auditPage.keyboard.press(key);
      await auditPage.keyboard.press(key);
    }],
    ['pinned', 'request', 'request', async auditPage => {
      await auditPage.mouse.click(...await point(auditPage, 'pin-request'));
      await auditPage.mouse.move(...await point(auditPage, 'key-review'));
    }],
  ]) {
    await audit(name, async auditPage => {
      await auditPage.locator('#pin-request').waitFor();
      await activate?.(auditPage);
      const sample = await verifyContext(auditPage, evidence, 'axe-' + name, active, pin);
      if (name === 'keyboard-preview') keyboardFocus(sample, 'map-draft');
    }, async auditPage => {
      const after = await auditPage.evaluate(() => document.querySelector('.context-graph').dataset.active ?? null);
      assert.equal(after, active, name + ' stays active throughout the axe audit');
    });
  }
}

async function desktop({ page, evidence, shot }) {
  evidence.steps = {};
  await verifyContext(page, evidence, 'initial');
  assert.equal(evidence.capabilities.media['any-hover: hover'], true);
  assert.equal(evidence.capabilities.media['pointer: fine'], true);
  await page.mouse.click(...await point(page, 'pin-approve'));
  await verifyContext(page, evidence, 'desktop-pinned', 'approve', 'approve');
  await shot('desktop-pinned');
  const draft = await point(page, 'map-draft');
  await page.mouse.move(...draft);
  await verifyContext(page, evidence, 'desktop-preview', 'draft', 'approve');
  await page.mouse.click(...draft);
  await page.waitForURL(/#stage-draft$/);
  const state = await verifyContext(page, evidence, 'desktop-details');
  assert.equal(state.focus.id, 'stage-draft');
  assert.deepEqual(await page.evaluate(() => window.contextTrace.navigation[0]), {
    target: 'map-draft', trusted: true, hash: '', href: '#stage-draft', active: null, pins: [],
  });
}

async function noScript({ page, evidence, shot }) {
  evidence.steps = {};
  const initial = await verifyContext(page, evidence, 'initial');
  assert.ok(Object.values(initial.pins).every(pin => pin.hidden));
  assert.match(await page.locator('.context-key ol').innerText(), /Draft to Review · Request review\s+Review to Publish · Approve draft/);
  const links = await page.locator('.context-graph a').evaluateAll(nodes => nodes.map(node => [node.id, node.hash, !!document.getElementById(node.hash.slice(1))]));
  assert.equal(links.length, 7);
  assert.ok(links.every(([, , target]) => target));
  evidence.links = links;
  await shot('no-script');
  await page.mouse.click(...await point(page, 'map-review'));
  await page.waitForURL(/#stage-review$/);
  const after = await verifyContext(page, evidence, 'static-details');
  assert.equal(after.focus.id, 'stage-review');
}

async function forced({ page, evidence, shot, tab }) {
  evidence.steps = {};
  const initial = await verifyContext(page, evidence, 'initial');
  if (!initial.forced) return 'UNSUPPORTED';
  await tab();
  await tab();
  const focused = await verifyContext(page, evidence, 'forced-focus', 'draft');
  keyboardFocus(focused, 'map-draft');
  assert.equal(focused.items.request.graphic.stroke, focused.items.approve.graphic.stroke);
  assert.notEqual(focused.items.request.graphic.strokeWidth, focused.items.approve.graphic.strokeWidth);
  assert.notEqual(focused.items.request.text.color, focused.items.request.text.background);
  await shot('forced-focus');
  await page.mouse.click(...await point(page, 'pin-approve'));
  const pinned = await verifyContext(page, evidence, 'forced-pinned', 'approve', 'approve');
  assert.equal(pinned.pins.approve.mark, 'visible');
  await shot('forced-pinned');
}

export function contextScenarios(normal, mobile, compact) {
  return [
    ...[normal, mobile, compact].flatMap(viewport => ['night', 'day'].map(theme => ({
      name: `context-${viewport.width}-${theme}`, context: true, hasTouch: true, input: 'keyboard',
      reducedMotion: 'no-preference', viewport, theme, run: interaction,
    }))),
    ...['night', 'day'].map(theme => ({
      name: 'context-desktop-' + theme, context: true, input: 'mouse',
      viewport: normal, theme, run: desktop,
    })),
    ...[normal, compact].map(viewport => ({
      name: 'context-static-' + viewport.width, context: true, noScript: true, input: 'mouse',
      viewport, theme: 'night', run: noScript,
    })),
    ...['night', 'day'].map(theme => ({
      name: 'context-forced-' + theme, context: true, input: 'keyboard',
      viewport: compact, theme, run: forced, forcedColors: 'active',
    })),
    ...['night', 'day'].map(theme => ({
      name: 'context-legacy-' + theme, context: true, legacy: true, engine: 'webkit',
      exclusion: 'WebKit-only foreignObject compositing diagnostic',
      viewport: compact, theme, input: 'mouse', run: legacyLabels,
    })),
  ];
}
