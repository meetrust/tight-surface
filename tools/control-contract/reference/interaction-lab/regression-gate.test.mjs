import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkpointPlan, planCases, verifyCases } from './regression-gate.mjs';

test('reject an empty, ambiguous or inapplicable selection before launching', () => {
  const cases = [{ name: 'touch', engine: 'chromium', exclusion: 'requires CDP' }, { name: 'normal' }];
  const select = (filters, scenarios = cases) => planCases(['chromium', 'webkit'], ['native'], scenarios, filters);
  for (const filters of [{ engine: 'webkit', case: 'touch' }, { case: 'none*' }, { engine: 'constructor' }, { adapter: '' }]) {
    assert.ok(select(filters).errors.length);
  }
  assert.ok(select({}, cases.concat(cases)).errors.length);
  assert.ok(select({}, [{ name: 'unjustified', engine: 'chromium' }]).errors.length);
  assert.deepEqual(select({ case: 'to*' }).expected, ['chromium-native-touch']);
  assert.equal(select({ case: '*' }).scope, 'subset');
  assert.equal(select({}).scope, 'full');
  assert.equal(select({}).expected.length, 3);
});

test('match the merged engine results and their raw evidence, including fault injections', async t => {
  const output = await mkdtemp(join(tmpdir(), 'lab-gate-'));
  t.after(() => rm(output, { recursive: true }));
  const rows = ['chromium', 'webkit'].map(engine => ({ engine, name: 'mouse-right', adapter: 'native',
    raw: engine + '-native-mouse-right.json', status: 'PASS', functionalStatus: 'PASS', browserVersion: 'test', axeFindings: [] }));
  const [a, b] = rows;
  const expected = rows.map(row => row.raw.slice(0, -5));
  const plan = checkpointPlan(expected);
  await writeFile(join(output, 'checkpoints.json'), JSON.stringify(plan));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYmL6DwABFgEGUmgvsgAAAABJRU5ErkJggg==', 'base64');
  const audit = { testEngine: { name: 'axe-core', version: '4.14.0' }, testRunner: { name: 'axe' }, url: 'http://localhost/',
    status: 'PASS', timestamp: new Date().toISOString(), events: [], violations: [], inapplicable: [], incomplete: [],
    passes: [{ id: 'button-name', nodes: [{ target: ['button'] }] }] };
  const axChecks = { openMenu: '- menuitem "PDF"', 'open-menu': audit };
  const state = { focus: 'button' };
  const shot = id => id + '-submenu.png';
  for (const id of expected) await writeFile(join(output, shot(id)), png);
  const save = row => {
    const id = row.raw.slice(0, -5);
    return writeFile(join(output, row.raw), JSON.stringify({ axChecks, screenshots: [shot(id)], errors: [],
      screenshotHashes: { [shot(id)]: hash('sha256', png) }, url: audit.url, completion: id,
      final: state, geometry: state, rapidSwitch: state, ...row }));
  };
  const check = async (results, errors = []) => verifyCases(expected, results, errors, output);
  await save(a);
  assert.match((await check(rows)).join(), /ENOENT/);
  await save(b);
  assert.deepEqual(await check([b, a]), []);
  assert.match((await check([])).join(), /Missing/);
  assert.match((await check([a, a])).join(), /Duplicate.*Missing/);
  assert.match((await check([...rows, { ...a, name: 'other' }])).join(), /Unplanned/);
  assert.ok((await check(rows, [{ engine: 'webkit', error: 'crash' }])).length);
  for (const status of ['UNSUPPORTED', 'ERROR', 'FAIL', 'typo', undefined]) {
    const bad = { ...a, status, functionalStatus: status };
    await save(bad);
    assert.ok((await check([bad, b])).length);
  }
  for (const invalid of [undefined, {}, [], { openMenu: '' }, { 'open-menu': '- menu' },
    { ...axChecks, 'open-menu': '- menu' }, { ...axChecks, openMenu: audit }, { ...axChecks, extra: audit },
    { ...axChecks, 'open-menu': { ...audit, violations: [{}] } }, { ...axChecks, 'open-menu': { ...audit, status: 'UNSUPPORTED' } }]) {
    await save({ ...a, axChecks: invalid });
    assert.match((await check(rows)).join(), /Inconsistent/);
  }
  for (const invalid of [{ name: 'wrong' }, { completion: undefined }, { final: {} }, { rapidSwitch: [] },
    { errors: ['injected'] }, { screenshots: undefined }, { screenshots: [] }, { screenshots: [shot(expected[1])] },
    { screenshots: [shot(expected[0]), shot(expected[0])] }, { screenshotHashes: {} }]) {
    await save({ ...a, ...invalid });
    assert.ok((await check(rows)).length);
  }
  await save(a);
  const path = join(output, shot(expected[0]));
  await writeFile(path, 'not a PNG');
  assert.match((await check(rows)).join(), /Invalid screenshot/);
  await rm(path);
  assert.match((await check(rows)).join(), /ENOENT/);
  await writeFile(path, png);
  await writeFile(join(output, 'checkpoints.json'), '{}');
  assert.match((await check(rows)).join(), /checkpoint plan/);
});
