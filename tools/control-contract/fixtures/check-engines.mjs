// Run after building the references, with all three Playwright engines installed.
import assert from 'node:assert/strict';
import { firefox } from 'playwright';
import { execute } from '../runner.mjs';
import { measureSemantics } from '../semantics.mjs';
import { referencePlanBytes } from './reference-plan.mjs';

// Keep diagnostic cases outside the approved, byte-pinned reference plan.
const plan = JSON.parse(referencePlanBytes());
const wide = plan.targets.filter(t => t.state === 'wide' && t.environment.engine === 'chromium');
const check = (rule, options = {}, control = 'apply') => ({ rule, control, selector: '#' + control, region: 'body', options });
plan.targets = [];
for (const target of wide) {
  for (const engine of ['chromium', 'firefox', 'webkit']) {
    for (const tabKey of engine === 'webkit' ? ['Tab', 'Alt+Tab'] : ['Tab']) {
      const checks = [
        check('CTL-FOC-01', { tabKey }),
        check('CTL-FOC-02', { tabKey, verifyComponentPaint: true }),
        check('CTL-FOC-03', { tabKey, neighbors: ['#icon', '#locked'] }),
        check('CTL-SEL-02', { tabKey, value: 'europe', keys: ['e'] }, 'region'),
      ];
      if (tabKey === 'Tab') {
        checks.push(check('CTL-GEO-01', { family: 'button', density: 'regular', peers: ['#icon', '#locked'], shell: '[data-control-shell="apply"]' }));
        checks.push(check('CTL-HIT-02'));
      }
      if (engine === 'firefox') checks.push(...target.checks.filter(c => c.rule.startsWith('CTL-SEM-')));
      const state = tabKey === 'Tab' ? 'keyboard' : 'option-tab';
      plan.targets.push({ ...target, state, id: [target.adapter, engine, state].join('-'),
        environment: { ...target.environment, engine, input: 'keyboard' }, checks });
    }
  }
}
const report = await execute({ planBytes: Buffer.from(JSON.stringify(plan)), mode: 'diagnostic' });
assert.ok(!report.error, report.error);
assert.equal(report.gate.passed, false);
assert.equal(report.results.length, 117);
for (const row of report.results) assert.equal(row.status, 'PASS', row.identity.target + ' ' + row.identity.rule + ': ' + row.reason);

// A hidden description outside the control and live form values can drift independently.
const browser = await firefox.launch();
try {
  const page = await browser.newPage();
  const axePage = await browser.newPage();
  const html = '<input id="name" aria-label="Name" aria-describedby="hint"><span id="hint" hidden>Required</span>';
  await page.setContent(html);
  await axePage.setContent(html);
  const observe = () => measureSemantics({ page, axePage, ruleId: 'CTL-SEM-03', selector: '#name',
    options: { describedby: ['hint'], description: 'Required' } });
  assert.equal((await observe()).status, 'PASS');
  await axePage.setContent(html.replace('Required', 'Optional'));
  assert.equal((await observe()).status, 'NOT_TESTED');
  await axePage.setContent(html);
  await axePage.locator('#name').fill('Different');
  assert.equal((await observe()).status, 'NOT_TESTED');
} finally {
  await browser.close();
}
console.log(report.results.length, 'diagnostic checks and 3 replay checks passed');
