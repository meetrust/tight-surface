import assert from 'node:assert/strict';

export const scriptFailure = 'IR-10 fixture script failure';

function revealState() {
  const guide = document.querySelector('[data-reading-guide]');
  const graphic = guide.firstElementChild;
  const section = guide.closest('section');
  const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
  const css = getComputedStyle(graphic);
  const selected = document.querySelector('.reading-nav [aria-current]');
  const currentHeading = document.getElementById(selected.hash.slice(1));
  const position = element => element.getBoundingClientRect().toJSON();
  const content = [...section.querySelectorAll('h2, p, a')].map(element => {
    const rect = position(element);
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    const style = getComputedStyle(element);
    return { text: element.textContent, rect, visible: element.checkVisibility(),
      opacity: style.opacity, transform: style.transform, hit: element.contains(hit) };
  });
  const currentRect = position(currentHeading);
  const graphicRect = position(graphic);
  const bar = position(document.querySelector('.reading-bar'));
  const viewportContent = [...document.querySelectorAll('main :is(h1, h2, p, a, dt, dd, th, td)')].flatMap(element => {
    const rect = position(element);
    const top = Math.max(rect.top, bar.bottom);
    const bottom = Math.min(rect.bottom, innerHeight);
    const left = Math.max(rect.left, 0);
    const right = Math.min(rect.right, innerWidth);
    if (bottom <= top || right <= left) return [];
    const x = (left + right) / 2;
    const y = (top + bottom) / 2;
    return [{ text: element.textContent.trim(), rect, x, y,
      hit: element.contains(document.elementFromPoint(x, y)), opacity: getComputedStyle(element).opacity }];
  });
  return {
    time: performance.now(), theme: document.documentElement.dataset.theme,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    active: guide.hasAttribute('data-reveal-active'), focus: document.activeElement.id,
    current: [...document.querySelectorAll('.reading-nav [aria-current]')].map(link => link.hash),
    scope: scroller.id || 'root', x: scroller.scrollLeft, y: scroller.scrollTop, rootY: scrollY,
    max: scroller.scrollHeight - scroller.clientHeight, behavior: getComputedStyle(scroller).scrollBehavior,
    currentRect, currentHit: currentHeading.contains(document.elementFromPoint(
      currentRect.x + currentRect.width / 2, currentRect.y + currentRect.height / 2)),
    bar, viewportContent, guide: position(guide), graphic: graphicRect, hiddenFromAX: guide.ariaHidden,
    graphicHit: graphic.contains(document.elementFromPoint(graphicRect.x + 5, graphicRect.y + 5)),
    opacity: Number(css.opacity), transform: css.transform, content,
    fadeTransition: getComputedStyle(document.querySelector('.scroll-fade'), '::after').transitionDuration,
    tokens: Object.fromEntries(['dur', 'ease', 'enter-shift', 'enter-opacity', 'stagger', 'stagger-max']
      .map(name => [name, css.getPropertyValue('--' + name).trim()])),
    animations: document.getAnimations().map(anim => ({
      name: anim.animationName, target: anim.effect.target?.className,
      time: anim.currentTime, progress: anim.effect.getComputedTiming().progress,
      state: anim.playState, timing: anim.effect.getTiming(), frames: anim.effect.getKeyframes(),
    })),
  };
}

