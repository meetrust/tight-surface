import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { serveFixtures } from '../../../content/fixtures/server.mjs';

const output = resolve(process.argv[2] ?? fileURLToPath(new URL('../../../out/reading-teardown', import.meta.url)));
const dist = fileURLToPath(new URL('../../../out/interaction-lab', import.meta.url));
const source = await readFile(new URL('./scroll.mjs', import.meta.url));
const sourceSHA256 = createHash('sha256').update(source).digest('hex');
const server = await serveFixtures(dist);

function observeTeardown(embedded) {
  const navigationSignals = [];
  const mediaSignals = [];
  const scrollCalls = [];
  const stops = [];
  const handoffs = new Set();
  const nativeScroll = Element.prototype.scroll;
  Element.prototype.scroll = function (options) {
    stops.push({ time: performance.now(), target: this.id || this.tagName, from: this.scrollTop, ...options });
    return nativeScroll.apply(this, arguments);
  };
  const input = [];
  const pendingFrames = new Set();
  const canceledFrames = [];
  let disconnected = 0;
  let media;
  const schedule = requestAnimationFrame.bind(window);
  const cancel = cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => {
    const frame = schedule(time => {
      pendingFrames.delete(frame);
      callback(time);
    });
    if (new Error().stack.includes('reading-source.mjs')) pendingFrames.add(frame);
    return frame;
  };
  window.cancelAnimationFrame = frame => {
    if (pendingFrames.delete(frame)) canceledFrames.push(frame);
    cancel(frame);
  };
  for (const type of ['keydown', 'wheel', 'click']) {
    document.addEventListener(type, event => {
      input.push({ type, target: event.target.id, key: event.key, deltaY: event.deltaY, trusted: event.isTrusted, time: performance.now() });
    }, true);
  }
  const listen = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, handler, options) {
    if (options?.signal) {
      if (options.once && type === 'scroll') handoffs.add(options.signal);
      if (this === navigation) navigationSignals.push(options.signal);
      if (type === 'change' && this instanceof MediaQueryList && this.media === '(prefers-reduced-motion: reduce)') {
        media = this;
        mediaSignals.push(options.signal);
      }
    }
    return listen.call(this, type, handler, options);
  };
  const disconnect = ResizeObserver.prototype.disconnect;
  ResizeObserver.prototype.disconnect = function () {
    disconnected++;
    return disconnect.call(this);
  };
  const scroll = Element.prototype.scrollTo;
  Element.prototype.scrollTo = function (...args) {
    scrollCalls.push({ target: this.id || this.tagName, top: args[0]?.top, behavior: args[0]?.behavior, time: performance.now() });
    return scroll.apply(this, args);
  };
  const scroller = () => embedded ? document.getElementById('reading-scroll') : document.scrollingElement;
  window.observeReading = () => {
    const element = scroller();
    const heading = document.getElementById('sources');
    return {
      y: element.scrollTop, max: element.scrollHeight - element.clientHeight, time: performance.now(),
      margins: [heading.style.scrollMarginBlockStart, heading.style.scrollMarginBlockEnd], historyLength: history.length,
      focus: document.activeElement.id, hash: location.hash, rootY: scrollY, style: element.style.scrollBehavior,
      stops: stops.slice(), handoffs: [...handoffs].map(signal => signal.aborted),
      input: input.slice(), scrollCalls: scrollCalls.slice(), pendingFrames: [...pendingFrames],
      canceledFrames: canceledFrames.slice(), disconnected,
      navigationAborted: navigationSignals.map(signal => signal.aborted),
      mediaAborted: mediaSignals.map(signal => signal.aborted),
    };
  };
  window.fragmentEvents = [];
  for (const type of ['popstate', 'hashchange']) {
    window.addEventListener(type, event => {
      window.fragmentEvents.push({ type, trusted: event.isTrusted, y: scroller().scrollTop, hash: location.hash, time: performance.now() });
      if (type === 'hashchange' && location.hash === '#sources') window.entryFrames = window.readingFrames();
    }, true);
  }
  window.readingFrames = async () => {
    const samples = [];
    for (let i = 0; i < 12; i++) {
      await new Promise(schedule);
      samples.push({ time: performance.now(), y: scroller().scrollTop });
    }
    return samples;
  };
  window.readingMediaChange = () => new Promise(resolve => {
    media.addEventListener('change', () => resolve(window.observeReading()), { once: true });
  });
}

