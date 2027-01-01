import { hash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import { crc32, inflateSync } from 'node:zlib';
import { checkpointPlan } from './regression-checkpoints.mjs';

export { checkpointPlan };

const key = ({ engine, adapter, name }) => `${engine}-${adapter}-${name}`;

export function planCases(engines, adapters, scenarios, filters) {
  const { engine, adapter, case: pattern } = filters;
  const scope = [engine, adapter, pattern].every(value => value === undefined) ? 'full' : 'subset';
  const errors = [];
  if (engine !== undefined && !engines.includes(engine)) errors.push(`Unknown engine: ${engine}`);
  if (adapter !== undefined && !adapters.includes(adapter)) errors.push(`Unknown adapter: ${adapter}`);
  const selected = scenarios.filter(({ name }) => pattern === undefined || name === pattern ||
    (pattern.endsWith('*') && name.startsWith(pattern.slice(0, -1))));
  if (!selected.length) errors.push(`No matching case: ${pattern}`);
  const jobs = [];
  const excluded = [];
  for (const browser of engines) {
    if (engine !== undefined && engine !== browser) continue;
    for (const entry of adapters) {
      if (adapter !== undefined && adapter !== entry) continue;
      for (const scenario of selected) {
        const job = { engine: browser, adapter: entry, name: scenario.name, scenario };
        if (scenario.engine === undefined || scenario.engine === browser) jobs.push(job);
        else if (scenario.exclusion && engines.includes(scenario.engine)) excluded.push({ key: key(job), reason: scenario.exclusion });
        else errors.push(`Undeclared exclusion: ${key(job)}`);
      }
    }
  }
  const expected = jobs.map(key);
  if (!expected.length) errors.push('No applicable cases');
  if (new Set(expected).size !== expected.length) errors.push('Duplicate planned key');
  return { jobs, scope, expected, excluded, errors };
}

const ariaText = {
  openMenu: 'menuitem "PDF"', afterSwitch: 'menuitem "Review link"',
  visibleActions: 'button "Pin notes"', panel: 'dialog "Contents"',
};

function validAxe(check, url) {
  return check?.testEngine?.name === 'axe-core' && check.testEngine.version && check.testRunner?.name === 'axe' &&
    check.status === 'PASS' && !check.error && url && check.url === url && Number.isFinite(Date.parse(check.timestamp)) &&
    same(check.violations, []) && Array.isArray(check.events) && Array.isArray(check.inapplicable) &&
    Array.isArray(check.passes) && check.passes.length && Array.isArray(check.incomplete) &&
    [...check.passes, ...check.incomplete].every(rule => rule.id && Array.isArray(rule.nodes) && rule.nodes.length);
}

const snapshot = value => typeof value === 'string' && /^- [a-z]/.test(value);
const populated = value => value && typeof value === 'object' && Object.keys(value).length > 0;
const field = (raw, path) => path.split('.').reduce((value, part) => value?.[part], raw);

// Replay sampleReading from the first frame. A clean tail can conceal an earlier regression.
function stableSources(frames, step, height) {
  if (!Array.isArray(frames) || !step || frames.length < 12) return false;
  let previous;
  for (const frame of frames) {
    if (!Number.isFinite(frame.time) || frame.time < previous?.time) return false;
    const reached = frame.hash === '#sources' && same(frame.current, ['#sources']) &&
      frame.hit && frame.top >= frame.bar + 5 && frame.bottom <= height && Math.abs(frame.max - frame.y) <= 1;
    const count = reached ? (previous?.y === frame.y && previous.max === frame.max ? previous.stable + 1 : 1) : 0;
    if (frame.stable !== count || (previous?.stable >= 6 && count <= 1)) return false;
    previous = frame;
  }
  return previous.stable === 12 && previous.y === step.y && previous.max === step.max &&
    previous.hash === step.hash && same(previous.current, step.current);
}

function checkpointErrors(raw, plan) {
  const issues = [];
  if (raw.completion !== plan.completion) issues.push('completion');
  for (const path of plan.required) {
    const value = field(raw, path);
    if (!populated(value)) issues.push(path);
    else if (path === 'gestures') {
      if (!Array.isArray(value) || value.length !== 2 || !value.every(g =>
        g.after.y > g.before.y + 100 && g.events.some(e => e.trusted && e.type === 'pointercancel' && e.pointer === 'touch') &&
        !g.events.some(e => e.type === 'click'))) issues.push('touch cancellation');
    } else if (path === 'returns') {
      const wheels = raw.events.filter(e => e.type === 'wheel' && e.trusted && e.deltaY === -600);
      if (!Array.isArray(value) || value.length !== 3 || wheels.length !== 3 ||
          !value.every((step, i) => step.y === 0 && step.time >= wheels[i].time &&
            (!wheels[i + 1] || step.time < wheels[i + 1].time))) issues.push('wheel return');
    } else if (path === 'beforeReloadEvents') {
      const traversal = value.filter(e => e.trusted && e.type === 'popstate').map(e => e.hash);
      if (!same(traversal.slice(-2), ['', '#sources'])) issues.push('Back/Forward');
    } else if (path.startsWith('sectionSamples.')) {
      const step = raw.steps?.[path.split('.')[1]];
      if (!stableSources(value, step, raw.viewport.height)) issues.push('unstable ' + path);
    }
  }
  const ax = raw.axChecks;
  if (!ax || Array.isArray(ax) || typeof ax !== 'object' || !same(Object.keys(ax).sort(), [...plan.aria, ...plan.axe].sort())) {
    issues.push('AX labels');
  }
  for (const label of plan.axe) if (!validAxe(ax?.[label], raw.url)) issues.push('axe ' + label);
  for (const label of plan.aria) {
    if (!snapshot(ax?.[label]) || !ax[label].includes(ariaText[label])) issues.push('ARIA ' + label);
  }
  for (const path of plan.snapshots) if (!snapshot(field(raw, path))) issues.push('ARIA ' + path);
  for (const path of plan.engineAX) {
    const nodes = field(raw, path);
    if (!Array.isArray(nodes) || !nodes.some(node => node.role?.value === 'RootWebArea')) issues.push('CDP ' + path);
  }
  if (!same(plan.errors, raw.errors) || raw.error || raw.status === 'PASS' && raw.failure) issues.push('unexpected error');
  return issues;
}

// Playwright screenshots are non-interlaced, 8-bit RGB or RGBA.
function validPNG(bytes) {
  if (bytes.subarray(0, 16).toString('hex') !== '89504e470d0a1a0a0000000d49484452' ||
      bytes[24] !== 8 || ![2, 6].includes(bytes[25]) || bytes.readUIntBE(26, 3) !== 0) return false;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const chunks = [];
  for (let i = 8; i < bytes.length;) {
    const size = bytes.readUInt32BE(i);
    const end = i + size + 8;
    const type = bytes.toString('ascii', i + 4, i + 8);
    if (end + 4 > bytes.length || crc32(bytes.subarray(i + 4, end)) !== bytes.readUInt32BE(end)) return false;
    if (type === 'IDAT') chunks.push(bytes.subarray(i + 8, end));
    if (type === 'IEND') {
      return !size && end + 4 === bytes.length && width && height &&
        inflateSync(Buffer.concat(chunks), { maxOutputLength: 128 << 20 }).length === height * (1 + width * (bytes[25] === 6 ? 4 : 3));
    }
    i = end + 4;
  }
  return false;
}

export async function verifyCases(expected, results, engineErrors, output) {
  const errors = engineErrors.map(({ engine, error }) => `${engine}: ${error}`);
  const missing = new Set(expected);
  if (!missing.size || missing.size !== expected.length) errors.push('Empty or duplicate plan');
  const files = new Set(['checkpoints.json', ...expected.map(id => id + '.json')]);
  const plan = checkpointPlan(expected);
  try {
    const path = join(output, 'checkpoints.json');
    if (!(await lstat(path)).isFile()) throw new Error('Invalid plan path');
    const frozen = JSON.parse(await readFile(path, 'utf8'));
    if (!same(frozen, plan)) errors.push('Inconsistent checkpoint plan');
  } catch (error) {
    errors.push(error.message);
  }
  for (const row of results) {
    const id = key(row);
    if (!missing.delete(id)) {
      errors.push(`${expected.includes(id) ? 'Duplicate' : 'Unplanned'}: ${id}`);
      continue;
    }
    if (row.status !== 'PASS' || row.functionalStatus !== 'PASS') errors.push(`${id}: ${row.status}/${row.functionalStatus}`);
    try {
      if (row.raw !== id + '.json' || !(await lstat(join(output, row.raw))).isFile()) throw new Error('Invalid raw path');
      const raw = JSON.parse(await readFile(join(output, row.raw), 'utf8'));
      if (key(raw) !== id || raw.status !== row.status || raw.functionalStatus !== row.functionalStatus ||
          !raw.browserVersion || raw.browserVersion !== row.browserVersion || row.error || row.failure ||
          (row.status === 'PASS' && !same(row.axeFindings, []))) throw new Error('Inconsistent raw result');
      const contract = plan[id];
      const issues = checkpointErrors(raw, contract);
      const required = contract.screenshots.map(label => id + '-' + label + '.png');
      const failure = contract.onFailure.map(label => id + '-' + label + '.png');
      const shots = row.status === 'PASS' ? raw.screenshots : raw.screenshots.filter(file => !failure.includes(file));
      if (!same(shots, required)) issues.push('screenshots expected ' + JSON.stringify(required));
      if (!same(Object.keys(raw.screenshotHashes ?? {}).sort(), raw.screenshots?.toSorted())) issues.push('screenshot hashes');
      if (issues.length) errors.push(`${id}: Inconsistent or incomplete: ${issues.join(', ')}`);
      if (row.status !== 'PASS') required.push(...failure);
      for (const file of raw.screenshots) {
        if (!required.includes(file)) throw new Error('Unplanned screenshot: ' + file);
        files.add(file);
        const path = join(output, file);
        if (!(await lstat(path)).isFile()) throw new Error('Invalid screenshot path: ' + file);
        const bytes = await readFile(path);
        if (!validPNG(bytes) || hash('sha256', bytes) !== raw.screenshotHashes?.[file]) throw new Error('Invalid screenshot: ' + file);
      }
    } catch (error) {
      errors.push(`${id}: ${error.message}`);
    }
  }
  for (const id of missing) errors.push('Missing: ' + id);
  for (const file of await readdir(output)) {
    if (!files.has(file)) errors.push('Unplanned evidence: ' + file);
  }
  return errors;
}
