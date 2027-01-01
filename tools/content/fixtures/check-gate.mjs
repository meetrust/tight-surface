import { strict as assert } from 'node:assert';
import { spawnSync, execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { registry } from '../runner.mjs';

const { values } = parseArgs({ options: { output: { type: 'string', default: 'tools/out/content-gate' }, case: { type: 'string' } } });
const output = resolve(values.output);
await mkdir(output, { recursive: true });
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const git = revision => execFileSync('git', ['rev-parse', revision], { cwd: repo, encoding: 'utf8' }).trim();
const identity = { schema_version: 1, repository: 'meetrust/tight-surface', commit: git('HEAD'), git_tree: git('HEAD^{tree}'), fixture_version: registry.fixture_version };
const cases = JSON.parse(await readFile(new URL('./data/manifest.json', import.meta.url), 'utf8'))[0];
for (const name of [cases.file, 'courses.json', 'empty.json']) {
  await copyFile(new URL(`./data/${name}`, import.meta.url), join(output, name));
}
await copyFile(new URL('./gate/required-both.html', import.meta.url), join(output, 'required-both.html'));
const select = region => {
  const { status, ...check } = cases.checks.find(entry => entry.region === region);
  return check;
};
const target = { route: '/course-inventory', state: 'declared snapshot', adapter: 'native', browser: 'chromium',
  viewport: { width: 320, height: 844 }, expected_theme: 'day', file: cases.file };
const dataRule = 'CC-DATA-01';
const emptyReference = { id: 'CC-REF-01', selector: '#empty', region: 'course-empty-state', component: 'CourseInventory' };
const reviewedTarget = { file: 'required-both.html', route: '/required-both', state: 'test', adapter: 'native',
  browser: 'chromium', viewport: { width: 320, height: 844 } };
const reviewedGeometry = { id: 'CC-GEO-01', selector: '#ok', region: '#ok', component: 'independent', options: {} };
const reviewedReference = { id: 'CC-REF-01', selector: '#bad', region: '#bad', component: 'independent', options: {} };
const uniqueIds = { id: 'CC-REF-02', selector: 'html', region: 'document-ids', component: 'independent' };
const geometryFilter = ['--rule', 'CC-GEO-01'];
const plans = [
  { id: 'matching', checks: [select('matching')], exit: 0, statuses: ['PASS'] },
  { id: 'required-conflict', checks: [select('drift')], exit: 1, statuses: ['FAIL'] },
  { id: 'missing-required-rule', checks: [], required_rules: [dataRule], exit: 1, statuses: ['NOT_TESTED'] },
  { id: 'filtered-required-rule', checks: [select('matching')], required_rules: [dataRule], args: ['--rule', 'CC-REF-01'], exit: 1, statuses: ['NOT_TESTED'] },
  { id: 'missing-rendered-scope', checks: [{ ...select('matching'), selector: '#missing' }], exit: 1, statuses: ['NOT_TESTED'] },
  { id: 'incomplete-measurement', checks: [select('incomplete')], exit: 1, statuses: ['NOT_TESTED'] },
  { id: 'unapproved-na', checks: [emptyReference], exit: 1, statuses: ['N/A'] },
  { id: 'evidenced-na', checks: [{ ...emptyReference, allow_na: { reason: 'Empty results intentionally have no anchors', evidence: 'compare.html#empty' } }], exit: 0, statuses: ['N/A'], manualReview: 1 },
  { id: 'incomplete-na-declaration', checks: [{ ...emptyReference, allow_na: { reason: 'No anchors' } }], exit: 2, statuses: ['ERROR'] },
  { id: 'unknown-declaration', checks: [{ ...select('matching'), id: 'CC-ABSENT-01' }], exit: 2, statuses: ['ERROR'] },
  { id: 'invalid-selector', checks: [{ ...select('matching'), selector: '[' }], exit: 2, statuses: ['ERROR'] },
  { id: 'invalid-source-hash', checks: [select('invalid-source')], exit: 2, statuses: ['ERROR'] },
  { id: 'optional-failure', checks: [select('matching'), { ...select('drift'), required: false }], exit: 0, statuses: ['PASS', 'FAIL'] },
  { id: 'R05-default-required-filtered', targets: [{ ...reviewedTarget, checks: [reviewedGeometry, reviewedReference] }],
    args: geometryFilter, exit: 1, statuses: ['NOT_TESTED', 'PASS'], required: 2, completed: 1 },
  { id: 'R05-explicit-required-filtered', targets: [{ ...reviewedTarget, checks: [reviewedGeometry, reviewedReference], required_rules: ['CC-REF-01'] }],
    args: geometryFilter, exit: 1, statuses: ['NOT_TESTED', 'PASS'], required: 2, completed: 1 },
  { id: 'R05-partial-target-coverage', targets: [
    { ...reviewedTarget, state: 'geometry-only', checks: [reviewedGeometry] },
    { ...reviewedTarget, state: 'reference-only', checks: [reviewedReference] },
  ], args: geometryFilter, exit: 1, statuses: ['PASS', 'NOT_TESTED'], required: 2, completed: 1,
  scopes: [[0, 'geometry-only', '#ok', 'CC-GEO-01'], [1, 'reference-only', '#bad', 'CC-REF-01']] },
  { id: 'R05-distinct-scopes', targets: [{ ...reviewedTarget, checks: [
    reviewedGeometry, { ...reviewedGeometry, selector: '#absent', region: '#absent' },
  ] }], exit: 1, statuses: ['PASS', 'NOT_TESTED'], required: 2, completed: 1,
  scopes: [[0, 'test', '#ok', 'CC-GEO-01'], [0, 'test', '#absent', 'CC-GEO-01']] },
  { id: 'R05-all-required-filtered', targets: [{ ...reviewedTarget, checks: [reviewedGeometry, reviewedReference] }],
    args: ['--rule', dataRule], exit: 1, statuses: ['NOT_TESTED', 'NOT_TESTED'], required: 2, completed: 0 },
  { id: 'R05-optional-filtered', targets: [{ ...reviewedTarget, checks: [reviewedGeometry, { ...reviewedReference, required: false }] }],
    args: geometryFilter, exit: 1, statuses: ['PASS'], required: 1, completed: 1, coverageComplete: true, blocking: 0 },
  { id: 'R05-unknown-filter', targets: [{ ...reviewedTarget, checks: [reviewedGeometry] }],
    args: ['--rule', 'CC-ABSENT-01'], exit: 2, statuses: ['ERROR', 'NOT_TESTED'], required: 1, completed: 0 },
  { id: 'R05-missing-observation', checks: [select('incomplete')], exit: 1, statuses: ['NOT_TESTED'], required: 1, completed: 0 },
  { id: 'R05-invalid-na-structure', checks: [{ ...emptyReference, allow_na: { reason: 'No anchors', evidence: ' ' } }],
    exit: 2, statuses: ['ERROR'], required: 1, completed: 0 },
  { id: 'R05-formal-complete', targets: [{ ...reviewedTarget, checks: [reviewedGeometry, uniqueIds] }],
    exit: 0, statuses: ['PASS', 'PASS'], required: 2, completed: 2, coverageComplete: true },
  { id: 'R05-execution-error', targets: [{ ...reviewedTarget, file: 'absent.html', checks: [reviewedGeometry, reviewedReference] }],
    exit: 2, statuses: ['ERROR', 'ERROR'], required: 2, completed: 0 },
  { id: 'R05-explicit-required-only-optional-scope', targets: [{ ...reviewedTarget, checks: [reviewedGeometry, { ...uniqueIds, required: false }],
    required_rules: [uniqueIds.id] }], exit: 1, statuses: ['NOT_TESTED', 'PASS', 'PASS'], required: 2, completed: 1 },
];
const selected = values.case === undefined ? plans : plans.filter(plan => plan.id === values.case);
if (!selected.length) throw new Error(`Unknown gate test case: ${values.case}`);
const findings = [];
for (const plan of selected) {
  const profile = { ...identity, targets: plan.targets ?? [{ ...target, checks: plan.checks, required_rules: plan.required_rules }] };
  const profilePath = join(output, `${plan.id}.profile.json`);
  const rawPath = join(output, `${plan.id}.raw.json`);
  await writeFile(profilePath, `${JSON.stringify(profile, null, 2)}\n`);
  const run = spawnSync(process.execPath, [cli, '--profile', profilePath, '--out', rawPath, ...(plan.args ?? [])], { encoding: 'utf8', timeout: 60000 });
  await writeFile(join(output, `${plan.id}.stdout.json`), run.stdout ?? '');
  await writeFile(join(output, `${plan.id}.stderr.log`), run.stderr ?? '');
  const finding = { id: plan.id, observed_exit: run.status, expected_exit: plan.exit, expected_statuses: plan.statuses };
  try {
    assert.ifError(run.error);
    const report = JSON.parse(run.stdout);
    assert.equal(await readFile(rawPath, 'utf8'), run.stdout);
    finding.observed_statuses = report.results.map(row => row.status);
    assert.deepEqual(finding.observed_statuses, plan.statuses);
    assert.equal(run.status, plan.exit);
    assert.equal(report.gate.passed, plan.exit === 0);
    if (plan.required !== undefined) {
      assert.equal(report.gate.mode, plan.args ? 'diagnostic' : 'formal');
      assert.equal(report.gate.required, plan.required);
      assert.equal(report.gate.required_completed, plan.completed);
      assert.equal(report.gate.required_unobserved, plan.required - plan.completed);
      assert.equal(report.gate.coverage_complete, plan.coverageComplete ?? false);
      if (plan.blocking !== undefined) assert.equal(report.gate.blocking, plan.blocking);
      assert.equal(report.required_checks.length, plan.required);
      const unique = new Set(report.required_checks.map(check => JSON.stringify(check.identity)));
      assert.equal(unique.size, plan.required);
      for (const { identity, result_index } of report.required_checks) {
        assert.deepEqual(report.results[result_index].check_identity, identity);
        assert.equal(report.results[result_index].required, true);
      }
      if (plan.scopes) {
        assert.deepEqual(report.required_checks.map(({ identity }) => [identity.target_index, identity.state, identity.region, identity.rule_id]), plan.scopes);
      }
    }
    if (plan.manualReview) {
      assert.equal(report.gate.manual_review_required, plan.manualReview);
      assert.equal(report.results[0].acceptance.evidence_verification, 'manual_review_required');
    }
    for (const [index, row] of report.results.entries()) {
      assert.ok(row.evidence_refs.includes(`#/results/${index}/observed`));
      assert.ok(Object.keys(row.observed).length);
    }
    finding.matches = true;
  } catch (error) {
    finding.matches = false;
    finding.error = error.message;
  }
  findings.push(finding);
}
await writeFile(join(output, 'gate-observations.json'), `${JSON.stringify(findings, null, 2)}\n`);
console.log(JSON.stringify(findings, null, 2));
process.exitCode = findings.some(finding => !finding.matches) ? 1 : 0;
