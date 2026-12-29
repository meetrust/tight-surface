import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { digest } from '../data-source.mjs';
import { browserSession, finish, newReport, registry, scanTarget } from '../runner.mjs';
import { serveFixtures } from './server.mjs';

const { values } = parseArgs({ options: {
  output: { type: 'string', default: 'tools/out/content' },
  engine: { type: 'string', multiple: true },
  group: { type: 'string', multiple: true },
} });
const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..', '..', '..');
const output = resolve(values.output);
const groups = values.group ?? [
  'layout', 'semantics', 'references', 'data', 'adapters',
  'remediation-layout', 'remediation-semantics', 'remediation-data',
];
const engines = values.engine ?? ['chromium', 'webkit'];
const themes = ['day', 'night'];
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
const profile = { repository: 'meetrust/tight-surface', commit: git('rev-parse', 'HEAD'), git_tree: git('rev-parse', 'HEAD^{tree}'), fixture_version: registry.fixture_version };
const report = newReport(profile);
report.identity_binding = 'fixture checkout; tracked tree and dirty state recorded';
report.fixture_manifests = [];
report.fixture_git_state = git('status', '--porcelain=v1');
const matrix = [];
const themeViews = new Map();
const session = browserSession();
const server = await serveFixtures(here);
try {
  for (const group of groups) {
    if (!/^[a-z-]+$/.test(group)) throw new Error(`Invalid fixture group ${group}`);
    const directory = join(here, group);
    const bytes = await readFile(join(directory, 'manifest.json'));
    report.fixture_manifests.push({ path: `${group}/manifest.json`, sha256: digest(bytes), bytes: bytes.length });
    for (const fixture of JSON.parse(bytes.toString('utf8'))) {
      const entry = await readFile(join(directory, fixture.file));
      const route = `/${relative(here, join(directory, fixture.file)).split('/').map(encodeURIComponent).join('/')}`;
      for (const browser of engines) for (const width of fixture.widths ?? [320, 1440]) for (const theme of fixture.themes ?? themes) {
        const checks = fixture.checks.filter(check => (!check.widths || check.widths.includes(width)) && (!check.themes || check.themes.includes(theme)));
        if (!checks.length) continue;
        const url = new URL(route, server.origin);
        for (const [key, value] of Object.entries(fixture.params ?? {})) url.searchParams.set(key, value);
        url.searchParams.set('theme', theme);
        const target = {
          url: url.href, route, state: fixture.state ?? fixture.id, adapter: fixture.adapter ?? 'native', browser,
          viewport: { width, height: width <= 760 ? 844 : 900 }, ready: fixture.ready,
          expected_theme: theme, theme_selector: fixture.theme_selector, theme_attribute: fixture.theme_attribute,
          system: { color_scheme: theme === 'day' ? 'dark' : 'light' },
          checks: checks.map(({ status, widths, themes, ...check }) => check),
        };
        const index = report.results.length;
        const viewIndex = report.views.length;
        await scanTarget(report, profile, target, directory, session);
        if (report.views.length > viewIndex) {
          const view = report.views[viewIndex];
          view.entry = { sha256: digest(entry), bytes: entry.length };
          const key = `${group}/${fixture.id}/${browser}/${width}`;
          const pair = themeViews.get(key) ?? {};
          pair[theme] = view.product_theme;
          themeViews.set(key, pair);
        }
        const rows = report.results.slice(index);
        for (const [offset, check] of checks.entries()) {
          const result = rows[offset];
          matrix.push({
            fixture: fixture.id, group, route, adapter: target.adapter, browser, width, theme,
            rule: check.id, region: check.region, scope: check.selector, expected: check.status, actual: result?.status ?? null,
            reason: result?.reason ?? null, evidence_ref: result ? `#/results/${index + offset}` : null,
            matches: rows.length === checks.length && result?.status === check.status && result?.rule_id === check.id && result?.selector === check.selector,
          });
        }
      }
    }
  }
} finally {
  await session.close();
  await server.close();
}
finish(report);
const unexpected = matrix.filter(row => !row.matches);
const visualThemePairs = [...themeViews].filter(([, pair]) => pair.day && pair.night).map(([scope, pair]) => ({
  scope, ...pair,
  distinct_palette: ['foreground', 'body_background', 'root_background'].some(key => pair.day[key] !== pair.night[key]),
}));
const themeFailures = visualThemePairs.filter(pair => !pair.distinct_palette);
const coverage = { fixture_version: registry.fixture_version, engines, groups, rows: matrix.length,
  unexpected: unexpected.length, visual_theme_pairs: visualThemePairs, matrix };
await mkdir(output, { recursive: true });
for (const [file, value] of Object.entries({ 'raw.json': report, 'coverage.json': coverage })) {
  await writeFile(join(output, file), `${JSON.stringify(value, null, 2)}\n`);
}
console.log(JSON.stringify({ cases: matrix.length, views: report.views.length, unexpected: unexpected.length, visual_theme_pairs: visualThemePairs.length, theme_failures: themeFailures.length, raw_statuses: report.gate.counts, output }, null, 2));
for (const row of unexpected) console.error(`${row.fixture} ${row.browser} ${row.width} ${row.theme} ${row.rule} ${row.region}: expected ${row.expected}, observed ${row.actual}. ${row.reason}`);
for (const pair of themeFailures) console.error(`${pair.scope}: no computed Day/Night palette change`);
process.exitCode = !matrix.length || unexpected.length || themeFailures.length ? 1 : 0;
