#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { append, browserSession, finish, newReport, planTarget, registry, scanTarget, validateProfile } from './runner.mjs';

let profile;
let report = newReport();
let output;
const session = browserSession();
try {
  const { values } = parseArgs({ options: {
    profile: { type: 'string' }, out: { type: 'string' }, rule: { type: 'string', multiple: true },
    help: { type: 'boolean' }, 'list-rules': { type: 'boolean' },
  } });
  if (values.help) {
    console.log('Usage: node tools/content/cli.mjs --profile profile.json [--rule CC-GEO-01] [--out raw.json]\n       node tools/content/cli.mjs --list-rules\n--rule runs diagnostics. Set TS_CONTENT_CHROMIUM_EXECUTABLE or TS_CONTENT_WEBKIT_EXECUTABLE to diagnose with an alternate browser binary.');
    process.exit(0);
  }
  if (values['list-rules']) {
    console.log(JSON.stringify(registry, null, 2));
    process.exit(0);
  }
  output = values.out;
  if (!values.profile) throw new Error('--profile is required');
  const declarationPath = resolve(values.profile);
  const bytes = await readFile(declarationPath);
  report = newReport(null, bytes);
  profile = JSON.parse(bytes.toString('utf8'));
  validateProfile(profile);
  report.fixture_version = profile.fixture_version ?? null;
  const selected = values.rule ? new Set(values.rule) : undefined;
  if (selected || session.diagnostic) report.gate.mode = 'diagnostic';
  const plans = profile.targets.map(target => planTarget(report, target));
  for (const id of selected ?? []) {
    if (!registry.rules.some(rule => rule.id === id)) throw new Error(`Unknown rule: ${id}`);
  }
  for (const [index, target] of profile.targets.entries()) {
    await scanTarget(report, profile, target, dirname(declarationPath), session, { selected, plan: plans[index] });
  }
  if (!report.results.length) throw new Error('No rule executions match the requested scope');
} catch (error) {
  append(report, profile, null, null, { status: 'ERROR', reason: error.message,
    expected: { valid_execution: true }, observed: { error: error.message } });
} finally {
  await session.close();
}
finish(report, profile);
let payload = `${JSON.stringify(report, null, 2)}\n`;
if (output) {
  try {
    await writeFile(output, payload);
  } catch (error) {
    append(report, profile, null, null, { status: 'ERROR', reason: 'Failed to write raw evidence',
      expected: { output }, observed: { error: error.message } });
    payload = `${JSON.stringify(finish(report, profile), null, 2)}\n`;
  }
}
process.stdout.write(payload);
process.exitCode = report.gate.passed ? 0 : (report.gate.counts.ERROR ? 2 : 1);
