import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { referencePlanBytes } from './reference-plan.mjs';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const out = process.argv[2] ?? await mkdtemp(join(tmpdir(), 'tight-control-gate-'));
await mkdir(out, { recursive: true });

const basic = { control: 'first', selector: '#first', region: 'control', rule: 'CTL-SEM-01', options: { role: 'button' } };
const target = { id: 'control', adapter: 'native', route: '/fixtures/gate.html', state: 'default',
  environment: { engine: 'chromium', width: 390, height: 640, theme: 'day', input: 'mouse' }, checks: [basic] };
const plan = { schemaVersion: 1, fixtureVersion: '1.0.0-rc.1', targets: [target] };
const pick = (control = 'first') => ({ target: 'control', control, region: 'control', rule: 'CTL-SEM-01' });

async function run(id, { declaration = plan, profile, formal = false, args = [], exit, expect }) {
  const path = join(out, `${id}.plan.json`);
  const reportPath = join(out, `${id}.report.json`);
  const flags = formal ? [] : ['--diagnostic'];
  if (declaration !== null) {
    await writeFile(path, Buffer.isBuffer(declaration) ? declaration : JSON.stringify(declaration, null, 2));
    flags.push('--plan', path);
  }
  if (profile !== undefined) {
    const executionPath = join(out, `${id}.profile.json`);
    await writeFile(executionPath, JSON.stringify({ schemaVersion: 1, checks: profile }, null, 2));
    flags.push('--profile', executionPath);
  }
  const command = [cli, '--output', reportPath, ...flags, ...args];
  const child = spawnSync(process.execPath, command, { encoding: 'utf8' });
  const evidence = { id, command: [process.execPath, ...command], stdout: child.stdout, stderr: child.stderr, exit: child.status,
    signal: child.signal, error: child.error?.message ?? null };
  await writeFile(join(out, `${id}.process.json`), JSON.stringify(evidence, null, 2));
  assert.equal(child.status, exit, `${id}: ${child.stderr}`);
  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  assert.equal(report.gate.passed, exit === 0, id);
  expect(report);
  return evidence;
}

const checks = value => ({ ...plan, targets: [{ ...target, checks: value }] });
const second = { ...basic, control: 'second', selector: '#second' };
const approved = referencePlanBytes();
const reference = JSON.parse(approved);
const firstTarget = reference.targets[0];
const firstCheck = firstTarget.checks[0];
const firstRequired = { target: firstTarget.id, control: firstCheck.control, region: firstCheck.region, rule: firstCheck.rule };
const subset = { ...reference, targets: [{ ...firstTarget, checks: [firstCheck] }] };
const results = [];
results.push(await run('complete', { exit: 3, expect: r => assert.equal(r.gate.requiredCompleted, 1) }));
results.push(await run('required-fail', { declaration: checks([{ ...basic, selector: '#missing-name' }]), exit: 3,
  expect: r => assert.equal(r.results[0].status, 'FAIL') }));
results.push(await run('missing-selector', { declaration: checks([{ ...basic, selector: '#absent' }]), exit: 3,
  expect: r => assert.equal(r.results[0].status, 'NOT_TESTED') }));
results.push(await run('missing-required-control', { declaration: checks([basic, second]), profile: [pick()], exit: 3,
  expect: r => assert.deepEqual(r.results.map(item => item.status), ['PASS', 'NOT_TESTED']) }));
results.push(await run('missing-entire-target', { declaration: { ...plan, targets: [target,
  { ...target, id: 'other-state', state: 'alternate' }] }, profile: [pick()], exit: 3,
  expect: r => assert.deepEqual(r.results.map(item => item.status), ['PASS', 'NOT_TESTED']) }));
results.push(await run('duplicate-selection', { profile: [pick(), pick()], exit: 2,
  expect: r => assert.match(r.error, /duplicate/i) }));
results.push(await run('duplicate-declaration', { declaration: checks([basic, basic]), exit: 2,
  expect: r => assert.match(r.error, /duplicate/i) }));
results.push(await run('unknown-rule', { declaration: checks([{ ...basic, rule: 'CTL-MISSING-01' }]), exit: 2,
  expect: r => assert.match(r.error, /unknown rule/i) }));
results.push(await run('invalid-configuration', { declaration: { ...plan, targets: [] }, exit: 2,
  expect: r => assert.match(r.error, /target/i) }));
results.push(await run('formal-filter-rejected', { formal: true, args: ['--only', 'control'], exit: 2,
  expect: r => assert.match(r.error, /option/i) }));
results.push(await run('diagnostic-with-valid-observation', { args: ['--only', 'control'], exit: 3,
  expect: r => { assert.equal(r.gate.mode, 'diagnostic'); assert.equal(r.results[0].status, 'PASS'); } }));
results.push(await run('required-unsupported', { declaration: checks([{ ...basic, control: 'rotated', selector: '#rotated',
  rule: 'CTL-HIT-02', options: {} }]), exit: 3, expect: r => assert.equal(r.results[0].status, 'UNSUPPORTED') }));
results.push(await run('complete-exception-still-needs-review', { declaration: checks([{ ...basic,
  exception: { kind: 'manual', reason: 'Declared only', evidence: 'fixture/gate.html#first' } }]), exit: 3,
  expect: r => { assert.equal(r.results[0].status, 'PASS'); assert.equal(r.gate.pendingManualReview, 1); } }));
results.push(await run('incomplete-exception', { declaration: checks([{ ...basic,
  exception: { kind: 'manual', reason: 'Declared only' } }]), exit: 2, expect: r => assert.match(r.error, /exception/i) }));
results.push(await run('empty-execution-profile', { declaration: null, formal: true, profile: [], exit: 1,
  expect: r => assert.deepEqual(r.results.map(item => item.status), Array(234).fill('NOT_TESTED')) }));
results.push(await run('unknown-execution-scope', { profile: [pick('unknown')], exit: 2,
  expect: r => assert.match(r.error, /outside the required plan/i) }));
results.push(await run('invalid-rule-options', { declaration: checks([{ ...basic, options: { role: 'button', typo: true } }]),
  exit: 2, expect: r => assert.match(r.error, /options/i) }));
results.push(await run('formal-subset-rejected', { declaration: subset, formal: true, exit: 2,
  expect: r => { assert.match(r.error, /approved reference plan/i); assert.equal(r.results.length, 0); } }));
results.push(await run('diagnostic-subset', { declaration: subset, exit: 3,
  expect: r => assert.deepEqual(r.results.map(item => item.status), ['PASS']) }));
results.push(await run('approved-explicit-plan', { declaration: approved, formal: true, profile: [firstRequired], exit: 1,
  expect: r => assert.deepEqual(r.results.map(item => item.status), ['PASS', ...Array(233).fill('NOT_TESTED')]) }));
results.push(await run('approved-complete-plan', { declaration: approved, formal: true, exit: 0,
  expect: r => assert.equal(r.gate.requiredCompleted, 234) }));
for (const result of results) console.log(`${result.id}: exit ${result.exit}`);
console.log(`${results.length} CLI observations in ${out}`);
