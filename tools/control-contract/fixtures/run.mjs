import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { execute } from '../runner.mjs';
import { adapterDensityTargets, adapterTargets } from './reference-plan.mjs';
import { measurementTargets } from './measurement-cases.mjs';
import { semanticsTargets } from './semantics-cases.mjs';

const options = parseArgs({ options: { output: { type: 'string' }, match: { type: 'string' } } }).values;
const output = options.output ? resolve(options.output) : fileURLToPath(new URL('../../out/control', import.meta.url));
await mkdir(output, { recursive: true });
const groups = [
  ['measurements', measurementTargets], ['semantics', semanticsTargets],
  ['adapters', [...adapterTargets, ...adapterDensityTargets]
    .map(target => ({ ...target, checks: target.checks.map(check => ({ ...check, status: 'PASS' })) }))],
];
let failures = 0;
let cases = 0;
for (const [group, all] of groups) {
  const targets = options.match ? all.filter(target => target.id.includes(options.match)) : all;
  if (!targets.length) continue;
  const expected = new Map();
  const plan = { schemaVersion: 1, fixtureVersion: '1.0.0-rc.1', targets: targets.map(target => ({ ...target,
    checks: target.checks.map(({ status, ...check }) => {
      expected.set(JSON.stringify([target.id, check.region, check.control, check.rule]), status);
      return check;
    }),
  })) };
  const planBytes = Buffer.from(JSON.stringify(plan, null, 2) + '\n');
  const report = await execute({ planBytes, mode: 'diagnostic' });
  const matrix = report.results.map(({ identity, status, reason, browser }) => {
    const { target, region, control, rule } = identity;
    const expectation = expected.get(JSON.stringify([target, region, control, rule]));
    return { ...identity, browser, expected: expectation, actual: status, reason, matches: status === expectation };
  });
  const unexpected = matrix.filter(row => !row.matches);
  const omissions = expected.size - matrix.length;
  failures += unexpected.length + Math.abs(omissions) + Number(Boolean(report.error));
  cases += matrix.length;
  const emit = (file, value) => writeFile(resolve(output, `${group}.${file}.json`), JSON.stringify(value, null, 2) + '\n');
  await Promise.all([emit('plan', plan), emit('raw', report), emit('coverage', { group, cases: matrix.length, omissions, unexpected, matrix })]);
  console.log(JSON.stringify({ group, cases: matrix.length, unexpected: unexpected.length, omissions, error: report.error ?? null }));
  for (const row of unexpected) console.error(`${row.target} ${row.control} ${row.rule}: expected ${row.expected}, observed ${row.actual}. ${row.reason}`);
}
if (!cases) console.error('No fixture cases executed');
process.exitCode = !cases || failures ? 1 : 0;