function observeReveal(mode, sample) {
  if (location.pathname !== '/reveal.html') return;
  const trace = window.revealTrace = { input: mode, lifecycle: [], frames: [], scrollFrames: [], activations: [],
    observer: [], observing: false };
  new MutationObserver(records => {
    for (const record of records) {
      trace.activations.push({ time: performance.now(), oldValue: record.oldValue,
        active: record.target.hasAttribute('data-reveal-active') });
    }
  }).observe(document, { subtree: true, attributeOldValue: true, attributeFilter: ['data-reveal-active'] });
  window.addEventListener('scroll', event => {
    if (event.target === document || event.target.id === 'reading-scroll') {
      requestAnimationFrame(() => { trace.scrollFrames.push(sample()); });
    }
  }, { capture: true, passive: true });
  if (mode === 'observer-missing') {
    window.IntersectionObserver = undefined;
    return;
  }
  const NativeObserver = window.IntersectionObserver;
  window.IntersectionObserver = class extends NativeObserver {
    constructor(callback, options) {
      super((entries, observer) => {
        trace.observer.push({ type: 'callback', time: performance.now(), observing: trace.observing,
          intersection: entries.map(entry => ({ time: entry.time, intersects: entry.isIntersecting,
            root: entry.rootBounds?.toJSON(), rect: entry.boundingClientRect.toJSON() })) });
        if (mode === 'pending-resize') {
          window.deliverRevealObservation = () => callback(entries, observer);
        } else callback(entries, observer);
      }, options);
    }
    observe(element) {
      super.observe(element);
      trace.observing = true;
      trace.observer.push({ type: 'observe', time: performance.now(), root: this.root?.id ?? null });
    }
    disconnect() {
      super.disconnect();
      trace.observing = false;
      trace.observer.push({ type: 'disconnect', time: performance.now() });
    }
    takeRecords() {
      const queued = super.takeRecords();
      trace.observer.push({ type: 'drain', time: performance.now(), length: queued.length });
      return queued;
    }
  };

  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
    if (document.querySelector('[data-reading-guide]')) {
      trace.lifecycle.push({ type: 'preference', matches: event.matches, state: sample() });
    }
  });
  for (const type of ['animationstart', 'animationend', 'animationcancel']) {
    document.addEventListener(type, event => {
      if (event.animationName !== 'reading-guide-enter') return;
      const graphic = event.target;
      const animation = graphic.getAnimations()[0];
      if (type === 'animationstart' && mode === 'golden') {
        animation.pause();
        animation.currentTime = 0;
      }
      trace.lifecycle.push({ type, trusted: event.isTrusted, elapsed: event.elapsedTime, state: sample() });
      if (type === 'animationstart' && mode !== 'golden') {
        function frame() {
          if (animation?.playState !== 'running' || !graphic.getAnimations().includes(animation)) return;
          trace.frames.push(sample());
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      }
    });
  }
}

export function revealProbe(mode) {
  return '(' + observeReveal + ')(' + JSON.stringify(mode) + ', ' + revealState + ')';
}

function graphicAnimation(state) {
  return state.animations.find(animation => animation.name === 'reading-guide-enter');
}

function checkFinal(state) {
  assert.equal(state.active, false);
  assert.equal(state.opacity, 1);
  assert.equal(state.transform, 'none');
  assert.equal(graphicAnimation(state), undefined);
  assert.equal(state.hiddenFromAX, 'true');
  assert.equal(state.graphicHit, false);
  checkReadable(state, false);
  if (state.reduced) {
    assert.deepEqual(state.animations, []);
    assert.equal(state.behavior, 'auto');
    assert.equal(state.fadeTransition, '0s');
  }
}

function checkReadable(state, hit) {
  for (const content of state.content) {
    assert.ok(content.text && content.visible && content.rect.height > 0);
    assert.equal(content.opacity, '1');
    assert.equal(content.transform, 'none');
    if (hit) assert.equal(content.hit, true, content.text);
  }
  assert.equal(state.graphicHit, false);
}

