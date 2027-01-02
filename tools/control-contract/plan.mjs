import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const registryBytes = await readFile(new URL('./rules.json', import.meta.url));
export const registry = JSON.parse(registryBytes);
export const rules = new Map(registry.rules.map(rule => [rule.id, rule]));
export const statuses = ['PASS', 'FAIL', 'N/A', 'UNSUPPORTED', 'NOT_TESTED', 'ERROR'];
export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const registrySha256 = sha256(registryBytes);
export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const ident = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(value);

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function shape(object, fields, label) {
  requireValue(isObject(object), `${label} must be an object`);
  for (const key of Object.keys(object)) requireValue(fields.includes(key), `${label}: unknown field ${key}`);
}

function environmentOf(env) {
  shape(env, ['engine', 'width', 'height', 'theme', 'input', 'forcedColors', 'reducedMotion', 'deviceScaleFactor', 'mobileViewport'], 'Environment');
  requireValue(['chromium', 'webkit', 'firefox'].includes(env.engine), 'Environment engine must be chromium, webkit or firefox');
  for (const item of ['width', 'height']) {
    requireValue(Number.isInteger(env[item]) && env[item] >= 1 && env[item] <= 10000, `Invalid environment ${item}`);
  }
  requireValue(['day', 'night'].includes(env.theme), 'Environment theme must be day or night');
  requireValue(['mouse', 'keyboard', 'touch', 'hybrid'].includes(env.input), 'Invalid environment input');
  requireValue(env.forcedColors === undefined || ['active', 'none'].includes(env.forcedColors), 'Invalid forcedColors');
  requireValue(env.reducedMotion === undefined || ['reduce', 'no-preference'].includes(env.reducedMotion), 'Invalid reducedMotion');
  requireValue(env.deviceScaleFactor === undefined || (Number.isFinite(env.deviceScaleFactor) && env.deviceScaleFactor > 0 && env.deviceScaleFactor <= 8), 'Invalid deviceScaleFactor');
  requireValue(env.mobileViewport === undefined || typeof env.mobileViewport === 'boolean', 'Invalid mobileViewport');
  const { engine, width, height, theme, input, forcedColors = 'none', reducedMotion = 'no-preference', deviceScaleFactor = 1,
    mobileViewport = false } = env;
  return { engine, width, height, theme, input, forcedColors, reducedMotion, deviceScaleFactor, mobileViewport };
}

function targetRoute(route) {
  requireValue(typeof route === 'string' && /^\/(?:fixtures|references)\/[a-zA-Z0-9_/-]+\.html(?:\?[^#]*)?$/.test(route), 'Target route must address a local fixture or built reference');
  const url = new URL(route, 'https://control.test');
  requireValue(!url.searchParams.has('theme'), 'Theme belongs to the environment, not the route');
  url.searchParams.sort();
  return url.pathname + url.search;
}

const checkKey = ({ target, region, control, rule }) => JSON.stringify([target, region, control, rule]);

export function compilePlan(plan) {
  shape(plan, ['schemaVersion', 'fixtureVersion', 'targets'], 'Plan');
  requireValue(plan.schemaVersion === 1 && text(plan.fixtureVersion), 'Plan needs schemaVersion 1 and fixtureVersion');
  requireValue(Array.isArray(plan.targets) && plan.targets.length > 0, 'Plan needs at least one target');
  const entries = [];
  const targetIds = new Set();
  const scopes = new Set();
  const checks = new Set();
  for (const target of plan.targets) {
    shape(target, ['id', 'adapter', 'route', 'state', 'ready', 'environment', 'checks'], 'Target');
    requireValue(ident(target.id) && ident(target.state), 'Target needs an ID and a state');
    requireValue(!targetIds.has(target.id), `Duplicate target ID: ${target.id}`);
    targetIds.add(target.id);
    requireValue(['native', 'kumo', 'base-ui'].includes(target.adapter), `Unknown adapter: ${target.adapter}`);
    requireValue(target.ready === undefined || text(target.ready), 'Target ready must be a CSS selector');
    const environment = environmentOf(target.environment);
    const route = targetRoute(target.route);
    const scope = JSON.stringify([target.adapter, route, target.state, environment]);
    requireValue(!scopes.has(scope), `Duplicate target scope: ${target.id}`);
    scopes.add(scope);
    requireValue(Array.isArray(target.checks) && target.checks.length > 0, `Target ${target.id} needs at least one check`);
    for (const check of target.checks) {
      shape(check, ['region', 'control', 'rule', 'selector', 'options', 'exception'], 'Check');
      requireValue(rules.has(check.rule), `Unknown rule: ${check.rule}`);
      requireValue(ident(check.region) && ident(check.control) && text(check.selector), 'Check needs a region, control and CSS selector');
      requireValue(check.options === undefined || isObject(check.options), 'Check options must be an object');
      if (check.exception !== undefined) {
        shape(check.exception, ['kind', 'reason', 'evidence'], 'Exception');
        requireValue([check.exception.kind, check.exception.reason, check.exception.evidence].every(text), 'Exception needs kind, reason and evidence');
      }
      const identity = { target: target.id, state: target.state, route, adapter: target.adapter, environment,
        region: check.region, control: check.control, rule: check.rule };
      const key = checkKey(identity);
      requireValue(!checks.has(key), `Duplicate required check: ${key}`);
      checks.add(key);
      entries.push({ identity, key, check, target: { ...target, route, environment } });
    }
  }
  return entries;
}

export function compileProfile(profile, entries) {
  if (profile === undefined) return new Set(entries.map(entry => entry.key));
  shape(profile, ['schemaVersion', 'checks'], 'Profile');
  requireValue(profile.schemaVersion === 1 && Array.isArray(profile.checks), 'Profile needs schemaVersion 1 and a checks array');
  const required = new Set(entries.map(entry => entry.key));
  const selected = new Set();
  for (const item of profile.checks) {
    shape(item, ['target', 'region', 'control', 'rule'], 'Profile check');
    requireValue([item.target, item.region, item.control, item.rule].every(ident), 'Profile check needs target, region, control and rule');
    const key = checkKey(item);
    requireValue(required.has(key), `Execution check is outside the required plan: ${key}`);
    requireValue(!selected.has(key), `Duplicate execution check: ${key}`);
    selected.add(key);
  }
  return selected;
}
