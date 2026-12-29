import { readFile } from 'node:fs/promises';
import { arch, platform, release, version } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { digest, nonempty, object, readSource, resolveInside } from './data-source.mjs';

const registryBytes = await readFile(new URL('./rules.json', import.meta.url));
export const registry = JSON.parse(registryBytes);
const rules = new Map(registry.rules.map(rule => [rule.id, rule]));
const modules = new Map();
const browsers = new Set(['chromium', 'webkit']);
const statuses = new Set(['PASS', 'FAIL', 'N/A', 'UNSUPPORTED', 'NOT_TESTED', 'ERROR']);
const completedStatuses = new Set(['PASS', 'FAIL', 'N/A']);
const require = createRequire(import.meta.url);
const timeout = 15000;
const visibilityModules = new Set(['layout.js', 'semantics.js', 'data.js']);
const executable = async module => {
  if (!modules.has(module)) {
    const paths = visibilityModules.has(module) ? ['visibility.js', module] : [module];
    const files = await Promise.all(paths.map(path => readFile(new URL(`./browser/${path}`, import.meta.url), 'utf8')));
    const source = files.join('\n');
    const evaluate = new Function('input', `${source}
      const roots = document.querySelectorAll(input.selector);
      if (roots.length !== 1) return {
        status: roots.length ? 'ERROR' : 'NOT_TESTED',
        reason: roots.length ? 'Scope selector is ambiguous' : 'Scope is absent from the current state',
        expected: { roots: 1 }, observed: { roots: roots.length, selector: input.selector }
      };
      return measure(input.id, roots[0], input.options);
    `);
    modules.set(module, { evaluate, sha256: digest(source), paths: paths.map(path => `browser/${path}`) });
  }
  return modules.get(module);
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const artifact = bytes => ({ sha256: digest(bytes), bytes: bytes.length });
const failure = (status, reason, expected = {}, observed = {}) => ({ status, reason, expected, observed });
const errorMessage = error => String(error?.message ?? error);
const declaredText = value => nonempty(value) ? value : null;

export function newReport(profile, declarationBytes) {
  return {
    schema_version: 1,
    contract_version: registry.contract_version,
    fixture_version: profile?.fixture_version ?? null,
    identity_binding: 'caller-declared-source; local entry bytes hashed when applicable',
    registry_sha256: digest(registryBytes),
    declaration: declarationBytes ? artifact(declarationBytes) : null,
    declaration_trust: { reason_and_evidence: 'caller_asserted', independent_review: 'not_verified' },
    host: { platform: platform(), architecture: arch(), os_release: release(), os_version: version(), node: process.version },
    results: [],
    views: [],
    required_checks: [],
    gate: { mode: 'formal', targets: 0, passed: false, required: 0, blocking: 0, counts: {} },
  };
}

export function append(report, profile, target, check, measurement, meta = {}) {
  const id = nonempty(check?.id) ? check.id : null;
  const rule = rules.get(id);
  const result = {
    contract_version: registry.contract_version,
    rule_id: id,
    rule_version: rule?.version ?? null,
    repository: declaredText(profile?.repository),
    commit: declaredText(profile?.commit),
    git_tree: declaredText(profile?.git_tree),
    route: declaredText(target?.route),
    state: declaredText(target?.state),
    region: declaredText(check?.region),
    component: declaredText(check?.component),
    selector: declaredText(check?.selector),
    adapter: declaredText(target?.adapter),
    browser_engine: declaredText(target?.browser),
    browser_version: meta.browser_version ?? null,
    viewport: meta.viewport ?? null,
    product_theme: meta.product_theme ?? null,
    system_preferences: meta.system_preferences ?? null,
    rule_sha256: meta.rule_sha256 ?? null,
    rule_sources: meta.rule_sources ?? null,
    check_identity: meta.check_identity ?? null,
    required: check?.required !== false,
    ...measurement,
    evidence_refs: [`#/results/${report.results.length}/observed`],
  };
  if (Number.isInteger(meta.view)) result.evidence_refs.push(`#/views/${meta.view}`);
  if (meta.viewport === null) result.requested_viewport = target?.viewport ?? null;
  if (result.status === 'N/A' && check?.allow_na) {
    const { reason, evidence } = check.allow_na;
    result.acceptance = { reason, evidence, evidence_verification: 'manual_review_required' };
  }
  report.results.push(result);
  return result;
}

export function finish(report, profile) {
  const counts = Object.fromEntries([...statuses].map(status => [status, 0]));
  for (const requiredCheck of report.required_checks) {
    if (requiredCheck.result_index !== null) continue;
    const { identity } = requiredCheck;
    requiredCheck.result_index = report.results.length;
    append(report, profile, identity, { id: identity.rule_id, region: identity.region, selector: identity.selector },
      failure('NOT_TESTED', 'Planned required check did not run', { execution: 'complete' }, { identity }),
      { check_identity: identity });
  }
  let blocking = 0;
  let manualReview = 0;
  for (const result of report.results) {
    counts[result.status]++;
    if (result.status === 'ERROR' || (result.required && result.status !== 'PASS' && !result.acceptance)) blocking++;
    if (result.required && result.acceptance) manualReview++;
  }
  const required = report.required_checks.length;
  const completed = report.required_checks.filter(check => completedStatuses.has(report.results[check.result_index].status)).length;
  const coverageComplete = required > 0 && completed === required;
  const { mode, targets } = report.gate;
  report.gate = { mode, targets, passed: mode === 'formal' && coverageComplete && blocking === 0, required,
    required_completed: completed, required_unobserved: required - completed, coverage_complete: coverageComplete,
    manual_review_required: manualReview, blocking, counts };
  return report;
}

export function validateProfile(profile) {
  assert(object(profile) && profile.schema_version === 1, 'Expected profile schema_version 1');
  assert(nonempty(profile.repository), 'Repository is required');
  assert(typeof profile.commit === 'string' && /^[a-f0-9]{40}$/.test(profile.commit), 'Full commit SHA is required');
  assert(typeof profile.git_tree === 'string' && /^[a-f0-9]{40}$/.test(profile.git_tree), 'Full git_tree SHA is required');
  assert(profile.fixture_version === undefined || nonempty(profile.fixture_version), 'Invalid fixture_version');
  assert(Array.isArray(profile.targets) && profile.targets.length > 0, 'At least one target is required');
}

function validateTarget(target) {
  assert(object(target) && [target.route, target.state, target.adapter].every(nonempty), 'Target needs route, state and adapter');
  assert(browsers.has(target.browser), 'Browser must be chromium or webkit');
  assert(object(target.viewport) && ['width', 'height'].every(key => Number.isInteger(target.viewport[key]) && target.viewport[key] > 0 && target.viewport[key] <= 10000), 'Invalid viewport');
  assert(Boolean(target.file) !== Boolean(target.url), 'Target needs one file or URL');
  for (const key of ['ready', 'theme_selector', 'theme_attribute', 'expected_theme']) {
    assert(target[key] === undefined || nonempty(target[key]), `Invalid ${key}`);
  }
  assert(object(target.system) || target.system === undefined, 'Invalid system preferences');
  for (const [key, values] of Object.entries({ color_scheme: ['dark', 'light', 'no-preference'], reduced_motion: ['reduce', 'no-preference'], forced_colors: ['none', 'active'] })) {
    assert(target.system?.[key] === undefined || values.includes(target.system[key]), `Invalid ${key}`);
  }
  assert(Array.isArray(target.checks), 'Target checks must be an array');
  assert(target.required_rules === undefined || (Array.isArray(target.required_rules) && target.required_rules.every(nonempty) && new Set(target.required_rules).size === target.required_rules.length), 'Invalid required_rules');
  assert(target.checks.length || target.required_rules?.length, 'Target has no rule declarations');
}

function validateCheck(check) {
  assert(object(check) && [check.id, check.selector, check.region, check.component].every(nonempty), 'Check needs id, selector, region and component');
  assert(rules.has(check.id), `Unknown rule: ${check.id}`);
  assert(check.required === undefined || typeof check.required === 'boolean', 'Invalid required flag');
  assert(check.options === undefined || object(check.options), 'Invalid rule options');
  if (check.allow_na !== undefined) {
    assert(object(check.allow_na) && [check.allow_na.reason, check.allow_na.evidence].every(nonempty), 'N/A acceptance needs reason and evidence');
  }
}

async function launchBrowser(engine, executableOverride) {
  const api = await import('playwright');
  const driverPath = api[engine].executablePath();
  const revision = new RegExp(`(?:^|[/\\\\])${engine}-(\\d+)(?:[/\\\\]|$)`).exec(driverPath)?.[1];
  const playwrightVersion = require('playwright/package.json').version;
  const executablePath = executableOverride ? resolve(executableOverride) : undefined;
  const browser = await api[engine].launch({ headless: true, timeout, executablePath });
  return { browser, playwright_version: playwrightVersion, driver_revision: executablePath ? null : revision ?? null,
    executable_override: executablePath ?? null };
}

export function browserSession() {
  const overrides = { chromium: process.env.TS_CONTENT_CHROMIUM_EXECUTABLE, webkit: process.env.TS_CONTENT_WEBKIT_EXECUTABLE };
  const active = new Map();
  return {
    diagnostic: Object.values(overrides).some(Boolean),
    get(engine) {
      if (!active.has(engine)) active.set(engine, launchBrowser(engine, overrides[engine]));
      return active.get(engine);
    },
    async close() {
      for (const result of await Promise.allSettled(active.values())) {
        if (result.status === 'fulfilled') await result.value.browser.close();
      }
    },
  };
}

async function URLFor(target, directory) {
  if (target.file) {
    const file = await resolveInside(directory, target.file);
    return { url: pathToFileURL(file).href, entry: artifact(await readFile(file)) };
  }
  const url = new URL(target.url);
  assert(['https:', 'http:'].includes(url.protocol), 'URL must use HTTP or HTTPS');
  return { url: url.href, entry: null };
}

async function openView(page, url, target) {
  const errors = [];
  page.on('pageerror', error => errors.push(errorMessage(error)));
  const response = await page.goto(url, { waitUntil: 'load', timeout });
  assert(!response || response.ok(), `Navigation returned HTTP ${response?.status()}`);
  if (target.ready) await page.locator(target.ready).waitFor({ state: 'attached', timeout });
  await page.waitForFunction(() => !document.fonts || document.fonts.status === 'loaded', null, { timeout });
  const view = await page.evaluate(({ selector, attribute }) => {
    const matches = document.querySelectorAll(selector);
    return {
      url: location.href,
      viewport: { width: innerWidth, height: innerHeight, device_pixel_ratio: devicePixelRatio },
      product_theme: {
        selector, attribute, matched: matches.length,
        value: matches.length === 1 ? matches[0].getAttribute(attribute) : null,
        color_scheme: getComputedStyle(document.documentElement).colorScheme,
        foreground: getComputedStyle(document.body).color,
        body_background: getComputedStyle(document.body).backgroundColor,
        root_background: getComputedStyle(document.documentElement).backgroundColor,
      },
      system_preferences: {
        color_scheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
        reduced_motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduce' : 'no-preference',
        forced_colors: matchMedia('(forced-colors: active)').matches ? 'active' : 'none',
      },
      user_agent: navigator.userAgent,
      capabilities: { range_rects: typeof Range.prototype.getClientRects === 'function', computed_style: typeof getComputedStyle === 'function' },
    };
  }, { selector: target.theme_selector ?? 'html', attribute: target.theme_attribute ?? 'data-theme' });
  return { ...view, page_errors: errors };
}

async function runCheck(page, check, directory, capabilities) {
  const rule = rules.get(check.id);
  const options = check.options ?? {};
  if (!capabilities.computed_style || (!capabilities.range_rects && /^CC-(GEO|SEM|REACH)-/.test(check.id))) {
    return [failure('UNSUPPORTED', 'Browser lacks the rule measurement capability', { browser_apis: true }, capabilities), null];
  }
  const input = { id: check.id, selector: check.selector, options };
  if (check.id === 'CC-DATA-01') input.options = { ...options, snapshot: await readSource(options, directory) };
  const { evaluate, sha256, paths } = await executable(rule.module);
  const result = await page.evaluate(evaluate, input);
  const evidence = object(result) && statuses.has(result.status) && nonempty(result.reason) &&
    object(result.expected) && Object.keys(result.expected).length > 0 && object(result.observed) && Object.keys(result.observed).length > 0;
  if (!evidence) return [failure('ERROR', 'Rule returned malformed or incomplete evidence', { structured_measurement: true }, { rule_result: result ?? null }), sha256, paths];
  const { status, reason, expected, observed } = result;
  if (check.id === 'CC-SEM-01' && Array.isArray(observed.measured)) {
    observed.accessibility_snapshot = await page.locator(check.selector).ariaSnapshot({ timeout });
  }
  return [{ status, reason, expected, observed }, sha256, paths];
}

export function planTarget(report, target) {
  const targetIndex = report.gate.targets++;
  const checks = Array.isArray(target?.checks) ? target.checks : [];
  const locked = new Set(Array.isArray(target?.required_rules) ? target.required_rules.filter(nonempty) : []);
  const declaredRequired = new Set(checks.filter(check => check?.required !== false).map(check => check?.id));
  const entry = (check, checkIndex) => {
    const identity = { target_index: targetIndex, check_index: checkIndex, route: declaredText(target?.route),
      state: declaredText(target?.state), adapter: declaredText(target?.adapter), browser: declaredText(target?.browser),
      region: declaredText(check?.region), rule_id: declaredText(check?.id), selector: declaredText(check?.selector) };
    let coverage = null;
    if (check?.required !== false) {
      const origin = checkIndex === null ? 'target_required_rule' : locked.has(check?.id) ? 'explicit_required_rule' :
        check?.required === true ? 'explicit_required_check' : 'default_required_check';
      coverage = { identity, origin, result_index: null };
      report.required_checks.push(coverage);
    }
    return { check, identity, coverage };
  };
  const declared = checks.map(entry);
  const missing = [...locked].filter(id => !declaredRequired.has(id)).map(id => entry({ id }, null));
  return { declared, missing };
}

function recordCheck(report, profile, target, entry, measurement, meta) {
  if (entry.coverage) entry.coverage.result_index = report.results.length;
  append(report, profile, target, entry.check, measurement, { ...meta, check_identity: entry.identity });
}

export async function scanTarget(report, profile, target, directory, session, { selected, plan = planTarget(report, target) } = {}) {
  if (selected || session.diagnostic) report.gate.mode = 'diagnostic';
  try {
    validateTarget(target);
  } catch (error) {
    const invalidTarget = failure('ERROR', errorMessage(error), { valid_target: true }, { declaration: target ?? null });
    if (!plan.declared.length && !plan.missing.length) append(report, profile, target, null, invalidTarget);
    for (const entry of [...plan.declared, ...plan.missing]) recordCheck(report, profile, target, entry, invalidTarget);
    return;
  }
  const runnable = [];
  for (const entry of plan.declared) {
    const { check } = entry;
    try {
      validateCheck(check);
      if (!selected || selected.has(check.id)) {
        runnable.push(entry);
      } else if (entry.coverage) {
        recordCheck(report, profile, target, entry, failure('NOT_TESTED', 'Required check omitted by the diagnostic rule filter',
          { rule: check.id, execution: 'complete' }, { selected: [...selected], disposition: 'filtered' }));
      }
    } catch (error) {
      recordCheck(report, profile, target, entry, failure('ERROR', errorMessage(error),
        { valid_rule_declaration: true }, { declaration: check ?? null }));
    }
  }
  for (const entry of plan.missing) {
    const { id } = entry.check;
    const known = rules.has(id);
    recordCheck(report, profile, target, entry, failure(known ? 'NOT_TESTED' : 'ERROR',
      known ? 'Required rule has no declared required scope in this target' : `Unknown required rule: ${id}`,
      { rule: id, required_scope: true }, { declared: plan.declared.map(({ check }) => check?.id ?? null), disposition: 'missing-declaration' }));
  }
  if (!runnable.length) return;
  let context;
  let meta = {};
  try {
    const { url, entry } = await URLFor(target, directory);
    const { browser, playwright_version, driver_revision, executable_override } = await session.get(target.browser);
    meta = { browser_version: browser.version(), viewport: null };
    context = await browser.newContext({
      viewport: target.viewport,
      colorScheme: target.system?.color_scheme ?? 'light',
      reducedMotion: target.system?.reduced_motion ?? 'no-preference',
      forcedColors: target.system?.forced_colors ?? 'none',
    });
    const page = await context.newPage();
    const view = await openView(page, url, target);
    meta = { ...meta, ...view, view: report.views.length };
    report.views.push({ ...view, browser_engine: target.browser, browser_version: meta.browser_version, playwright: playwright_version,
      driver_revision, executable_override: executable_override ?? null, route: target.route, state: target.state, adapter: target.adapter, entry });
    assert(!view.page_errors.length, `Rendered page threw: ${view.page_errors.join(' | ')}`);
    assert(!target.expected_theme || target.expected_theme === view.product_theme.value, `Product theme differs from ${target.expected_theme}`);
    for (const planEntry of runnable) {
      const { check } = planEntry;
      try {
        const [result, hash, paths] = await runCheck(page, check, directory, view.capabilities);
        if (view.page_errors.length) throw new Error(`Rendered page threw: ${view.page_errors.join(' | ')}`);
        recordCheck(report, profile, target, planEntry, result, { ...meta, rule_sha256: hash, rule_sources: paths });
      } catch (error) {
        recordCheck(report, profile, target, planEntry, failure('ERROR', errorMessage(error),
          { measurable_rule: check.id }, { error: errorMessage(error) }), meta);
      }
    }
  } catch (error) {
    for (const entry of runnable) recordCheck(report, profile, target, entry, failure('ERROR', errorMessage(error),
      { rendered_scope: entry.check.selector }, { error: errorMessage(error) }), meta);
  } finally {
    await context?.close();
  }
}