async function measure(browser, engine, scope, action, result) {
  const embedded = scope === 'container';
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  try {
    await page.addInitScript(observeTeardown, embedded);
    result.sourceRequests = [];
    await page.route('**/reading-source.mjs', async route => {
      await route.fulfill({ body: source, contentType: 'text/javascript' });
      result.sourceRequests.push({ url: route.request().url(), sourceSHA256 });
    });
    await page.route('**/assets/scroll-entry-*.js', route => route.fulfill({
      contentType: 'text/javascript',
      body: "import { bindReading } from '/reading-source.mjs'; window.disposeReading = bindReading(" + embedded + ");",
    }));
    result.url = server.origin + '/scroll.html?theme=day&scope=' + scope;
    await page.goto(result.url);
    await page.waitForFunction(() => typeof window.disposeReading === 'function');

    if (action === 'restore-dispose') {
      // Supply the same companion state a reload consumes, then dispose with its restore frame pending.
      await page.route('**/assets/scroll-entry-*.js', route => route.fulfill({
        contentType: 'text/javascript',
        body: "import { bindReading } from '/reading-source.mjs';" +
          "const key = navigation.currentEntry.key;" +
          "sessionStorage.setItem('ts-reading:' + key, JSON.stringify({ key, y: 80 }));" +
          "const scroller = " + (embedded ? "document.getElementById('reading-scroll')" : "document.scrollingElement") + ";" +
          "scroller.style.scrollBehavior = 'smooth'; const dispose = bindReading(" + embedded + ");" +
          "const pending = window.observeReading(); dispose(); window.restoreDisposed = { pending, disposed: window.observeReading() };",
      }));
      await page.reload();
      Object.assign(result, await page.evaluate(() => window.restoreDisposed));
      assert.equal(result.pending.style, 'auto');
      assert.equal(result.disposed.style, 'smooth');
      assert.ok(result.pending.pendingFrames.length > 0);
      assert.ok(result.pending.pendingFrames.every(frame => result.disposed.canceledFrames.includes(frame)));
      assert.ok(result.disposed.disconnected > result.pending.disconnected);
      assert.deepEqual(result.disposed.navigationAborted, result.pending.navigationAborted.map(() => true));
      assert.deepEqual(result.disposed.mediaAborted, [true]);
      return;
    }

    const tab = engine === 'webkit' ? 'Alt+Tab' : 'Tab';
    for (let i = 0; i < 10; i++) {
      if (await page.evaluate(() => document.activeElement.id === 'jump-sources')) break;
      await page.keyboard.press(tab);
    }
    assert.equal(await page.evaluate(() => document.activeElement.id), 'jump-sources');
    if (action === 'wheel') await page.mouse.move(360, 240);
    if (action === 'cancel-default') {
      await page.evaluate(() => window.addEventListener('click', event => {
        if (event.target.id !== 'jump-sources') return;
        window.canceledEntry = window.observeReading();
        event.preventDefault();
      }, { once: true }));
      await page.keyboard.press('Enter');
      result.staged = await page.evaluate(() => window.canceledEntry);
      result.frames = await page.evaluate(() => window.readingFrames());
      result.settled = await page.evaluate(() => window.observeReading());
      assert.equal(result.settled.hash, '');
      assert.equal(result.settled.y, 0);
      assert.equal(result.settled.style, '');
      assert.deepEqual(result.settled.margins, ['', '']);
      assert.deepEqual(result.settled.scrollCalls, []);
      assert.deepEqual(result.settled.stops, []);
      assert.ok(result.settled.input.some(event => event.type === 'click' && event.trusted && event.target === 'jump-sources'));
      return;
    }
    const moving = () => page.waitForFunction(() => {
      const { y, max } = window.observeReading();
      return y > 180 && y < max - 200;
    }, null, { timeout: 1250, polling: engine === 'firefox' ? 16 : 'raf' });
    // Firefox can coalesce the first scheduled keyboard response with later rendering.
    const firefoxMovement = engine === 'firefox' ? moving() : undefined;
    const enter = page.keyboard.press('Enter');
    if (!firefoxMovement) await enter;
    await (firefoxMovement ?? moving());
    if (action === 'dispose') {
      Object.assign(result, await page.evaluate(() => {
        const before = window.observeReading();
        document.getElementById('overview-jump').focus({ preventScroll: true });
        const pending = window.observeReading();
        window.disposeReading();
        const disposed = window.observeReading();
        window.afterDisposal = window.readingFrames();
        return { before, pending, disposed };
      }));
    } else result.before = await page.evaluate(() => window.observeReading());
    await enter;
    assert.equal(result.before.hash, '#sources');
    assert.ok(result.before.input.some(event => event.trusted && event.key === 'Tab'));
    assert.ok(result.before.input.some(event => event.trusted && event.key === 'Enter'));

    if (action === 'dispose') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      result.frames = await page.evaluate(() => window.afterDisposal);
      await page.waitForTimeout(500);
      result.settled = await page.evaluate(() => window.observeReading());
      const { before, pending, disposed, frames, settled } = result;
      assert.ok(disposed.disconnected > before.disconnected);
      const correction = pending.pendingFrames.filter(frame => !before.pendingFrames.includes(frame));
      assert.ok(correction.length > 0);
      assert.ok(pending.pendingFrames.every(frame => disposed.canceledFrames.includes(frame)));
      assert.deepEqual(disposed.navigationAborted, before.navigationAborted.map(() => true));
      assert.deepEqual(disposed.mediaAborted, [true]);
      assert.equal(disposed.style, before.style);
      assert.deepEqual(disposed.margins, before.margins);
      assert.deepEqual(settled.scrollCalls, disposed.scrollCalls);
      assert.deepEqual(before.stops, []);
      assert.ok(settled.handoffs.every(Boolean));
      const correctionWrites = settled.stops.slice(disposed.stops.length);
      assert.ok(correctionWrites.length <= 1);
      for (const write of correctionWrites) {
        assert.equal(write.top, pending.y);
        assert.equal(write.behavior, 'instant');
        assert.ok(write.time <= frames[0].time && write.from > pending.y);
      }
      // Gecko stores scroll offsets in CSS app units (1/60px).
      const precision = engine === 'firefox' ? 0.02 : 0;
      for (const measurement of [disposed, ...frames, settled]) {
        assert.ok(Math.abs(measurement.y - pending.y) <= precision,
          'Scroll moved from ' + pending.y + ' to ' + measurement.y + ' after disposal');
      }
    } else if (action === 'reduce') {
      await page.evaluate(() => { window.onReduce = window.readingMediaChange(); });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      result.changed = await page.evaluate(() => window.onReduce);
      result.frames = await page.evaluate(() => window.readingFrames());
      for (const sample of [result.changed, ...result.frames]) assert.ok(result.changed.max - sample.y <= 1);
      assert.equal(result.changed.focus, 'sources');
      assert.equal(result.changed.hash, '#sources');
    } else if (action === 'replace') {
      const link = page.locator('#jump-benchmarks');
      await link.click();
      await page.waitForFunction(() => {
        const heading = document.getElementById('benchmarks');
        const rect = heading.getBoundingClientRect();
        const header = document.querySelector('.reading-bar').getBoundingClientRect();
        return document.activeElement === heading && location.hash === '#benchmarks' &&
          rect.top >= header.bottom + 5 && rect.top < header.bottom + 16;
      }, null, { timeout: 1250 });
      result.frames = await page.evaluate(() => window.readingFrames());
      await page.waitForTimeout(500);
      result.settled = await page.evaluate(() => window.observeReading());
      assert.equal(result.settled.focus, 'benchmarks');
      assert.equal(result.settled.hash, '#benchmarks');
      assert.ok(result.settled.y < result.settled.max - 100);
      assert.deepEqual(await page.evaluate(() => window.fragmentEvents.filter(event => event.type === 'hashchange' && event.trusted)
        .map(event => event.hash)), ['#sources', '#benchmarks']);
      assert.ok(result.settled.input.some(event => event.type === 'click' && event.trusted && event.target === 'jump-benchmarks'));
      await page.keyboard.press(tab);
      result.next = await page.evaluate(() => window.observeReading());
      assert.equal(result.next.focus, 'benchmark-jump');
    } else if (action === 'repeat') {
      await page.waitForFunction(() => {
        const { y, max } = window.observeReading();
        return max - y <= 1;
      });
      const link = page.locator('#jump-sources');
      await page.mouse.move(360, 240);
      await page.mouse.wheel(0, -1800);
      await page.waitForFunction(() => window.observeReading().y === 0, null, { timeout: 1250 });
      result.repeatedFrom = await page.evaluate(() => window.observeReading());
      await link.click();
      await page.waitForFunction(() => {
        const { y, max, focus } = window.observeReading();
        return max - y <= 1 && focus === 'sources';
      });
      result.settled = await page.evaluate(() => window.observeReading());
      assert.equal(result.settled.hash, '#sources');
      assert.equal(result.settled.historyLength, result.repeatedFrom.historyLength);
      assert.equal(result.settled.style, '');
      assert.deepEqual(result.settled.margins, ['', '']);
      // A repeated link samples a live binding. Check actual disposal separately.
      result.repeatCleanup = await page.evaluate(async () => {
        const live = window.observeReading();
        window.disposeReading();
        await window.readingFrames();
        return { live, disposed: window.observeReading() };
      });
      const { live, disposed } = result.repeatCleanup;
      assert.deepEqual(disposed.pendingFrames, []);
      assert.ok(disposed.disconnected > live.disconnected);
      assert.deepEqual(disposed.navigationAborted, live.navigationAborted.map(() => true));
      assert.deepEqual(disposed.mediaAborted, [true]);
      assert.equal(disposed.focus, live.focus);
      assert.deepEqual(disposed.scrollCalls, live.scrollCalls);
      assert.deepEqual(disposed.stops, live.stops);
    } else {
      await page.mouse.wheel(0, -1800);
      await page.waitForFunction(() => window.observeReading().input.some(event => event.type === 'wheel' && event.trusted));
      result.takeoverFrames = await page.evaluate(() => window.readingFrames());
      result.takeover = await page.evaluate(() => window.observeReading());
      const wheel = result.takeover.input.find(event => event.type === 'wheel' && event.trusted);
      assert.ok(result.takeoverFrames.every(sample => sample.y < result.takeover.max - 100));
      assert.ok(result.takeover.scrollCalls.every(call => call.time <= wheel.time));
      assert.deepEqual(result.before.stops, []);
      assert.ok(result.takeover.stops.length <= 2);
      assert.ok(result.takeover.stops.every(call => call.time >= wheel.time && call.time <= result.takeoverFrames[0].time));
      await page.mouse.wheel(0, -1800);
      await page.waitForFunction(() => window.observeReading().y === 0, null, { timeout: 1250 });
      result.frames = await page.evaluate(() => window.readingFrames());
      await page.waitForTimeout(500);
      result.settled = await page.evaluate(() => window.observeReading());
      assert.ok(result.settled.input.some(event => event.type === 'wheel' && event.trusted && event.deltaY < 0));
      for (const sample of [...result.frames, result.settled]) assert.equal(sample.y, 0);
      assert.equal(result.settled.hash, '#sources');
    }
    result.fragmentEvents = await page.evaluate(() => window.fragmentEvents);
    const changed = result.fragmentEvents.find(event => event.type === 'hashchange' && event.hash === '#sources');
    assert.ok(changed?.trusted, 'The browser dispatched the fragment lifecycle event');
    if (action === 'dispose') {
      result.entryFrames = await page.evaluate(() => window.entryFrames);
      const positions = [changed.y, ...result.entryFrames.filter(frame => frame.time < result.pending.time).map(frame => frame.y)];
      assert.ok(positions.every((y, index) => !index || y >= positions[index - 1]), 'No scroll jump before the owned animation');
      assert.equal(changed.y, 0, 'Native fragment commit preserves the starting offset');
    }
    if (embedded) {
      for (const sample of [result.before, result.disposed, result.changed, result.settled].filter(Boolean)) assert.equal(sample.rootY, 0);
    }
  } finally {
    result.final = await page.evaluate(() => window.observeReading()).catch(() => null);
    await page.close();
  }
}