function checkPlayback(trace, terminal) {
  const lifecycle = trace.lifecycle.filter(event => event.type.startsWith('animation'));
  assert.deepEqual(lifecycle.map(event => event.type), ['animationstart', terminal]);
  assert.ok(lifecycle.every(event => event.trusted));
  const [start, end] = lifecycle;
  const animation = graphicAnimation(start.state);
  const duration = Number.parseFloat(start.state.tokens.dur) * (start.state.tokens.dur.endsWith('ms') ? 1 : 1000);
  assert.equal(animation.timing.duration, duration);
  assert.equal(animation.timing.iterations, 1);
  assert.equal(animation.timing.delay, 0);
  assert.equal(animation.timing.fill, 'none');
  const easing = value => value.match(/[\d.]+/g).map(Number);
  assert.deepEqual(easing(animation.frames[0].easing), easing(start.state.tokens.ease));
  assert.equal(Number(animation.frames[0].opacity), Number(start.state.tokens['enter-opacity']));
  assert.equal(animation.frames[0].transform, 'translateY(' + start.state.tokens['enter-shift'] + ')');
  assert.ok(trace.frames.some(frame => frame.opacity < 1 && graphicAnimation(frame).progress < 1));
  assert.ok(trace.frames.every(frame => graphicAnimation(frame)?.state === 'running'));
  assert.ok(trace.frames.every(frame => frame.opacity >= Number(start.state.tokens['enter-opacity'])));
  if (terminal === 'animationcancel') assert.ok(trace.inputArmedAt < start.state.time);
  for (const frame of trace.frames) checkReadable(frame, frame.y === start.state.y);
  if (terminal === 'animationend') assert.equal(Math.round(end.elapsed * 1000), duration);
  else assert.ok(end.elapsed * 1000 < duration, 'The live animation was interrupted before natural completion');
  assert.ok(trace.observer.some(entry => entry.type === 'callback' && entry.intersection.some(sample => sample.intersects)));
  assert.equal(trace.observer.filter(entry => entry.type === 'disconnect').length, 1);
  assert.equal(trace.observing, false);
  assert.equal(trace.observer.at(-1).type, 'drain');
  assert.ok(trace.observer.filter(entry => entry.type === 'callback').every(entry => entry.observing));
}

async function wheelTo(page, y, section) {
  await page.mouse.wheel(0, y);
  await page.waitForFunction(({ y, section }) => {
    const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
    const atEdge = y > 0 ? scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 2 : scroller.scrollTop <= 2;
    return atEdge && document.querySelector('.reading-nav [aria-current]')?.hash === section;
  }, { y, section });
  const state = await page.evaluate(revealState);
  assert.deepEqual(state.current, [section]);
  assert.equal(state.currentHit, true);
  if (state.scope !== 'root') assert.equal(state.rootY, 0);
  return state;
}

