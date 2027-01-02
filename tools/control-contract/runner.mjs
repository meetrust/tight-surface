import { execFileSync } from 'node:child_process';
import { readFile, realpath } from 'node:fs/promises';
import { arch, platform, release, version } from 'node:os';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { chromium, firefox, webkit } from 'playwright';
import { compilePlan, compileProfile, isObject, registry, registrySha256, rules, sha256, statuses } from './plan.mjs';
import { measureControl, measurementRuleIds, validateMeasurementOptions } from './measure.mjs';
import { measureSemantics, semanticsRuleIds, validateSemanticsOptions } from './semantics.mjs';

const timeout = 10000;
const origin = 'http://control.test';
const root = fileURLToPath(new URL('../..', import.meta.url));
const designRoot = fileURLToPath(new URL('../../design-system/', import.meta.url));
const referenceRoot = fileURLToPath(new URL('./reference/dist/', import.meta.url));
const fixtureRoot = fileURLToPath(new URL('./fixtures/', import.meta.url));
const mime = new Map(Object.entries({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png' }));
const drivers = { chromium, webkit, firefox };
const executable = new Map([
  ...measurementRuleIds.map(id => [id, { measure: measureControl, validate: validateMeasurementOptions }]),
  ...semanticsRuleIds.map(id => [id, { measure: measureSemantics, validate: validateSemanticsOptions }]),
]);

function invalid(message) {
  throw new Error(message);
}

const message = error => String(error?.message ?? error);
const identityOf = () => {
  const git = (...args) => execFileSync('git', ['--no-optional-locks', '-C', root, ...args], { encoding: 'utf8' }).trim();
  try {
    return { repository: 'Tight Surface', commit: git('rev-parse', 'HEAD'), gitTree: git('rev-parse', 'HEAD^{tree}'),
      dirty: Boolean(git('status', '--porcelain=v1', '--untracked-files=normal')) };
  } catch {
    return { repository: 'Tight Surface', commit: null, gitTree: null, dirty: null };
  }
};

async function sources() {
  const files = ['runner.mjs', 'plan.mjs', 'measure.mjs', 'measurement-browser.js', 'semantics.mjs',
    '../content/browser/visibility.js', 'package-lock.json', 'result.schema.json'];
  return Object.fromEntries(await Promise.all(files.map(async file => [file, sha256(await readFile(new URL(file, import.meta.url)))])));
}

async function serve(route, records, faults) {
  const request = route.request();
  const url = new URL(request.url());
  const parts = /^\/(fixtures|references)\/(.+)$/.exec(url.pathname);
  const designToken = url.pathname === '/design-system/tokens.css';
  const contentType = mime.get(extname(url.pathname));
  if (url.origin !== origin || (!parts && !designToken) || !contentType || request.method() !== 'GET') {
    faults.push({ url: url.href, reason: 'Resource outside the local fixture router' });
    await route.abort();
    return;
  }
  try {
    const base = await realpath(designToken ? designRoot : parts[1] === 'fixtures' ? fixtureRoot : referenceRoot);
    const path = await realpath(resolve(base, designToken ? 'tokens.css' : decodeURIComponent(parts[2])));
    const inside = relative(base, path);
    if (!inside || isAbsolute(inside) || inside === '..' || inside.startsWith('..' + sep)) invalid('Resource escaped its fixture root');
    const bytes = await readFile(path);
    records.set(url.pathname, { path: url.pathname, bytes: bytes.length, sha256: sha256(bytes) });
    await route.fulfill({ contentType, body: bytes, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    faults.push({ url: url.href, reason: message(error) });
    await route.fulfill({ status: 404, contentType: 'text/plain', body: 'Control fixture resource unavailable' });
  }
}

async function inspectView(page) {
  return page.evaluate(() => {
    const matches = media => matchMedia(media).matches;
    return {
      url: location.href,
      viewport: { width: innerWidth, height: innerHeight, deviceScaleFactor: devicePixelRatio,
        scrollX, scrollY, visualWidth: visualViewport?.width ?? null, visualHeight: visualViewport?.height ?? null },
      theme: { marker: document.documentElement.dataset.theme ?? null, colorScheme: getComputedStyle(document.documentElement).colorScheme,
        foreground: getComputedStyle(document.body).color, pageBackground: getComputedStyle(document.body).backgroundColor,
        rootBackground: getComputedStyle(document.documentElement).backgroundColor },
      capabilities: { pointerFine: matches('(pointer: fine)'), pointerCoarse: matches('(pointer: coarse)'),
        anyPointerFine: matches('(any-pointer: fine)'), anyPointerCoarse: matches('(any-pointer: coarse)'),
        hover: matches('(hover: hover)'), anyHover: matches('(any-hover: hover)'), touchPoints: navigator.maxTouchPoints,
        forcedColors: matches('(forced-colors: active)'), reducedMotion: matches('(prefers-reduced-motion: reduce)'),
        horizontalViewportSegmentsTwo: matches('(horizontal-viewport-segments: 2)'),
        verticalViewportSegmentsTwo: matches('(vertical-viewport-segments: 2)'),
        pointerEvents: typeof PointerEvent === 'function', rangeRects: typeof Range.prototype.getClientRects === 'function' },
    };
  });
}

const result = (status, reason, expected, observed) => ({ status, reason, expected, observed });

async function measure(page, entry) {
  const { identity, target, check } = entry;
  const env = identity.environment;
  const url = new URL(identity.route, origin);
  url.searchParams.set('theme', env.theme);
  const faults = [];
  const resources = new Map();
  async function loadFixture(current, files) {
    current.setDefaultTimeout(timeout);
    current.on('pageerror', error => faults.push({ reason: message(error) }));
    await current.route('**/*', route => serve(route, files, faults));
    const response = await current.goto(url.href, { waitUntil: 'load', timeout });
    if (!response?.ok()) invalid(`Fixture navigation returned HTTP ${response?.status() ?? 'none'}`);
    if (target.ready) await current.locator(target.ready).waitFor({ state: 'attached', timeout });
    await current.waitForFunction(() => !document.fonts || document.fonts.status === 'loaded', null, { timeout });
    return inspectView(current);
  }
  let view = null;
  let observation;
  try {
    view = await loadFixture(page, resources);
    if (faults.length) invalid('Fixture emitted a resource or script error');
    if (view.theme.marker !== env.theme) invalid(`Product theme ${view.theme.marker} differs from requested ${env.theme}`);
    if (view.viewport.width !== env.width || view.viewport.height !== env.height || view.viewport.deviceScaleFactor !== env.deviceScaleFactor) {
      observation = result('NOT_TESTED', 'Actual CSS viewport or DPR differs from the declared environment', env, view.viewport);
    } else if ((env.forcedColors === 'active' && !view.capabilities.forcedColors) ||
      (env.reducedMotion === 'reduce' && !view.capabilities.reducedMotion)) {
      observation = result('UNSUPPORTED', 'Requested browser capability did not activate', env, view.capabilities);
    } else {
      const count = await page.locator(check.selector).count();
      if (count === 0) observation = result('NOT_TESTED', 'Control is absent from the declared state', { count: 1 }, { count });
      else if (count !== 1) observation = result('ERROR', 'Control selector is ambiguous in its declared state', { count: 1 }, { count });
      else {
        let axePage;
        if (env.engine === 'firefox' && semanticsRuleIds.includes(check.rule)) {
          // The context owns both pages and closes them after this one check.
          axePage = await page.context().newPage();
          const files = new Map();
          const replay = await loadFixture(axePage, files);
          if (!isDeepStrictEqual(view, replay) || !isDeepStrictEqual(resources, files)) {
            invalid('Firefox axe replay has a different environment or resource manifest');
          }
        }
        observation = await executable.get(check.rule).measure({ page, axePage, ruleId: check.rule, selector: check.selector, options: check.options ?? {}, target });
        if (!statuses.includes(observation?.status) || typeof observation.reason !== 'string' || !observation.reason.trim() ||
          !isObject(observation.observed) || !isObject(observation.expected)) invalid('Rule returned an invalid measurement');
        if (faults.length) invalid('Fixture emitted a resource or script error during measurement');
      }
    }
  } catch (error) {
    observation = result('ERROR', message(error), { execution: 'complete' }, { faults });
  }
  return { observation, view: { ...view, resources: [...resources.values()].sort((a, b) => a.path.localeCompare(b.path)), faults } };
}

function reportFor({ mode, planBytes, profileBytes }) {
  const artifact = bytes => bytes ? { sha256: sha256(bytes), bytes: bytes.length } : null;
  return { schemaVersion: 1, contractVersion: registry.contractVersion, fixtureVersion: null, registrySha256,
    plan: artifact(planBytes), profile: artifact(profileBytes), source: identityOf(), ruleSources: {},
    host: { platform: platform(), architecture: arch(), osRelease: release(), osVersion: version(), node: process.version },
    results: [], requiredChecks: [], gate: { mode, passed: false, required: 0, requiredCompleted: 0,
      unobserved: 0, blocking: 0, pendingManualReview: 0, counts: Object.fromEntries(statuses.map(status => [status, 0])) } };
}

export function invalidReport(mode, error) {
  return { ...reportFor({ mode }), error: message(error) };
}

function append(report, entry, observation, browser, view) {
  const { identity, check } = entry;
  const index = report.results.length;
  report.requiredChecks.push({ identity, resultIndex: index });
  report.results.push({ identity, selector: check.selector, ruleVersion: rules.get(identity.rule).version,
    ...observation, browser, view, evidence: [`#/results/${index}/observed`, `#/results/${index}/view`],
    ...(check.exception ? { exception: { ...check.exception, evidenceVerification: 'manual_review_required' } } : {}) });
}

function finish(report) {
  const { gate } = report;
  gate.required = report.requiredChecks.length;
  for (const { status, exception } of report.results) {
    gate.counts[status]++;
    if (['PASS', 'FAIL', 'N/A'].includes(status)) gate.requiredCompleted++;
    if (status !== 'PASS' || exception) gate.blocking++;
    if (exception) gate.pendingManualReview++;
  }
  gate.unobserved = gate.required - gate.requiredCompleted;
  gate.passed = gate.mode === 'formal' && gate.required > 0 && gate.blocking === 0 && !report.error;
  return report;
}

// The approved 234-check reference plan is identified by its exact serialized bytes.
const approvedPlanSha256 = 'fdc0d2d986c459e667d34603ee5e498a520bf9f96fabf022fe256895a0be2b34';

export async function execute({ planBytes, profileBytes, mode = 'formal', only }) {
  const report = reportFor({ mode, planBytes, profileBytes });
  const browsers = new Map();
  try {
    if (mode === 'formal' && report.plan?.sha256 !== approvedPlanSha256) {
      invalid('Formal execution requires the approved reference plan bytes. Use diagnostic mode for custom plans.');
    }
    if (rules.size !== registry.rules.length || executable.size !== rules.size ||
      [...rules.keys()].some(id => !executable.has(id))) invalid('Rule registry and executable rules disagree');
    const plan = JSON.parse(planBytes);
    const entries = compilePlan(plan);
    for (const { identity, check } of entries) {
      const error = executable.get(check.rule).validate(check.rule, check.options ?? {});
      if (error) invalid(`${identity.target}/${identity.region}/${identity.control}/${check.rule}: ${error}`);
    }
    const selected = compileProfile(profileBytes ? JSON.parse(profileBytes) : undefined, entries);
    if (only && !entries.some(entry => entry.identity.target === only)) invalid(`Unknown diagnostic target: ${only}`);
    report.fixtureVersion = plan.fixtureVersion;
    report.ruleSources = await sources();
    const playwright = JSON.parse(await readFile(new URL('./node_modules/playwright/package.json', import.meta.url))).version;
    const pins = JSON.parse(await readFile(new URL('./node_modules/playwright-core/browsers.json', import.meta.url))).browsers;
    for (const entry of entries) {
      const { identity } = entry;
      if (!selected.has(entry.key) || only && identity.target !== only) {
        append(report, entry, result('NOT_TESTED', 'Planned required check was not selected for execution', { execution: 'complete' }, { selected: false }), null, null);
        continue;
      }
      const env = identity.environment;
      let context;
      let browserInfo = null;
      try {
        const driver = drivers[env.engine];
        if (!browsers.has(env.engine)) browsers.set(env.engine, driver.launch({ headless: true, timeout }));
        const browser = await browsers.get(env.engine);
        const pin = pins.find(item => item.name === (env.engine === 'chromium' ? 'chromium-headless-shell' : env.engine));
        browserInfo = { engine: env.engine, version: browser.version(), playwright, driverRevision: pin?.revision ?? null,
          inputSource: 'Playwright browser input and capability emulation on the recorded host' };
        context = await browser.newContext({ viewport: { width: env.width, height: env.height }, deviceScaleFactor: env.deviceScaleFactor,
          hasTouch: ['touch', 'hybrid'].includes(env.input), isMobile: env.mobileViewport, forcedColors: env.forcedColors,
          reducedMotion: env.reducedMotion, colorScheme: env.theme === 'day' ? 'light' : 'dark', serviceWorkers: 'block' });
        const page = await context.newPage();
        const { observation, view } = await measure(page, entry);
        append(report, entry, observation, browserInfo, view);
      } catch (error) {
        append(report, entry, result('ERROR', message(error), { execution: 'complete' }, { engine: env.engine }), browserInfo, null);
      } finally {
        if (context) await context.close().catch(error => {
          report.error = `Browser context cleanup failed: ${message(error)}`;
        });
      }
    }
  } catch (error) {
    report.error = message(error);
  } finally {
    await Promise.allSettled([...browsers.values()].map(async launched => (await launched).close()));
  }
  return finish(report);
}
