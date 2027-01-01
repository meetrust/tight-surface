import assert from 'node:assert/strict';

export function observePanel() {
  const traces = { animations: [], completion: [], frames: [], modes: [], dispatch: [] };
  const rect = element => element.getBoundingClientRect().toJSON();
  const identify = element => element?.id || element?.tagName;
  function state() {
    const panel = document.getElementById('reader-panel');
    if (!panel) return null;
    const ghost = document.querySelector('[data-panel-exit]');
    const wrapper = document.getElementById('reading-scroll');
    const root = document.scrollingElement;
    const trigger = document.getElementById('panel-trigger');
    const draft = document.getElementById('panel-draft');
    const target = document.activeElement;
    const style = getComputedStyle(target);
    const hit = ({ x, y, width, height }) => identify(document.elementFromPoint(x + width / 2, y + height / 2));
    return {
      t: performance.now(), viewport: [innerWidth, innerHeight, visualViewport?.width, visualViewport?.height],
      narrow: matchMedia('(max-width: 1024px)').matches, reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
      open: panel.open, modal: panel.matches(':modal'), ariaModal: panel.getAttribute('aria-modal'),
      bounds: rect(panel), article: rect(document.querySelector('main')), trigger: rect(trigger),
      content: { id: panel.id, href: panel.querySelector('a').getAttribute('href'),
        name: document.getElementById(panel.getAttribute('aria-labelledby')).textContent,
        draft: draft.value, selection: [draft.selectionStart, draft.selectionEnd],
        isOriginal: !window.initialDraft || window.initialDraft === draft },
      focus: identify(target), focusVisible: target.matches(':focus-visible'),
      outline: [style.outlineWidth, style.outlineStyle, style.outlineColor],
      triggerHit: hit(rect(trigger)), focusHit: hit(rect(target)),
      relationship: [...document.querySelectorAll('[aria-controls="reader-panel"]')].map(button =>
        [button.id, button.getAttribute('aria-controls'), button.getAttribute('aria-expanded'), button.getAttribute('aria-haspopup')]),
      count: document.querySelectorAll('#reader-panel').length,
      ghost: ghost && { rect: rect(ghost), inert: ghost.inert, hidden: ghost.getAttribute('aria-hidden'),
        hit: hit(rect(ghost)), pointer: getComputedStyle(ghost).pointerEvents, ids: ghost.querySelectorAll('[id]').length },
      root: [root.scrollTop, root.scrollLeft, root.scrollWidth, root.clientWidth, getComputedStyle(root).overflowY],
      container: [wrapper.scrollTop, wrapper.scrollLeft, wrapper.scrollWidth, wrapper.clientWidth, getComputedStyle(wrapper).overflowY],
      locks: [...document.querySelectorAll('[data-panel-locked]')].map(identify),
      hash: location.hash, backdrop: getComputedStyle(panel, '::backdrop').backgroundColor,
      animations: [panel, ghost].filter(Boolean).flatMap(node => node.getAnimations().map(anim => ({
        name: anim.animationName, start: anim.startTime, time: anim.currentTime, status: anim.playState,
        duration: anim.effect.getTiming().duration, easing: getComputedStyle(node).animationTimingFunction,
        durationToken: getComputedStyle(node).getPropertyValue('--dur-drawer').trim(),
        easingToken: getComputedStyle(node).getPropertyValue('--ease').trim(),
        transform: getComputedStyle(node).transform, opacity: getComputedStyle(node).opacity,
      }))),
    };
  }
  for (const type of ['animationstart', 'animationend', 'animationcancel']) {
    document.addEventListener(type, event => {
      if (!event.animationName.startsWith('reader-panel-')) return;
      traces.animations.push({ type, name: event.animationName, trusted: event.isTrusted,
        t: performance.now(), elapsed: event.elapsedTime, target: identify(event.target) });
      if (type === 'animationstart') {
        const animation = event.target.getAnimations().find(anim => anim.animationName === event.animationName);
        if (animation && window.drawerProbe.freeze === event.animationName) {
          animation.pause();
          animation.currentTime = 0;
        }
        const settle = result => traces.completion.push({ result, name: event.animationName,
          t: performance.now(), time: animation.currentTime });
        animation?.finished.then(() => settle('finished'), () => settle('canceled'));
      }
    }, true);
  }
  for (const type of ['click', 'keydown']) {
    window.addEventListener(type, event => {
      if (type === 'keydown' && !['Enter', 'Escape', 'Tab'].includes(event.key)) return;
      traces.dispatch.push({ type, key: event.key, trusted: event.isTrusted,
        target: identify(event.target), state: state() });
    });
  }
  const media = ['(max-width: 1024px)', '(prefers-reduced-motion: reduce)'].map(query => matchMedia(query));
  for (const preference of media) {
    preference.addEventListener('change', event => {
      traces.modes.push({ query: event.media, matches: event.matches, t: performance.now() });
    });
  }

  window.drawerProbe = { state, traces, media, record: false };
  function sample() {
    if (window.drawerProbe.record) traces.frames.push(state());
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
}

const read = page => page.evaluate(() => window.drawerProbe.state());
const opener = '#panel-trigger';

async function verify(page, evidence, label, expected) {
  const actual = await read(page);
  evidence.steps[label] = actual;
  for (const [field, value] of Object.entries(expected)) assert.deepEqual(actual[field], value, label + ': ' + field);
  assert.equal(actual.count, 1);
  assert.deepEqual(actual.relationship, ['panel-trigger', 'panel-guide-trigger'].map(id =>
    [id, 'reader-panel', String(actual.open), 'dialog']));
  assert.equal(actual.ariaModal, actual.modal ? 'true' : null);
  const scope = new URL(page.url()).searchParams.get('scope') === 'container';
  assert.deepEqual(actual.locks, actual.modal ? [scope ? 'reading-scroll' : 'HTML'] : []);
  assert.equal(actual.root[4], actual.modal && !scope ? 'hidden' : 'visible');
  assert.equal(actual.container[4], actual.modal && scope ? 'hidden' : scope ? 'auto' : 'visible');
  assert.equal(actual.root[0] * Number(scope), 0);
  assert.equal(actual.container[0] * Number(!scope), 0);
  assert.equal(actual.root[2], actual.root[3], 'No root horizontal overflow');
  if (actual.open) {
    assert.equal(actual.content.name, 'Reading notes');
    assert.ok(actual.bounds.left >= 0 && actual.bounds.right <= actual.viewport[0] + 1);
    assert.ok(actual.bounds.top >= 0 && actual.bounds.bottom <= actual.viewport[1] + 1);
    if (!actual.modal) assert.ok(actual.bounds.left >= actual.article.right, 'Fixed rail does not cover the article');
  }
  if (actual.ghost) {
    assert.equal(actual.ghost.hidden, 'true');
    assert.equal(actual.ghost.inert, true);
    assert.equal(actual.ghost.pointer, 'none');
    assert.equal(actual.ghost.ids, 0);
    assert.ok(!actual.open, 'The visual copy is disposed before re-entry');
  }
  return actual;
}

async function accessibility(page, evidence, label, opened, modal) {
  const snapshot = await page.locator('body').ariaSnapshot();
  evidence.accessibility[label] = snapshot;
  assert.equal((snapshot.match(/dialog "Reading notes"/g) ?? []).length, Number(opened));
  assert.equal(snapshot.includes('textbox "Draft note"'), opened);
  if (!modal) assert.ok(snapshot.includes('heading "Reading panel"'));
  if (evidence.engine === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    try {
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      evidence.accessibility[label + 'EngineAX'] = nodes;
      const exposed = nodes.filter(node => !node.ignored);
      assert.equal(exposed.some(node => node.role?.value === 'heading' && node.name?.value === 'Reading panel'), !modal);
      assert.equal(exposed.filter(node => node.role?.value === 'dialog' && node.name?.value === 'Reading notes').length, Number(opened));
    } finally {
      await cdp.detach();
    }
  }
}

async function waitMotion(page, phase) {
  await page.waitForFunction(name => window.drawerProbe.state().animations.some(anim =>
    anim.name === name && anim.time > 0 && anim.time < anim.duration), 'reader-panel-' + phase, { timeout: 1250 });
}

async function still(page) {
  await page.waitForFunction(() => {
    const state = window.drawerProbe.state();
    return !state.ghost && !state.animations.length;
  });
}

async function center(page, selector) {
  const rect = await page.locator(selector).boundingBox();
  assert.ok(rect, 'Expected hit coordinates: ' + selector);
  return [rect.x + rect.width / 2, rect.y + rect.height / 2];
}

async function motion({ page, evidence, shot, tabTo }) {
  await tabTo(page.locator(opener));
  await page.evaluate(() => { window.drawerProbe.record = true; });
  await page.keyboard.press('Enter');
  await waitMotion(page, 'enter');
  const entering = await verify(page, evidence, 'entering', { open: true, modal: true, focus: 'panel-close' });
  const animation = entering.animations[0];
  assert.equal(animation.duration, 350);
  assert.equal(animation.durationToken, '.35s');
  const easing = value => value.replace(/\s/g, '').replace(/(?<!\d)\./g, '0.');
  assert.equal(easing(animation.easing), easing(animation.easingToken));
  await still(page);
  await verify(page, evidence, 'entered', { open: true, focus: 'panel-close' });
  await shot('entered');
  await page.keyboard.press('Enter');
  await waitMotion(page, 'exit');
  const exiting = await verify(page, evidence, 'exiting', { open: false, modal: false, focus: 'panel-trigger' });
  assert.equal(exiting.animations[0].duration, 350);
  assert.equal(easing(exiting.animations[0].easing), easing(animation.easingToken));
  await still(page);
  await verify(page, evidence, 'exited', { open: false, focus: 'panel-trigger', ghost: null });
  await page.evaluate(() => { window.drawerProbe.record = false; });
  const lifecycle = await page.evaluate(() => window.drawerProbe.traces.animations);
  for (const name of ['reader-panel-enter', 'reader-panel-exit']) {
    const points = lifecycle.filter(event => event.name === name);
    assert.deepEqual(points.map(event => event.type), ['animationstart', 'animationend']);
    assert.ok(points.every(event => event.trusted));
    assert.equal(Math.round(points[1].elapsed * 1000), 350);
    assert.ok(points[1].t - points[0].t >= 250);
  }
}

async function interrupted({ page, evidence, tabTo, tab }) {
  await tabTo(page.locator(opener));
  await page.evaluate(() => { window.drawerProbe.record = true; });
  await page.keyboard.press('Enter');
  await waitMotion(page, 'enter');
  await page.keyboard.press('Enter');
  await waitMotion(page, 'exit');
  await page.keyboard.press('Enter');
  await waitMotion(page, 'enter');
  await tab();
  await page.keyboard.type('Keep this draft');
  await still(page);
  await verify(page, evidence, 'reentered', { modal: true, focus: 'panel-draft', ghost: null });
  await page.evaluate(() => { window.drawerProbe.record = false; });
  const { frames, dispatch, animations } = await page.evaluate(() => window.drawerProbe.traces);
  const clicks = dispatch.filter(event => event.type === 'click').slice(0, 3);
  assert.deepEqual(clicks.map(event => [event.target, event.trusted, event.state.open, event.state.focus]), [
    ['panel-trigger', true, true, 'panel-close'],
    ['panel-close', true, false, 'panel-trigger'],
    ['panel-trigger', true, true, 'panel-close'],
  ]);
  assert.equal(clicks[1].state.locks.length, 0, 'Locks clear in the trusted close dispatch');
  assert.ok(clicks[1].state.ghost?.inert);
  assert.equal(clicks[2].state.ghost, null);
  for (const [i, phase] of ['reader-panel-enter', 'reader-panel-exit'].entries()) {
    assert.ok(frames.some(frame => frame.t >= clicks[i].state.t && frame.t < clicks[i + 1].state.t &&
      frame.animations.some(anim => anim.name === phase && anim.time > 0 && anim.time < 350)));
    assert.ok(clicks[i + 1].state.t - clicks[i].state.t < 350, 'The trusted input actually interrupts ' + phase);
  }
  assert.equal(animations.filter(event => event.type === 'animationend').length, 1);
  await page.keyboard.press('Escape');
  await still(page);
  await verify(page, evidence, 'escape', { open: false, focus: 'panel-trigger', ghost: null });
  assert.equal((await read(page)).content.draft, 'Keep this draft');
}

async function reduced({ page, evidence, tabTo }) {
  await tabTo(page.locator(opener));
  await page.evaluate(() => { window.drawerProbe.record = true; });
  await page.keyboard.press('Enter');
  await waitMotion(page, 'enter');
  const entryReduceCount = await page.evaluate(() => window.drawerProbe.traces.modes.filter(mode => mode.matches && mode.query.includes('reduced-motion')).length);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(count => window.drawerProbe.traces.modes.filter(mode => mode.matches && mode.query.includes('reduced-motion')).length > count,
    entryReduceCount, { timeout: 1250 });
  await still(page);
  await verify(page, evidence, 'reduce-entry', { reduce: true, open: true, focus: 'panel-close', animations: [] });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => window.drawerProbe.traces.modes.filter(mode => mode.query.includes('reduced-motion')).at(-1)?.matches === false,
    null, { timeout: 1250 });
  await verify(page, evidence, 'resume-entry', { reduce: false, open: true, animations: [] });
  await page.keyboard.press('Enter');
  await waitMotion(page, 'exit');
  const exitReduceCount = await page.evaluate(() => window.drawerProbe.traces.modes.filter(mode => mode.matches && mode.query.includes('reduced-motion')).length);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(count => window.drawerProbe.traces.modes.filter(mode => mode.matches && mode.query.includes('reduced-motion')).length > count,
    exitReduceCount, { timeout: 1250 });
  await still(page);
  await verify(page, evidence, 'reduce-exit', { reduce: true, open: false, focus: 'panel-trigger', ghost: null, animations: [] });
  await page.keyboard.press('Enter');
  await verify(page, evidence, 'static-open', { reduce: true, open: true, focus: 'panel-close', animations: [] });
  await page.keyboard.press('Escape');
  await verify(page, evidence, 'static-closed', { reduce: true, open: false, focus: 'panel-trigger', ghost: null, animations: [] });
  const { modes, animations, frames } = await page.evaluate(() => window.drawerProbe.traces);
  const changes = modes.filter(mode => mode.matches && mode.query.includes('reduced-motion'));
  assert.equal(changes.length, 2);
  for (const [i, name] of ['reader-panel-enter', 'reader-panel-exit'].entries()) {
    const start = animations.find(event => event.type === 'animationstart' && event.name === name);
    assert.ok(start && changes[i].t - start.t < 350);
    assert.ok(frames.some(frame => frame.t < changes[i].t &&
      frame.animations.some(anim => anim.name === name && anim.time > 0 && anim.time < 350)));
    assert.ok(!animations.some(event => event.name === name && event.type === 'animationend'));
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await verify(page, evidence, 'resume-closed', { reduce: false, open: false, animations: [] });
  await page.evaluate(() => { window.drawerProbe.record = false; });
}

async function golden({ page, evidence, shot, tabTo }) {
  await tabTo(page.locator(opener));
  for (const phase of ['enter', 'exit']) {
    await page.evaluate(name => { window.drawerProbe.freeze = name; }, 'reader-panel-' + phase);
    await page.keyboard.press('Enter');
    const selector = phase === 'enter' ? '#reader-panel' : '[data-panel-exit]';
    const animationNode = page.locator(selector);
    await page.waitForFunction(name => window.drawerProbe.traces.animations.some(event =>
      event.name === name && event.type === 'animationstart'), 'reader-panel-' + phase, { timeout: 1250 });
    for (const time of [0, 175]) {
      await animationNode.evaluate((node, at) => {
        const [animation] = node.getAnimations();
        animation.pause();
        animation.currentTime = at;
      }, time);
      const sample = await read(page);
      evidence.steps[phase + time] = sample;
      assert.equal(sample.animations[0].duration, 350);
      assert.equal(sample.animations[0].time, time);
      await shot('golden-' + phase + '-' + time);
    }
    await animationNode.evaluate(node => {
      window.drawerProbe.freeze = null;
      node.getAnimations()[0].finish();
    });
    await still(page);
    await verify(page, evidence, phase + '350', { open: phase === 'enter', ghost: null, animations: [] });
    await shot('golden-' + phase + '-350');
  }
}

async function wide({ page, evidence, shot, audit, tab, tabTo }) {
  await tabTo(page.locator(opener));
  await page.keyboard.press('Enter');
  await verify(page, evidence, 'fixed', { modal: false, open: true, focus: 'panel-close', animations: [] });
  await accessibility(page, evidence, 'fixed', true, false);
  await shot('fixed');
  for (let step = 0; step < 4; step += 1) {
    if (await page.evaluate(() => document.activeElement !== document.body && !document.activeElement.closest('#reader-panel'))) break;
    await tab(true);
  }
  assert.equal(await page.evaluate(() => document.activeElement !== document.body && !document.activeElement.closest('#reader-panel')), true);
  const beyond = await verify(page, evidence, 'tab-out', { open: true, modal: false });
  await page.keyboard.press('Escape');
  await verify(page, evidence, 'leave-focus', { open: false, focus: beyond.focus, ghost: null });
  await page.locator(opener).click();
  await page.locator('#panel-retire').click();
  const fallback = await verify(page, evidence, 'retired', { open: false, focus: 'panel-successor', focusHit: 'panel-successor' });
  assert.equal(fallback.trigger.width, 0);
  await page.locator('#panel-guide-trigger').click();
  await page.locator('#panel-jump-evidence').click();
  await verify(page, evidence, 'navigate', { open: false, hash: '#reader-evidence', focus: 'reader-evidence', ghost: null });
  await accessibility(page, evidence, 'closed', false, false);
  await audit('fixed', async auditPage => { await auditPage.locator(opener).click(); });
}

async function modal({ page, evidence, shot, audit, tab, tabTo }) {
  const subject = page.locator(opener);
  const spot = await center(page, '#panel-successor');
  await page.mouse.move(8, page.viewportSize().height - 30);
  await page.mouse.wheel(0, 95);
  const field = new URL(page.url()).searchParams.has('scope') ? 'container' : 'root';
  await page.waitForFunction(source => window.drawerProbe.state()[source][0] > 0, field);
  await tabTo(subject);
  const before = await verify(page, evidence, 'before', { open: false, focus: 'panel-trigger' });
  await page.keyboard.press('Enter');
  const active = await verify(page, evidence, 'modal', { open: true, modal: true, focus: 'panel-close' });
  assert.equal(active[field][0], before[field][0]);
  assert.notEqual(active.triggerHit, 'panel-trigger');
  await accessibility(page, evidence, 'modal', true, true);
  await shot('modal');
  await tab(true);
  await verify(page, evidence, 'back-wrap', { focus: 'panel-retire' });
  await tab();
  await verify(page, evidence, 'front-wrap', { focus: 'panel-close' });
  await tab();
  await verify(page, evidence, 'within', { focus: 'panel-draft' });
  await page.mouse.click(...spot);
  await page.mouse.move(7, page.viewportSize().height - 24);
  await page.mouse.wheel(0, 170);
  await page.waitForFunction(() => window.labEvents.some(event => event.type === 'wheel' && event.deltaY === 170));
  await page.waitForTimeout(100);
  const locked = await verify(page, evidence, 'blocked', { open: true, modal: true, hash: '' });
  assert.equal(locked[field][0], before[field][0]);
  const attempted = await page.evaluate(() => window.labEvents.filter(event => event.type === 'click').at(-1));
  assert.ok(attempted.trusted && attempted.target !== 'panel-successor');
  await page.keyboard.press('Escape');
  const closed = await verify(page, evidence, 'closed', { open: false, modal: false, focus: 'panel-trigger', focusHit: 'panel-trigger' });
  assert.equal(closed[field][0], before[field][0]);
  await accessibility(page, evidence, 'closed', false, false);
  await page.mouse.move(50, Math.min(400, page.viewportSize().height - 36));
  await page.mouse.wheel(0, 130);
  await page.waitForFunction(([source, y]) => window.drawerProbe.state()[source][0] > y, [field, before[field][0]], { timeout: 2500 });
  await page.mouse.click(...spot);
  await verify(page, evidence, 'background-input', { hash: '#reader-guide' });
  const dispatched = await page.evaluate(() => window.labEvents.filter(event => event.type === 'click').at(-1));
  assert.deepEqual([dispatched.trusted, dispatched.target], [true, 'panel-successor']);
  await page.locator(opener).click();
  await page.locator('#panel-retire').click();
  await verify(page, evidence, 'retired', { open: false, focus: 'panel-successor', focusHit: 'panel-successor' });
  await page.locator('#panel-guide-trigger').click();
  await page.locator('#panel-jump-evidence').click();
  await verify(page, evidence, 'navigate', { open: false, hash: '#reader-evidence', focus: 'reader-evidence', ghost: null });
  await audit('modal', async auditPage => { await auditPage.locator(opener).click(); });
}

async function resize({ page, evidence, shot, tab }) {
  const field = new URL(page.url()).searchParams.has('scope') ? 'container' : 'root';
  await page.locator(opener).click();
  await page.mouse.move(35, 430);
  await page.mouse.wheel(0, 80);
  await page.waitForFunction(source => window.drawerProbe.state()[source][0] > 0, field);
  await tab();
  await page.keyboard.type('Same draft through every width');
  await page.keyboard.press('ArrowLeft');
  await page.evaluate(() => { window.initialDraft = document.getElementById('panel-draft'); });
  const initial = await verify(page, evidence, 'wide', { open: true, modal: false, focus: 'panel-draft' });
  for (const [width, modalMode] of [[1025, false], [1024, true], [390, true], [1025, false], [1440, false]]) {
    await page.setViewportSize({ width, height: 540 });
    await page.waitForFunction(expected => window.drawerProbe.state().modal === expected, modalMode);
    const final = await verify(page, evidence, width + '-' + Object.keys(evidence.steps).length, {
      open: true, modal: modalMode, focus: 'panel-draft', content: initial.content, animations: [], ghost: null,
    });
    assert.equal(final[field][0], initial[field][0], 'Resizing preserves the actual scroll offset');
    if (width === 1024 || width === 1025 && Object.keys(evidence.steps).length === 2) await shot('width-' + width);
  }
  await page.keyboard.press('Escape');
  const closed = await verify(page, evidence, 'final', { open: false, focus: 'panel-trigger', ghost: null });
  assert.equal(closed[field][0], initial[field][0]);
}

async function touch({ page, evidence, shot, audit }) {
  await page.touchscreen.tap(...await center(page, opener));
  await verify(page, evidence, 'tap-open', { open: true, modal: true, focus: 'panel-close' });
  await accessibility(page, evidence, 'modal', true, true);
  await shot('touch');
  await page.touchscreen.tap(...await center(page, '#panel-close'));
  await verify(page, evidence, 'tap-close', { open: false, focus: 'panel-trigger', focusHit: 'panel-trigger' });
  await page.touchscreen.tap(...await center(page, opener));
  await page.touchscreen.tap(...await center(page, '#panel-jump-evidence'));
  await verify(page, evidence, 'tap-navigate', { open: false, hash: '#reader-evidence', focus: 'reader-evidence' });
  await audit('modal-touch', async auditPage => { await auditPage.locator(opener).tap(); });
}

async function escapeFocus({ page, evidence, shot }) {
  const wide = page.viewportSize().width > 1024;
  const entry = wide ? '#panel-guide-trigger' : opener;
  const restored = wide ? 'panel-successor' : 'panel-trigger';
  await page.locator(entry).click();
  await verify(page, evidence, 'pointer-open', { open: true, modal: !wide, focus: 'panel-close' });
  if (wide) {
    await page.mouse.move(180, 280);
    await page.mouse.wheel(0, 1300);
    await page.waitForFunction(() => {
      const root = document.scrollingElement;
      return root.scrollHeight - root.clientHeight - root.scrollTop <= 1 &&
        document.getElementById('panel-guide-trigger').getBoundingClientRect().bottom <= 0;
    }, null, { timeout: 3500 });
  }
  const before = await verify(page, evidence, 'before-escape', { open: true, modal: !wide });
  before.entry = await page.locator(entry).evaluate(button => button.getBoundingClientRect().toJSON());
  await page.keyboard.press('Escape');
  await page.locator('#reader-panel').waitFor({ state: 'hidden' });
  const closed = await verify(page, evidence, 'escaped', { open: false, focus: restored, focusHit: restored, focusVisible: true });
  assert.deepEqual(closed.outline.slice(0, 2), ['2px', 'solid']);
  assert.equal(closed.root[0], before.root[0]);
  const input = await page.evaluate(() => window.labEvents.filter(event => event.trusted));
  assert.ok(input.some(event => event.type === 'pointerdown' && event.pointer === 'mouse' && event.target === entry.slice(1)));
  assert.ok(input.some(event => event.type === 'keydown' && event.key === 'Escape'));
  await shot('recovered-focus');
}

async function forced({ page, evidence, shot, tabTo }) {
  if (!await page.evaluate(() => matchMedia('(forced-colors: active)').matches)) return 'UNSUPPORTED';
  await tabTo(page.locator(opener));
  await page.keyboard.press('Enter');
  const active = await verify(page, evidence, 'forced', { open: true, modal: true, focus: 'panel-close', focusHit: 'panel-close' });
  const highlight = await page.locator('#panel-close').evaluate(button => {
    const probe = document.createElement('span');
    probe.style.color = 'Highlight';
    button.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  assert.deepEqual(active.outline, ['2px', 'solid', highlight]);
  await shot('forced');
  await page.keyboard.press('Escape');
  await verify(page, evidence, 'returned', { open: false, focus: 'panel-trigger', focusHit: 'panel-trigger' });
}

async function alternateTrigger({ page, evidence, tab, shot }) {
  async function click(selector) {
    const [x, y] = await center(page, selector);
    await page.mouse.click(x, y);
  }
  await click(opener);
  await verify(page, evidence, 'opened', { open: true, modal: false, focus: 'panel-close' });
  await click('#panel-guide-trigger');
  await verify(page, evidence, 'closed', { open: false, focus: 'panel-guide-trigger', focusHit: 'panel-guide-trigger' });
  await tab();
  await verify(page, evidence, 'next-tab', { open: false, focus: 'reader-review', focusHit: 'reader-review', focusVisible: true });
  await shot('next-tab');
  await click('#panel-guide-trigger');
  await verify(page, evidence, 'reopened', { open: true, focus: 'panel-close' });
  await page.keyboard.press('Escape');
  await verify(page, evidence, 'escape', { open: false, focus: 'panel-guide-trigger', focusHit: 'panel-guide-trigger', focusVisible: true });
  await click(opener);
  await click('#reader-review');
  await verify(page, evidence, 'external-link', { open: false, focus: 'reader-evidence', hash: '#reader-evidence', ghost: null });
}

export function panelScenarios(normal, mobile, compact) {
  const small = { width: 1440, height: 540 };
  const playing = { panel: true, viewport: mobile, input: 'keyboard', reducedMotion: 'no-preference' };
  return [
    { panel: true, name: 'pr06-alternate-trigger', viewport: normal, theme: 'day', input: 'mouse', run: alternateTrigger },
    { panel: true, name: 'pr06-alternate-trigger-motion', viewport: normal, theme: 'night', input: 'mouse', reducedMotion: 'no-preference', run: alternateTrigger },
    { ...playing, name: 'drawer-motion', theme: 'day', run: motion },
    { ...playing, name: 'drawer-interrupted', theme: 'night', extra: 'scope=container', run: interrupted },
    { ...playing, name: 'drawer-reduced', theme: 'day', run: reduced },
    { ...playing, name: 'drawer-golden', theme: 'night', run: golden },
    { panel: true, name: 'drawer-fixed', viewport: normal, theme: 'night', input: 'keyboard', run: wide },
    { panel: true, name: 'drawer-modal', viewport: mobile, theme: 'day', input: 'keyboard', run: modal },
    { panel: true, name: 'drawer-modal-container', viewport: compact, theme: 'night', input: 'keyboard', extra: 'scope=container', run: modal },
    { panel: true, name: 'drawer-resize-root', viewport: small, theme: 'night', input: 'mouse', run: resize },
    { panel: true, name: 'drawer-resize-container', viewport: small, theme: 'day', input: 'mouse', extra: 'scope=container', run: resize },
    { panel: true, name: 'drawer-touch', viewport: compact, theme: 'night', input: 'touch', hasTouch: true, extra: 'scope=container', run: touch },
    { panel: true, name: 'drawer-escape-trigger', viewport: { width: 390, height: 700 }, theme: 'day', input: 'mouse', run: escapeFocus },
    { panel: true, name: 'drawer-escape-fallback', viewport: { width: 1180, height: 385 }, theme: 'day', input: 'mouse', run: escapeFocus },
    { panel: true, name: 'drawer-forced', viewport: compact, theme: 'day', input: 'keyboard', forcedColors: 'active', run: forced },
  ];
}