async function activateReadingLink(page, evidence, byKeyboard = false) {
  const link = page.getByRole('link', { name: 'Read the benchmarks' });
  assert.equal(await link.getAttribute('href'), '#benchmarks');
  if (byKeyboard) await page.keyboard.press('Enter');
  else await link.click();
  await page.waitForURL(/#benchmarks$/);
  const target = () => {
    const heading = document.getElementById('benchmarks');
    const rect = heading.getBoundingClientRect().toJSON();
    return {
      hash: location.hash, focus: document.activeElement.id, rect,
      y: (document.querySelector('[data-container]') ?? document.scrollingElement).scrollTop,
      hit: heading.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
    };
  };
  if (evidence.javaScriptEnabled) {
    await page.waitForFunction(() => {
      const heading = document.getElementById('benchmarks');
      const rect = heading.getBoundingClientRect();
      const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
      return scroller.scrollTop > 0 &&
        heading.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    });
  }
  evidence.action = await page.evaluate(target);
  assert.ok(evidence.action.y > 0);
  assert.equal(evidence.action.hit, true);
}

export async function prepareReveal(page, evidence) {
  page.setDefaultTimeout(5000);
  await page.waitForFunction(() => {
    const graphic = document.querySelector('.reading-guide-graphic');
    return window.readingEntrance && graphic && getComputedStyle(graphic).display === 'grid';
  });
  const mode = evidence.revealMode;
  const stages = evidence.reveal = { beforeEntry: await page.evaluate(revealState) };
  assert.equal(stages.beforeEntry.y, 0);
  assert.equal(await page.locator('#open-contents').isHidden(), true);
  if (['leave', 'occluded', 'reduce'].includes(mode)) {
    await page.evaluate(() => document.getElementById('overview-jump').focus({ preventScroll: true }));
    if (mode !== 'reduce') await page.mouse.move(170, 230);
    const delta = Math.ceil(stages.beforeEntry.guide.bottom - stages.beforeEntry.bar.bottom) + 8;
    return async release => {
      await Promise.all([
        page.waitForFunction(() => {
          const trace = window.revealTrace;
          trace.inputArmedAt ??= performance.now();
          return trace.frames.some(frame => frame.opacity < 1) &&
            document.querySelector('.reading-guide-graphic').getAnimations().some(animation => animation.playState === 'running');
        }),
        page.waitForFunction(() => window.revealTrace.inputArmedAt !== undefined).then(release),
      ]);

      if (mode === 'reduce') {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.waitForFunction(() => !window.revealTrace.observing);
        return;
      }
      if (mode === 'leave') {
        stages.away = await wheelTo(page, 2400, '#sources');
      } else {
        await page.mouse.wheel(0, delta);
        await page.waitForFunction(() =>
          window.revealTrace.scrollFrames.some(frame => frame.y > 0 && frame.guide.bottom <= frame.bar.bottom));
        stages.away = await page.evaluate(revealState);
        assert.ok(stages.away.guide.bottom > 0, 'Guide is still in the raw viewport beneath the sticky header');
        assert.ok(stages.away.guide.bottom <= stages.away.bar.bottom);
      }
      stages.returned = await wheelTo(page, -2400, '#overview');
    };
  }
  if (mode !== 'early-wheel') {
    const initiallyReduced = mode === 'early-reduce';
    assert.equal(stages.beforeEntry.reduced, initiallyReduced);
    assert.ok(stages.beforeEntry.guide.top >= stages.beforeEntry.bar.bottom);
    assert.ok(stages.beforeEntry.guide.bottom <= page.viewportSize().height);
    checkFinal(stages.beforeEntry);
    checkReadable(stages.beforeEntry, true);
    if (!initiallyReduced) await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() =>
      matchMedia('(prefers-reduced-motion: reduce)').matches && window.readingEntrance.signal.aborted);
    stages.reducedBeforeEntry = await page.evaluate(revealState);
    checkFinal(stages.reducedBeforeEntry);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
    stages.allowedBeforeEntry = await page.evaluate(revealState);
    checkFinal(stages.allowedBeforeEntry);
    assert.equal(stages.allowedBeforeEntry.y, 0);
    return;
  }
  assert.ok(stages.beforeEntry.guide.top >= page.viewportSize().height);
  await page.mouse.move(170, 230);
  await page.mouse.wheel(0, 210);
  await page.waitForFunction(() => {
    const guide = document.querySelector('[data-reading-guide]').getBoundingClientRect();
    return guide.top > document.querySelector('.reading-bar').getBoundingClientRect().bottom && guide.bottom < innerHeight;
  });
  stages.enteredBeforeEntry = await page.evaluate(revealState);
  assert.ok(stages.enteredBeforeEntry.y > 0);
  checkFinal(stages.enteredBeforeEntry);
}

