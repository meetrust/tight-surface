#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { execute, invalidReport } from './runner.mjs';
import { referencePlanBytes } from './fixtures/reference-plan.mjs';

const args = process.argv.slice(2);
const options = { mode: 'formal' };
const outputAt = args.indexOf('--output');
const output = outputAt >= 0 && !args[outputAt + 1]?.startsWith('--') ? args[outputAt + 1] : undefined;
let report;

try {
  const seen = new Set();
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (seen.has(flag)) throw new Error(`Duplicate option ${flag}`);
    seen.add(flag);
    if (flag === '--diagnostic') options.mode = 'diagnostic';
    else if (['--plan', '--profile', '--output', '--only'].includes(flag)) {
      const value = args[++index];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${flag}`);
      options[flag.slice(2)] = value;
    } else throw new Error(`Unknown option ${flag}`);
  }
  if (options.only && options.mode !== 'diagnostic') throw new Error('The --only option requires diagnostic mode');
  const planBytes = options.plan ? await readFile(options.plan) : referencePlanBytes();
  const profileBytes = options.profile ? await readFile(options.profile) : undefined;
  report = await execute({ planBytes, profileBytes, mode: options.mode, only: options.only });
} catch (error) {
  report = invalidReport(options.mode, error);
}

const json = JSON.stringify(report, null, 2) + '\n';
try {
  if (output) {
    await writeFile(output, json);
    console.log(JSON.stringify({ output, gate: report.gate, error: report.error ?? null }, null, 2));
  } else process.stdout.write(json);
  if (report.error) console.error(report.error);
  process.exitCode = report.error ? 2 : report.gate.mode === 'diagnostic' ? 3 : report.gate.passed ? 0 : 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
