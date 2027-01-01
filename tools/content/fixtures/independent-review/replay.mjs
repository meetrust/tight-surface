import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { arch, platform, release, version } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({ options: {
  case: { type: 'string', multiple: true },
  engine: { type: 'string', multiple: true },
  expect: { type: 'string', default: 'green' },
  repository: { type: 'string', default: resolve(here, '../../../..') },
  original: { type: 'string' },
  output: { type: 'string', default: 'tools/out/content/original-replay' },
  'browser-executable': { type: 'string' },
} });
const repository = resolve(values.repository);
const output = resolve(values.output);
const engines = [...new Set(values.engine ?? ['chromium', 'webkit'])];
const executablePath = values['browser-executable'];
const expectation = values.expect;
if (!['green', 'reviewed'].includes(expectation)) throw new Error('--expect must be green or reviewed');
if (engines.some(engine => !['chromium', 'webkit'].includes(engine))) throw new Error('Unsupported browser engine');
if (executablePath && (engines.length !== 1 || !isAbsolute(executablePath))) {
  throw new Error('--browser-executable requires one --engine and an absolute executable path');
}
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const manifestBytes = await readFile(new URL('./core.json', import.meta.url));
const { source, fixtures } = JSON.parse(manifestBytes);
const cases = new Set(values.case);
for (const name of cases) {
  if (!fixtures.some(entry => [entry.issue, entry.fixture].includes(name))) {
    throw new Error(`Unknown fixture or issue: ${name}`);
  }
}
const selected = cases.size ? fixtures.filter(entry => cases.has(entry.issue) || cases.has(entry.fixture)) : fixtures;

const reviewed = new Map();
if (values.original) {
  const bytes = await readFile(values.original);
  if (bytes.length !== source.bytes || sha256(bytes) !== source.sha256) {
    throw new Error('Independent review original bytes or SHA-256 mismatch');
  }
  const original = JSON.parse(bytes);
  for (const fixture of fixtures) {
    const item = original.core_measurements.find(entry => entry.name === fixture.name);
    const keys = ['name', 'module', 'module_sha256', 'rule', 'html', 'root', 'options', 'expected_review_disposition'];
    const consistent = item && item.issue === fixture.reviewedIssue && item.actual.status === fixture.reviewed &&
      keys.every(key => isDeepStrictEqual(item[key], fixture[key]));
    if (!consistent) throw new Error(`Case differs from the original: ${fixture.fixture}`);
    reviewed.set(fixture.fixture, item.actual);
  }
  if (reviewed.size !== original.core_measurements.length) throw new Error('Original case count mismatch');
}

function identityFromGit() {
  const git = (...args) => execFileSync('git', args, {
    cwd: repository, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
  try {
    if (git('rev-parse', '--show-prefix')) return null;
    return {
      commit: git('rev-parse', 'HEAD'),
      tree: git('rev-parse', 'HEAD^{tree}'),
      status: git('status', '--porcelain=v1'),
    };
  } catch {
    return null;
  }
}
const identity = identityFromGit();
const contract = JSON.parse(await readFile(resolve(repository, 'tools/content/package.json')));
const reviewedCandidate = contract.version === '1.0.0-rc.1';
if (expectation === 'reviewed' && (!reviewedCandidate || (identity &&
    (identity.commit !== source.candidate.commit || identity.tree !== source.candidate.tree || identity.status)))) {
  throw new Error('--expect reviewed requires the original RC1 candidate');
}
const modules = new Map();
for (const item of selected) {
  if (modules.has(item.module)) continue;
  const bytes = await readFile(resolve(repository, item.module));
  if (reviewedCandidate && sha256(bytes) !== item.module_sha256) {
    throw new Error(`Reviewed module SHA-256 mismatch: ${item.module}`);
  }
  const sharedPath = 'tools/content/browser/visibility.js';
  const shared = reviewedCandidate ? [] : [[sharedPath, await readFile(resolve(repository, sharedPath))]];
  const files = [...shared, [item.module, bytes]];
  const sourceCode = files.map(([, contents]) => contents.toString('utf8')).join('\n');
  const evaluate = new Function('input', `${sourceCode}
    return measure(input.rule, document.querySelector(input.root), input.options);
  `);
  modules.set(item.module, {
    evaluate,
    sources: files.map(([path, contents]) => ({ path, bytes: contents.length, sha256: sha256(contents) })),
    combinedSha256: sha256(sourceCode),
  });
}

const require = createRequire(import.meta.url);
const api = require('playwright');
const playwright = require('playwright/package.json').version;
const coreDirectory = dirname(require.resolve('playwright-core/package.json'));
const { browsers } = JSON.parse(await readFile(resolve(coreDirectory, 'browsers.json')));
await mkdir(output, { recursive: true });

let unexpected = 0;
for (const engine of engines) {
  const driver = browsers.find(entry => entry.name === (engine === 'chromium' ? 'chromium-headless-shell' : engine));
  const evidence = {
    identity,
    contract: contract.version,
    manifestSha256: sha256(manifestBytes),
    original: { ...source, bytesVerified: Boolean(values.original) },
    expectation,
    environment: {
      node: process.version, playwright, platform: platform(), architecture: arch(), systemRelease: release(),
      osVersion: version(), engine, configuredDriver: executablePath ? null : driver,
      diagnosticExecutable: executablePath ?? null, browsersPath: process.env.PLAYWRIGHT_BROWSERS_PATH ?? null,
      viewport: source.environment.viewport,
      method: 'Fresh page per exact archived HTML/options at original viewport; direct rule evaluation through measure. Programmatic geometry only.',
    },
    results: [],
  };
  let browser;
  try {
    browser = await api[engine].launch({ headless: true, executablePath });
    evidence.environment.browserVersion = browser.version();
    for (const item of selected) {
      const expected = expectation === 'reviewed' ? [item.reviewed] : item.green;
      const module = modules.get(item.module);
      const page = await browser.newPage({ viewport: source.environment.viewport });
      try {
        await page.setContent(item.html);
        const actual = await page.evaluate(module.evaluate, {
          rule: item.rule, root: item.root, options: item.options,
        });
        const original = reviewed.get(item.fixture) ?? null;
        const observedEvidence = (expectation === 'green' ? item.greenEvidence ?? [] : []).map(assertion => {
          const value = assertion.path.reduce((current, key) => current?.[key], actual);
          return { ...assertion, value, matches: isDeepStrictEqual(value, assertion.equals) };
        });
        const matches = expected.includes(actual?.status) && observedEvidence.every(assertion => assertion.matches);
        evidence.results.push({
          ...item,
          sources: module.sources,
          combinedSha256: module.combinedSha256,
          expected,
          actual,
          observedEvidence,
          original,
          originalStatus: item.reviewed,
          changedOriginalFields: original ? Object.keys(original).filter(key => !isDeepStrictEqual(original[key], actual?.[key])) : null,
          matches,
        });
        if (!matches) unexpected++;
      } finally {
        await page.close();
      }
    }
  } catch (error) {
    unexpected++;
    evidence.error = String(error);
    console.error(`${engine}: ${error}`);
  } finally {
    await browser?.close();
    await writeFile(resolve(output, `${engine}.json`), JSON.stringify(evidence, null, 2) + '\n');
  }
  for (const row of evidence.results) {
    console.log(`${engine}\t${row.fixture}\t${row.expected.join('/')}\t${row.actual?.status ?? 'missing'}\t${row.matches ? 'matched' : 'mismatch'}`);
  }
}
process.exitCode = unexpected ? 1 : 0;