async function runReveal({ page, evidence, shot, audit }, mode) {
  page.setDefaultTimeout(5000);
  const read = () => page.evaluate(revealState);
  const stages = evidence.reveal ??= {};
  const waitTerminal = type => page.waitForFunction(type =>
    window.revealTrace.lifecycle.some(event => event.type === type), type);

  if (mode === 'golden') {
    await waitTerminal('animationstart');
    for (const [label, progress] of [['initial', 0], ['midpoint', .5], ['end', 1]]) {
      await page.evaluate(fraction => {
        const animation = document.querySelector('.reading-guide-graphic').getAnimations()[0];
        animation.currentTime = animation.effect.getTiming().duration * fraction;
      }, progress);
      stages[label] = await read();
      checkReadable(stages[label], true);
      await shot('golden-' + label);
    }
    assert.equal(stages.initial.opacity, Number(stages.initial.tokens['enter-opacity']));
    assert.ok(stages.midpoint.opacity > stages.initial.opacity && stages.midpoint.opacity < 1);
    assert.equal(stages.end.opacity, 1);
    assert.equal(stages.end.transform, 'none');
    return activateReadingLink(page, evidence);
  }

  const wheelCancel = ['leave', 'occluded'].includes(mode);
  if (wheelCancel || ['natural', 'reduce'].includes(mode)) {
    const terminal = mode === 'natural' ? 'animationend' : 'animationcancel';
    await waitTerminal(terminal);
    stages.terminal = wheelCancel ? stages.away : await read();
    checkFinal(stages.terminal);
    const trace = await page.evaluate(() => window.revealTrace);
    checkPlayback(trace, terminal);
    const initial = trace.lifecycle.find(event => event.type === 'animationstart').state;
    if (wheelCancel) {
      if (mode === 'leave') assert.ok(stages.terminal.guide.bottom <= 0);
      const moving = [...trace.frames, ...trace.scrollFrames].filter(frame => frame.y !== initial.y);
      assert.ok(moving.some(frame => mode === 'leave' ? frame.guide.bottom <= 0 : frame.guide.bottom <= frame.bar.bottom));
      for (const frame of moving) {
        checkFinal(frame);
        assert.equal(frame.focus, 'overview-jump');
        assert.ok(frame.viewportContent.some(content => content.hit && content.opacity === '1'), 'A readable item is hit-testable while scrolling');
      }
    } else {
      assert.deepEqual(stages.terminal.guide, initial.guide);
      assert.deepEqual(stages.terminal.content, initial.content);
    }
    if (mode === 'reduce') {
      assert.equal(stages.terminal.reduced, true);
      assert.equal(stages.terminal.focus, 'overview-jump');
      await shot('reduced-terminal');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.mouse.move(170, 230);
      stages.away = await wheelTo(page, 2400, '#sources');
      checkFinal(stages.away);
    }
    if (!wheelCancel) await shot('terminal');
    if (mode !== 'natural') {
      stages.returned ??= await wheelTo(page, -2400, '#overview');
      assert.deepEqual(stages.returned.guide, initial.guide);
      assert.deepEqual(stages.returned.content, initial.content);
      assert.equal(stages.returned.focus, 'overview-jump');
      checkFinal(stages.returned);
      await shot('returned');
    }
    if (mode === 'natural' || mode === 'leave') {
      if (mode === 'leave') {
        const viewport = page.locator('#reading-scroll');
        assert.equal(await viewport.getAttribute('role'), 'group');
        assert.equal(await viewport.getAttribute('tabindex'), '0');
        assert.equal(await viewport.getAttribute('aria-describedby'), 'scroll-top');
      }
      evidence.revealAX = await page.locator('main').ariaSnapshot();
      assert.match(evidence.revealAX, /heading "Overview"/);
      assert.match(evidence.revealAX, /link "Read the benchmarks"/);
      assert.match(evidence.revealAX, /These benchmark records describe a local reading session/);
      assert.doesNotMatch(evidence.revealAX, /\bimg\b/);
      await audit('ir10-reading', async () => {});
    }
    await activateReadingLink(page, evidence, mode !== 'natural');
    return;
  }

  if (mode === 'pending-resize') {
    await page.waitForFunction(() => typeof window.deliverRevealObservation === 'function');
    stages.pending = await read();
    await page.setViewportSize({ width: page.viewportSize().width, height: 350 });
    await page.waitForFunction(() => window.readingEntrance.signal.aborted && !window.revealTrace.observing);
    await page.evaluate(() => window.deliverRevealObservation());
    stages.invalidated = await read();
    checkFinal(stages.invalidated);
    assert.ok(stages.invalidated.guide.top >= page.viewportSize().height);
    await page.setViewportSize(evidence.viewport);
  }

  if (mode.startsWith('early-')) {
    const beforeEntry = stages.enteredBeforeEntry ?? stages.allowedBeforeEntry;
    const token = beforeEntry.tokens.dur;
    await page.waitForTimeout(Number.parseFloat(token) * (token.endsWith('ms') ? 1 : 1000) + 50);
    stages.afterEntry = await read();
    checkFinal(stages.afterEntry);
    assert.equal(stages.afterEntry.y, beforeEntry.y);
    assert.equal(stages.afterEntry.scope, beforeEntry.scope);
    assert.deepEqual(stages.afterEntry.guide, beforeEntry.guide);
    assert.ok(stages.afterEntry.viewportContent.some(content => content.hit && content.opacity === '1'));
    await shot('after-adapter');
    if (mode === 'early-wheel') await wheelTo(page, -2400, '#overview');
  }

  const skip = mode === 'skip';
  if (skip) {
    await page.waitForFunction(() =>
      document.querySelector('[data-reading-guide]').getBoundingClientRect().bottom <= 0 &&
      document.querySelector('.reading-nav [aria-current]')?.hash === '#benchmarks');
  }
  stages.initial = await read();
  checkFinal(stages.initial);
  assert.equal(stages.initial.reduced, mode === 'initial-reduce');
  if (mode === 'below-fold') assert.ok(stages.initial.guide.top >= page.viewportSize().height);
  else if (!skip) checkReadable(stages.initial, true);
  await shot('static');
  if (skip) {
    await page.mouse.move(170, 230);
    stages.away = await wheelTo(page, 2400, '#sources');
    checkFinal(stages.away);
    stages.returned = await wheelTo(page, -2400, '#overview');
    checkFinal(stages.returned);
    checkReadable(stages.returned, true);
    assert.equal(stages.returned.focus, stages.initial.focus);
    await shot('first-visible');
  }
  if (mode === 'below-fold') {
    await page.mouse.move(170, 230);
    await page.mouse.wheel(0, 210);
    await page.waitForFunction(() => {
      const guide = document.querySelector('[data-reading-guide]').getBoundingClientRect();
      return guide.top > document.querySelector('.reading-bar').getBoundingClientRect().bottom &&
        guide.bottom < innerHeight;
    });
    stages.firstVisible = await read();
    checkFinal(stages.firstVisible);
    assert.ok(stages.firstVisible.y > stages.initial.y);
    await shot('first-visible');
  }
  if (skip) {
    const scrollFrames = await page.evaluate(() => window.revealTrace.scrollFrames);
    assert.ok(scrollFrames.some(frame => frame.y > stages.initial.y));
    for (const frame of scrollFrames) {
      checkFinal(frame);
      assert.ok(frame.viewportContent.some(content => content.hit && content.opacity === '1'));
    }
  }
  await activateReadingLink(page, evidence);
}