await mkdir(output, { recursive: true });
const suites = await Promise.allSettled([chromium, firefox, webkit].map(async browserType => {
  const engine = browserType.name();
  const browser = await browserType.launch();
  const results = [];
  try {
    for (const scope of ['root', 'container']) {
      for (const action of ['dispose', 'reduce', 'wheel', 'replace', 'repeat', 'cancel-default', 'restore-dispose']) {
        const result = { engine, version: browser.version(), scope, action };
        try {
          await measure(browser, engine, scope, action, result);
          assert.equal(result.sourceRequests.length, action === 'restore-dispose' ? 2 : 1);
          result.status = 'PASS';
        } catch (error) {
          result.status = 'FAIL';
          result.failure = error.stack;
        }
        results.push(result);
        console.log(result.status, engine, scope, action);
      }
    }
  } finally {
    await browser.close();
  }
  return results;
}));
await server.close();
const results = suites.flatMap(suite => suite.status === 'fulfilled' ? suite.value : []);
const errors = suites.flatMap(suite => suite.status === 'rejected' ? [String(suite.reason)] : []);
const head = execFileSync('git', ['rev-parse', 'HEAD', 'HEAD^{tree}'], { encoding: 'utf8' }).trim().split('\n');
process.exitCode = results.length !== 42 || results.some(result => result.status !== 'PASS') ? 1 : 0;
await writeFile(join(output, 'summary.json'), JSON.stringify({ head, command: process.argv, exitCode: process.exitCode, errors, results }, null, 2) + '\n');