export function revealScenarios(normal, compact) {
  return [
    ['natural', 'natural', normal, 'night'],
    ['leave', 'leave', compact, 'day', 'scope=container'],
    ['occluded', 'occluded', compact, 'night'],
    ['reduce', 'reduce', compact, 'day'],
    ['skip-root', 'skip', compact, 'day', '', '#benchmarks'],
    ['skip-container', 'skip', compact, 'day', 'scope=container', '#benchmarks'],
    ['below-fold', 'below-fold', { width: compact.width, height: 350 }, 'night'],
    ['early-wheel-root', 'early-wheel', { width: compact.width, height: 350 }, 'day'],
    ['early-wheel-container', 'early-wheel', { width: compact.width, height: 350 }, 'day', 'scope=container'],
    ['early-reduce', 'early-reduce', compact, 'day'],
    ['early-reduce-toggle', 'early-reduce-toggle', compact, 'day', 'scope=container'],
    ['pending-resize', 'pending-resize', compact, 'day', 'scope=container'],
    ['initial-reduce', 'initial-reduce', compact, 'day'],
    ['observer-missing', 'observer-missing', normal, 'day'],
    ['no-script', 'no-script', normal, 'night'],
    ['script-failure', 'script-failure', normal, 'night'],
    ['golden', 'golden', compact, 'night', 'scope=container'],
  ].map(([label, reveal, viewport, theme, extra, fragment]) => ({
    name: 'reveal-' + label, reading: true, viewport, theme, extra, fragment, reveal,
    reducedMotion: ['initial-reduce', 'early-reduce'].includes(reveal) ? 'reduce' : 'no-preference',
    input: ['leave', 'occluded', 'reduce'].includes(reveal) ? 'keyboard' : 'mouse',
    run: params => runReveal(params, reveal),
  }));
}
