import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { hash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { release, platform, arch } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, firefox, webkit } from 'playwright';
import { serveFixtures } from '../../../content/fixtures/server.mjs';
import { prepareReveal, revealProbe, revealScenarios, scriptFailure } from './reveal-regression.mjs';
import { observePanel, panelScenarios } from './panel-regression.mjs';
import { observeContext, contextScenarios } from './context-regression.mjs';
import { checkpointPlan, planCases, verifyCases } from './regression-gate.mjs';
import { chartScenarios } from './chart-regression.mjs';

const require = createRequire(import.meta.url);
let values;
try {
  const parsed = parseArgs({ tokens: true, options: {
    output: { type: 'string' }, engine: { type: 'string' }, adapter: { type: 'string' }, case: { type: 'string' },
  } });
  const names = parsed.tokens.filter(token => token.kind === 'option').map(token => token.name);
  if (new Set(names).size !== names.length) throw new Error('Duplicate option');
  values = parsed.values;
} catch (error) {
  console.error(JSON.stringify({ errors: [error.message], expected: [], actual: [], executed: 0, exitCode: 1 }));
  process.exit(1);
}
const output = resolve(values.output ?? fileURLToPath(new URL('../../../out/interaction-lab-evidence', import.meta.url)));
const dist = fileURLToPath(new URL('../../../out/interaction-lab', import.meta.url));
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const results = [];
const engines = { chromium, webkit, firefox };
const adapters = ['native', 'react'];
const normal = { width: 1440, height: 900 };
const compact = { width: 320, height: 700 };
const mobile = { width: 390, height: 780 };

function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trimEnd();
}
function menuArgs(page) {
  const panel = page.locator('[data-root-popup][data-open]');
  const trigger = page.getByRole('button', { name: 'File actions' });
  const branch = id => page.locator(`[data-branch="${id}"]`);
  const submenu = id => page.locator(`[data-submenu="${id}"][data-open]`);
  const item = name => page.getByRole('menuitem', { name, exact: true });
  return { panel, trigger, branch, submenu, item };
}
function notesArgs(page) {
  return {
    row: page.locator('#notes'), primary: page.getByRole('button', { name: 'Open notes' }),
    more: page.getByRole('button', { name: 'Toggle pin button', exact: true }),
    pin: page.locator('#notes-secondary button'), status: page.locator('#notes-status'),
  };
}
async function box(locator) {
  const rect = await locator.boundingBox();
  assert.ok(rect, 'Expected a rendered box');
  return rect;
}
function center(rect) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}
async function focus(page, locator) {
  await page.waitForFunction(element => document.activeElement === element, await locator.elementHandle(), { timeout: 1250 });
}
async function tabTo(page, locator) {
  const target = await locator.elementHandle();
  for (let step = 0; step < 8; step += 1) {
    if (await target.evaluate(element => document.activeElement === element)) return;
    await tab(page);
  }
  await focus(page, locator);
}
function tab(page, backwards = false) {
  const key = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
  return page.keyboard.press(backwards ? `Shift+${key}` : key);
}
async function expanded(page, button, open) {
  await page.waitForFunction(([element, expected]) => element.getAttribute('aria-expanded') === expected,
    [await button.elementHandle(), String(open)], { timeout: 1250 });
}
async function noPopup(page, at) {
  await page.getByRole('menu').first().waitFor({ state: 'hidden', timeout: 1250 });
  assert.equal(await page.getByRole('menu').count(), 0, 'No menu in the exposed accessibility snapshot');
  assert.match(await page.locator('body').ariaSnapshot(), /button "File actions"/);
  assert.doesNotMatch(await page.locator('body').ariaSnapshot(), /menuitem|menu "/);
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest('[data-root-popup], [data-submenu]')), false);
  if (at) assert.equal(await page.evaluate(({ x, y }) =>
    !!document.elementFromPoint(x, y)?.closest('[data-root-popup], [data-submenu]'), at), false);
}
async function control(page, locator, min) {
  const bounds = await box(locator);
  assert.ok(bounds.height >= min && bounds.width >= min, JSON.stringify({ bounds, min }));
  const hit = await locator.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return [rect.left + 2, rect.right - 2, rect.x + rect.width / 2].every(x =>
      element.contains(document.elementFromPoint(x, rect.y + rect.height / 2)));
  });
  assert.equal(hit, true, 'Control receives hits at both edges and center');
  return bounds;
}
async function axe(page, evidence, checkpoint, prepare, inspect) {
  assert.ok(!Object.hasOwn(evidence.axChecks, checkpoint), 'Duplicate axe checkpoint: ' + checkpoint);
  const reading = /\/(?:scroll|reveal|panel|context|chart)\.html$/.test(new URL(page.url()).pathname);
  // Keep Playwright's dialog accessibility inspection off Firefox's full axe audit page.
  const audit = await page.context().newPage();
  try {
    await audit.goto(reading ? new URL(evidence.route, page.url()).href : page.url());
    await prepare(audit);
    const events = await audit.evaluate(() => window.labEvents);
    await audit.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const report = await audit.evaluate(allRules => window.axe.run(allRules ? {} : {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    }), reading);
    evidence.axChecks[checkpoint] = { ...report, events, status: report.violations.length ? 'FAIL' : 'PASS' };
    if (inspect) await inspect(audit);
  } catch (error) {
    evidence.axChecks[checkpoint] = { ...evidence.axChecks[checkpoint], status: 'ERROR', error: error.stack };
  } finally {
    await audit.close();
  }
}

async function mouseMenu({ page, evidence, shot }) {
  const { panel, trigger, branch, submenu, item } = menuArgs(page);
  await trigger.click();
  await panel.waitFor();
  await control(page, trigger, 36);
  const from = center(await box(branch('export')));
  await page.mouse.move(from.x, from.y);
  await submenu('export').waitFor();
  const destination = await box(submenu('export'));
  const anchor = await box(branch('export'));
  const sibling = await box(branch('share'));
  const right = evidence.viewport.width !== compact.width;
  assert.ok(right ? destination.x > anchor.x + anchor.width : destination.x + destination.width < anchor.x,
    'The measured submenu flips on the right edge');
  assert.equal(await submenu('export').getAttribute('data-side'), right ? 'right' : 'left');
  assert.ok(destination.x >= 0 && destination.x + destination.width <= evidence.viewport.width);

  // Use the rendered adjacent row as an adversarial point on the route into the submenu.
  const cross = { x: right ? anchor.x + anchor.width - 6 : anchor.x + 6, y: sibling.y + 9 };
  const landing = { x: right ? destination.x + 14 : destination.x + destination.width - 14, y: center(await box(item('Plain text'))).y };
  evidence.geometry = { anchor, sibling, destination, from, cross, landing };
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-branch]')?.dataset.branch, cross), 'share');
  await page.mouse.move(cross.x, cross.y, { steps: 6 });
  await page.waitForTimeout(185);
  assert.equal(await submenu('export').count(), 1, 'Crossing a sibling keeps the current branch');
  assert.equal(await submenu('share').count(), 0);
  await page.mouse.move(landing.x, landing.y, { steps: 6 });
  await page.waitForTimeout(465);
  assert.equal(await submenu('export').count(), 1, 'Hovering the added content keeps it visible');
  await control(page, item('Plain text'), 36);
  evidence.axChecks.openMenu = await page.locator('body').ariaSnapshot();
  await shot('submenu');
  const returnY = center(sibling).y;
  const returnCross = { x: from.x + (landing.x - from.x) * (returnY - from.y) / (landing.y - from.y), y: returnY };
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-branch]')?.dataset.branch, returnCross), 'share');
  await page.mouse.move(returnCross.x, returnCross.y, { steps: 4 });
  const returnStart = await page.evaluate(() => performance.now());
  await page.waitForTimeout(185);
  const returnHoldMs = await page.evaluate(start => performance.now() - start, returnStart);
  evidence.geometry.returnCross = returnCross;
  evidence.returnHoldMs = returnHoldMs;
  assert.ok(returnHoldMs > 140);
  assert.equal(await submenu('export').count(), 1, 'Return crossing survives the ordinary close delay');
  assert.equal(await submenu('share').count(), 0);
  await page.mouse.move(from.x, from.y, { steps: 4 });
  assert.equal(await submenu('export').count(), 1, 'The return diagonal preserves the branch');

  const next = center(sibling);
  await page.mouse.move(next.x, next.y);
  await submenu('share').waitFor({ timeout: 850 });
  assert.equal(await submenu('export').count(), 0);
  assert.equal(await page.evaluate(({ x, y }) =>
    !!document.elementFromPoint(x, y)?.closest('[data-submenu="export"]'), landing), false);
  const team = center(await box(item('Team link')));
  await page.mouse.move(team.x, team.y, { steps: 8 });
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  await focus(page, trigger);
  await noPopup(page, landing);

  await trigger.click();
  await branch('export').hover();
  await submenu('export').waitFor();
  await page.mouse.move(cross.x, cross.y);
  const oldCrossingAt = await page.evaluate(() => window.labEvents.findLast(event => event.type === 'pointermove').time);
  assert.equal(await submenu('export').count(), 1);
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  await focus(page, item('Review link'));
  const newFocus = () => page.evaluate(() => ({ time: performance.now(), target: document.activeElement?.textContent.trim() }));
  const before = await newFocus();
  const oldDeadline = oldCrossingAt + 420;
  assert.ok(before.time < oldDeadline, 'New branch acquired focus before the old close could run');
  await page.waitForTimeout(465);
  const after = await newFocus();
  const focusEvents = await page.evaluate(start => window.labEvents.filter(event =>
    event.time >= start && ['focusin', 'focusout'].includes(event.type)), before.time);
  evidence.rapidSwitch = { oldCrossingAt, oldDeadline, before, after, focusEvents };
  assert.ok(after.time > oldDeadline);
  assert.equal(before.target, 'Review link');
  assert.equal(after.target, before.target);
  assert.deepEqual(focusEvents, []);
  await page.keyboard.press('Escape');
  await focus(page, branch('share'));
  await page.keyboard.press('Escape');
  await focus(page, trigger);

  await trigger.click();
  await branch('export').hover();
  await item('Markdown').click();
  await focus(page, trigger);
  await noPopup(page, landing);
  assert.equal(await page.locator('#menu-result').textContent(), 'Markdown selected.');

  await trigger.click();
  await branch('export').hover();
  await submenu('export').waitFor();
  const leaving = Date.now();
  await page.mouse.move(8, 8);
  await submenu('export').waitFor({ state: 'hidden', timeout: 750 });
  evidence.leaveMs = Date.now() - leaving;
  assert.ok(await panel.isVisible(), 'Only the hover-open submenu closes on departure');
  await page.mouse.click(8, 8);
  await panel.waitFor({ state: 'hidden' });
  await focus(page, trigger);
  await noPopup(page, landing);

  await trigger.click();
  await page.getByRole('button', { name: 'Open notes' }).click();
  await panel.waitFor({ state: 'hidden' });
  await focus(page, page.getByRole('button', { name: 'Open notes' }));
  await axe(page, evidence, 'open-menu', async audit => {
    const controls = menuArgs(audit);
    await controls.trigger.click();
    await controls.branch('export').hover();
    await controls.submenu('export').waitFor();
  });
}

async function keyboardMenu({ page, evidence }) {
  const { panel, trigger, branch, submenu, item } = menuArgs(page);
  await tabTo(page, trigger);
  await page.keyboard.press('ArrowDown');
  await focus(page, branch('export'));
  await page.keyboard.press('ArrowRight');
  await focus(page, item('Markdown'));
  await page.keyboard.press('ArrowDown');
  await focus(page, item('PDF'));
  const old = center(await box(item('PDF')));
  await page.keyboard.press('Escape');
  await focus(page, branch('export'));
  assert.equal(await submenu('export').count(), 0);
  await page.keyboard.press('ArrowDown');
  await focus(page, branch('share'));
  await page.keyboard.press('ArrowRight');
  await focus(page, item('Review link'));
  await page.waitForTimeout(465);
  await focus(page, item('Review link'));
  assert.equal(await submenu('export').count(), 0);
  evidence.axChecks.afterSwitch = await page.locator('body').ariaSnapshot();
  assert.doesNotMatch(evidence.axChecks.afterSwitch, /menuitem "PDF"/);
  await page.keyboard.press('Enter');
  await panel.waitFor({ state: 'hidden' });
  await focus(page, trigger);
  assert.equal(await page.locator('#menu-result').textContent(), 'Review link selected.');
  await noPopup(page, old);
  await page.keyboard.press('ArrowUp');
  await focus(page, item('Close menu'));
  await page.keyboard.press('Space');
  await panel.waitFor({ state: 'hidden' });
  await focus(page, trigger);

  await page.keyboard.press('Enter');
  await focus(page, branch('export'));
  await tab(page);
  await focus(page, page.getByRole('button', { name: 'Open notes' }));
  await panel.waitFor({ state: 'hidden' });

  const contextEntry = page.locator('#context-reference');
  for (const next of [page.getByRole('button', { name: 'Toggle pin button', exact: true }),
    page.getByRole('button', { name: 'Pin notes', exact: true }), page.locator('#scroll-reference'),
    page.locator('#panel-reference'), contextEntry]) {
    await tab(page);
    await focus(page, next);
  }
  assert.equal(await contextEntry.evaluate(element => new URL(element.href).pathname), '/context.html');
  assert.ok(await contextEntry.evaluate(element => element.matches(':focus-visible')));
  evidence.contextEntryHit = await contextEntry.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
  assert.equal(evidence.contextEntryHit, true);
  const chartEntry = page.getByRole('link', { name: 'Interactive data visualization reference' });
  await tab(page);
  await focus(page, chartEntry);
  await control(page, chartEntry, 24);
  evidence.chartEntry = await chartEntry.evaluate(element => ({
    path: new URL(element.href).pathname, query: new URL(element.href).search, focused: element.matches(':focus-visible'),
  }));
  assert.deepEqual(evidence.chartEntry, { path: '/chart.html', query: new URL(page.url()).search, focused: true });
  await tab(page, true);
  await focus(page, contextEntry);
  await tabTo(page, page.locator('nav a').first());
  await tab(page);
  await focus(page, page.locator('nav a').last());
  await tab(page);
  await focus(page, trigger);
  await control(page, trigger, 36);
  assert.ok(await trigger.evaluate(element => element.matches(':focus-visible')));
  await page.keyboard.press('Enter');
  await focus(page, branch('export'));
  await page.keyboard.press('ArrowRight');
  await focus(page, item('Markdown'));
  await tab(page, true);
  await focus(page, page.locator('nav a').last());
  await noPopup(page, old);
}

async function notesState(page, initial, open) {
  const state = await page.evaluate(() => window.labNotesState());
  assert.equal(state.expanded, String(open));
  assert.equal(state.inert, !open);
  assert.equal(state.hitsSecondary, open);
  if (initial) assert.deepEqual(state.boxes, initial.boxes);
  return state;
}

async function disclosure({ page, evidence, shot }) {
  const { row, more, primary, pin, status } = notesArgs(page);
  const initial = await Promise.all([row, primary, more, pin, status].map(box));
  await control(page, primary, 36);
  await control(page, more, 36);
  const pinPoint = center(initial[3]);
  const hitsPin = () => page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('#notes-secondary'), pinPoint);
  assert.equal(await hitsPin(), false);
  assert.equal(await page.getByRole('button', { name: 'Pin notes' }).count(), 0);
  assert.equal(await status.textContent(), 'Notes ready.');
  await row.hover();
  await expanded(page, more, true);
  await control(page, pin, 36);
  assert.equal(await hitsPin(), true);
  await page.mouse.move(8, 8);
  await expanded(page, more, false);
  assert.equal(await hitsPin(), false);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.mouse.move(pinPoint.x, pinPoint.y);
    await page.mouse.move(8, 8);
  }
  await expanded(page, more, false);
  await tabTo(page, primary);
  evidence.focusOutline = await primary.evaluate(element => ({
    visible: element.matches(':focus-visible'), style: getComputedStyle(element).outlineStyle,
    color: getComputedStyle(element).outlineColor,
  }));
  assert.equal(evidence.focusOutline.visible, true);
  assert.equal(evidence.focusOutline.style, 'solid');
  await expanded(page, more, true);
  await tab(page);
  await focus(page, more);
  await tab(page);
  await focus(page, pin);
  await expanded(page, more, true);
  const shown = await Promise.all([row, primary, more, pin, status].map(box));
  assert.deepEqual(shown, initial, 'Reveal leaves actual control and status geometry unchanged');
  assert.equal(await row.evaluate(element => element.getAnimations({ subtree: true }).length), 0);
  evidence.geometry = { initial, shown };
  evidence.axChecks.visibleActions = await page.locator('body').ariaSnapshot();
  assert.match(evidence.axChecks.visibleActions, /button "Pin notes"/);
  await shot('disclosure');
  const scrollEntry = page.locator('#scroll-reference');
  async function wrapToPrimary() {
    await focus(page, scrollEntry);
    for (const id of ['panel-reference', 'context-reference', 'chart-reference']) {
      await tab(page);
      await focus(page, page.locator('#' + id));
    }
    await tabTo(page, page.locator('nav a').first());
    for (const next of [page.locator('nav a').last(), menuArgs(page).trigger, primary]) {
      await tab(page);
      await focus(page, next);
    }
  }

  await tab(page);
  await expanded(page, more, false);
  assert.equal(await hitsPin(), false);
  assert.equal(await page.getByRole('button', { name: 'Pin notes' }).count(), 0);
  await wrapToPrimary();
  await tab(page);
  await focus(page, more);
  await expanded(page, more, true);
  const keyboardPreview = await notesState(page, null, true);
  await page.keyboard.press('Space');
  await expanded(page, more, false);
  await focus(page, more);
  evidence.moreKeyboard = { before: keyboardPreview, after: await notesState(page, keyboardPreview, false) };
  await tab(page);
  assert.equal(await pin.evaluate(element => document.activeElement === element), false);

  await wrapToPrimary();
  await tab(page);
  await tab(page);
  await focus(page, pin);
  await page.keyboard.press('Escape');
  await focus(page, more);
  await expanded(page, more, false);
  await page.keyboard.press('Space');
  await expanded(page, more, true);
  await page.keyboard.press('Space');
  await expanded(page, more, false);
  await axe(page, evidence, 'visible-actions', async audit => {
    const { row, more } = notesArgs(audit);
    await row.hover();
    await expanded(audit, more, true);
  });
}

async function touch({ page, evidence, shot }) {
  const { trigger, panel, branch, item } = menuArgs(page);
  const { row, more, pin, primary, status } = notesArgs(page);
  const initial = await notesState(page, null, false);
  await control(page, trigger, 44);
  await control(page, primary, 44);
  await control(page, more, 44);
  await trigger.tap();
  await panel.waitFor();
  await control(page, branch('share'), 44);
  await branch('share').tap();
  const team = item('Team link');
  await team.waitFor();
  await control(page, team, 44);
  const spot = center(await box(team));
  await team.tap();
  await panel.waitFor({ state: 'hidden' });
  await focus(page, trigger);
  await noPopup(page, spot);
  assert.equal(await page.locator('#menu-result').textContent(), 'Team link selected.');

  if (evidence.name === 'mixed-touch') {
    const rowBox = await box(row);
    const pinBox = await box(pin);
    const point = { x: Math.floor((pinBox.x + pinBox.width + rowBox.x + rowBox.width) / 2), y: Math.floor(center(rowBox).y) };
    await page.mouse.move(point.x, point.y);
    await expanded(page, more, true);
    const mousePreview = await notesState(page, initial, true);
    await page.touchscreen.tap(point.x, point.y);
    await expanded(page, more, false);
    const afterTap = await notesState(page, initial, false);
    assert.equal(await page.getByRole('button', { name: 'Pin notes' }).count(), 0);
    await page.mouse.move(point.x - 12, point.y, { steps: 3 });
    await expanded(page, more, true);
    const afterMouse = await notesState(page, initial, true);
    const sameRowEvents = await page.evaluate(start => window.labEvents.filter(event => event.time >= start && event.pointer === 'mouse'), afterTap.time);
    assert.ok(sameRowEvents.some(event => event.type === 'pointermove' && event.target === 'notes' && event.trusted));
    assert.ok(!sameRowEvents.some(event => event.type === 'pointerenter' && event.target === 'notes'));
    evidence.sameRow = { point, mousePreview, afterTap, afterMouse, events: sameRowEvents };
    await more.tap();
    await expanded(page, more, false);
    await focus(page, more);
    evidence.moreTouchPreview = await notesState(page, initial, false);
  }

  await more.tap();
  await expanded(page, more, true);
  await control(page, pin, 44);
  await pin.tap();
  assert.equal(await pin.getAttribute('aria-pressed'), 'true');
  assert.equal(await status.textContent(), 'Notes pinned.');
  await shot('touch-actions');
  const pinHadFocus = await pin.evaluate(element => document.activeElement === element);
  const beforeTap = await notesState(page, initial, true);
  await more.tap();
  await expanded(page, more, false);
  await focus(page, more);
  assert.equal(await pin.evaluate(element => document.activeElement === element), false);
  evidence.moreTouch = { pinHadFocus, before: beforeTap, after: await notesState(page, initial, false) };
  await more.tap();
  await expanded(page, more, true);
  await page.touchscreen.tap(8, 8);
  await expanded(page, more, false);
}

async function disabled({ page, evidence }) {
  const { primary, more, pin, status } = notesArgs(page);
  await tabTo(page, more);
  await expanded(page, more, true);
  assert.equal(await pin.isDisabled(), true);
  assert.match(await page.locator('body').ariaSnapshot(), /button "Pin notes" \[disabled\]/);
  const points = { primary: await box(primary), more: await box(more), pin: await box(pin) };
  const point = center(points.pin);
  await tab(page);
  assert.equal(await pin.evaluate(element => document.activeElement === element), false);
  await page.mouse.click(point.x, point.y);
  assert.equal(await pin.getAttribute('aria-pressed'), 'false');
  assert.equal(await status.textContent(), 'Notes ready.');
  evidence.geometry = points;
}

async function motion({ page, evidence, shot }) {
  const { panel, trigger } = menuArgs(page);
  const sample = () => panel.evaluate(element => {
    const cs = getComputedStyle(element);
    return { opacity: Number(cs.opacity), duration: cs.animationDuration, easing: cs.animationTimingFunction,
      durationToken: cs.getPropertyValue('--dur').trim(), easingToken: cs.getPropertyValue('--ease').trim(),
      animations: element.getAnimations().map(anim => ({ time: anim.currentTime, state: anim.playState })) };
  });
  await trigger.click();
  await panel.waitFor();
  const spot = center(await box(panel));
  await panel.evaluate(element => element.getAnimations()[0].pause());
  evidence.frames = [];
  for (const fraction of [0, 0.5, 1]) {
    await panel.evaluate((element, multiplier) => {
      const anim = element.getAnimations()[0];
      anim.currentTime = anim.effect.getTiming().duration * multiplier;
    }, fraction);
    evidence.frames.push(await sample());
    await shot(`motion-${fraction}`);
  }
  const [start, middle, end] = evidence.frames;
  assert.equal(start.opacity, 0.25);
  assert.ok(middle.opacity > start.opacity && middle.opacity < end.opacity);
  assert.equal(end.opacity, 1);
  assert.equal(Number.parseFloat(start.duration), Number.parseFloat(start.durationToken));
  assert.equal(start.easing.replaceAll(' ', ''), start.easingToken.replaceAll(' ', '').replace(/(?<=[(,])\./g, '0.'));

  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  await focus(page, trigger);
  await page.keyboard.press('ArrowDown');
  await panel.waitFor();
  evidence.beforePreferenceChange = await sample();
  assert.equal(evidence.beforePreferenceChange.animations.length, 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  evidence.afterPreferenceChange = await sample();
  assert.deepEqual(evidence.afterPreferenceChange.animations, []);
  assert.equal(evidence.afterPreferenceChange.opacity, 1);
  assert.deepEqual(await page.evaluate(() => document.getAnimations().map(animation => animation.playState)), []);
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  await focus(page, trigger);
  await noPopup(page, spot);

  await page.keyboard.press('ArrowDown');
  await panel.waitFor();
  evidence.naturalStart = await sample();
  await page.waitForFunction(element => element.getAnimations().length === 0, await panel.elementHandle(), { timeout: 1250 });
  evidence.naturalEnd = await sample();
  assert.equal(evidence.naturalEnd.opacity, 1);
  await page.keyboard.press('Escape');
  await focus(page, trigger);
  await noPopup(page, spot);
}

async function forced({ page, evidence, shot }) {
  evidence.forcedColorsActive = await page.evaluate(() => matchMedia('(forced-colors: active)').matches);
  if (!evidence.forcedColorsActive) return 'UNSUPPORTED';
  const { trigger, branch } = menuArgs(page);
  await tabTo(page, trigger);
  await page.keyboard.press('ArrowDown');
  await focus(page, branch('export'));
  evidence.focusOutline = await branch('export').evaluate(element => {
    const style = getComputedStyle(element);
    return { color: style.outlineColor, background: style.backgroundColor, width: style.outlineWidth, style: style.outlineStyle };
  });
  assert.equal(evidence.focusOutline.style, 'solid');
  assert.equal(evidence.focusOutline.width, '2px');
  assert.notEqual(evidence.focusOutline.color, evidence.focusOutline.background);
  await shot('forced-focus');
}

function sampleReading(section) {
  const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
  const active = document.activeElement;
  const outline = getComputedStyle(active);
  const bar = document.querySelector('.reading-bar').getBoundingClientRect();
  const rect = active.getBoundingClientRect();
  const center = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const state = {
    time: performance.now(), focus: active.id, focusVisible: active.matches(':focus-visible'),
    outline: [outline.outlineStyle, outline.outlineWidth, outline.outlineColor, outline.backgroundColor],
    focusRect: rect.toJSON(), focusHit: active.contains(center), bar: bar.toJSON(),
    scope: scroller.id || 'root', y: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight,
    rootY: scrollY, rootX: scrollX, bodyOverflow: getComputedStyle(document.body).overflowY,
    behavior: getComputedStyle(scroller).scrollBehavior, overflow: getComputedStyle(scroller).overflowY,
    hash: location.hash, current: [...document.querySelectorAll('.reading-nav [aria-current]')].map(link => link.hash),
    headings: [...document.querySelectorAll('.reading-section h2')].map(heading => heading.getBoundingClientRect().toJSON()),
    backToTop: !document.getElementById('back-to-top').hidden,
    panels: [...document.querySelectorAll(':popover-open')].map(panel => panel.id),
    animations: document.getAnimations().map(anim => ({
      time: anim.currentTime, duration: anim.effect.getTiming().duration, target: anim.effect.target?.id ?? '',
    })),
  };
  if (!section) return state;

  const { id, frames } = section;
  const target = document.getElementById(id);
  const heading = target.getBoundingClientRect();
  const hit = target.contains(document.elementFromPoint(heading.x + heading.width / 2, heading.y + heading.height / 2));
  const { time, hash, y, max, current, focus, focusHit } = state;
  const reached = hash === '#' + id && current.length === 1 && current[0] === hash && hit &&
    heading.top >= bar.bottom + 5 && heading.bottom <= innerHeight && (id !== 'sources' || Math.abs(max - y) <= 1);
  const previous = frames.at(-1);
  const stable = reached ? (previous?.y === y && previous.max === max ? previous.stable + 1 : 1) : 0;
  frames.push({ time, hash, y, max, current, focus, focusHit, hit, top: heading.top, bottom: heading.bottom, bar: bar.bottom, stable });
  // A forward traversal may briefly expose the old bottom before native restoration starts.
  if (previous?.stable >= 6 && stable <= 1) return { ...state, regressed: true };
  return stable >= 12 && state;
}

function readingState(page) {
  return page.evaluate(sampleReading);
}
async function readingFocus(page, selector, visible = true) {
  await page.waitForFunction(id => {
    const target = document.querySelector(id);
    if (document.activeElement !== target) return false;
    const rect = target.getBoundingClientRect();
    return target.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }, selector, { timeout: 1250 });
  const state = await readingState(page);
  assert.equal(state.focusHit, true, 'Focus center is hit-testable');
  if (visible) {
    assert.equal(state.focusVisible, true);
    assert.deepEqual(state.outline.slice(0, 2), ['solid', '2px']);
    assert.notEqual(state.outline[2], state.outline[3]);
  }
  return state;
}
async function atSection(page, id, trace) {
  const section = await page.evaluateHandle(id => ({ id, frames: [] }), id);
  try {
    const settled = await page.waitForFunction(sampleReading, section, { timeout: 1750 });
    const state = await settled.jsonValue();
    await settled.dispose();
    assert.ok(!state.regressed, 'Section moved after six stable frames');
    assert.deepEqual(state.current, ['#' + id]);
    return state;
  } finally {
    if (trace) trace.frames = await section.evaluate(s => s.frames);
    await section.dispose();
  }
}
async function readingTop(page) {
  await page.waitForFunction(() => (document.querySelector('[data-container]') ?? document.scrollingElement).scrollTop === 0,
    null, { timeout: 1750 });
  const state = await readingState(page);
  assert.deepEqual(state.current, ['#overview']);
  assert.equal(state.backToTop, false);
  assert.equal(state.panels.length, 0);
  assert.deepEqual([state.rootX, state.rootY], [0, 0]);
  return state;
}
async function scrollMotion({ page, evidence, shot }) {
  const jump = page.locator('#jump-sources');
  const start = await readingState(page);
  assert.equal(start.behavior, 'smooth');
  assert.equal(start.y, 0);
  await jump.click();
  await page.waitForFunction(() => scrollY > 100 && scrollY < 700, null, { timeout: 700 });
  const moving = await readingState(page);
  assert.ok(moving.y > 0 && moving.y < moving.max);
  await page.mouse.move(350, 240);
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(650);
  const interrupted = await readingState(page);
  evidence.motion = { start, moving, interrupted };
  assert.ok(interrupted.y < interrupted.max - 100, 'Trusted wheel interrupts the pending anchor scroll');
  assert.equal(interrupted.hash, '#sources');
  assert.equal(interrupted.focus, moving.focus);
  await tab(page);
  evidence.motion.afterInterruptionTab = await readingFocus(page, '#sources-jump');
  assert.ok(evidence.motion.afterInterruptionTab.focusRect.top >= interrupted.bar.bottom + 5);

  await page.locator('#jump-overview').click();
  await page.waitForFunction(() => scrollY < 100);
  await jump.click();
  await page.waitForFunction(() => scrollY > 100 && scrollY < 850, null, { timeout: 700 });
  const beforeReduce = await readingState(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  const afterReduce = await readingState(page);
  Object.assign(evidence.motion, { beforeReduce, afterReduce });
  assert.equal(afterReduce.behavior, 'auto');
  assert.ok(afterReduce.max - afterReduce.y <= 1, 'Turning on Reduced Motion settles at the active destination');
  assert.deepEqual(afterReduce.current, ['#sources']);
  assert.equal(afterReduce.focus, 'sources');

  const top = page.getByRole('link', { name: 'Back to top' });
  await control(page, top, 44);
  const notes = center(await box(page.locator('#open-notes')));
  await page.mouse.click(notes.x, notes.y);
  await page.keyboard.press('Escape');
  await focus(page, page.locator('#open-notes'));
  await tab(page);
  evidence.returnFocus = await readingFocus(page, '#back-to-top');
  await page.keyboard.press('Enter');
  evidence.returned = await readingTop(page);
  assert.equal(evidence.returned.focus, 'scroll-top');
  assert.equal(evidence.returned.hash, '#scroll-top');

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await jump.click();
  await page.waitForFunction(() => scrollY > 100 && scrollY < 850, null, { timeout: 700 });
  evidence.motion.beforeHistory = await readingState(page);
  await page.goBack();
  evidence.motion.history = await readingTop(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(500);
  evidence.motion.afterHistoryReduce = await readingTop(page);
  assert.equal(evidence.motion.afterHistoryReduce.hash, '#scroll-top');
  assert.equal(evidence.motion.afterHistoryReduce.focus, 'scroll-top');
  await shot('returned');
}

async function scrollReduced({ page, evidence, shot }) {
  const steps = evidence.steps = {};
  steps.deep = await atSection(page, 'benchmarks');
  assert.equal(steps.deep.behavior, 'auto');
  assert.ok(steps.deep.y > 0);
  await tabTo(page, page.locator('#benchmark-jump'));
  steps.tab = await readingFocus(page, '#benchmark-jump');
  assert.ok(steps.tab.focusRect.top >= steps.tab.bar.bottom + 5);
  await tab(page, true);
  steps.reverse = await readingFocus(page, '#overview-jump');
  assert.ok(steps.reverse.focusRect.top >= steps.reverse.bar.bottom + 5);
  await page.keyboard.press('Enter');
  steps.anchor = await atSection(page, 'benchmarks');
  assert.equal(steps.anchor.focus, 'benchmarks');
  assert.equal(steps.anchor.hash, '#benchmarks');
  await shot('anchor');

  await page.locator('#jump-sources').click();
  await page.waitForFunction(() => {
    const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
    return scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 1;
  });
  steps.bottom = await atSection(page, 'sources');
  assert.equal(steps.bottom.focus, 'sources');
  const h = page.viewportSize().height;
  await page.mouse.move(page.viewportSize().width / 2, h - 40);
  steps.bottomBoundary = [];
  let previousY = steps.bottom.y;
  for (const delta of [-1, -1, 1, 1]) {
    const eventStart = await page.evaluate(() => performance.now());
    await page.mouse.wheel(0, delta);
    await page.waitForFunction(([y, direction]) => (scrollY - y) * direction > 0, [previousY, delta]);
    const measured = await readingState(page);
    const wheel = await page.evaluate(({ eventStart, delta }) => window.labEvents.find(event =>
      event.time >= eventStart && event.type === 'wheel' && event.trusted && event.deltaY === delta), { eventStart, delta });
    steps.bottomBoundary.push({ wheel, measured });
    assert.ok(wheel && Math.abs(measured.y - previousY - delta) <= 0.1);
    assert.deepEqual(measured.current, ['#sources']);
    assert.equal(measured.focus, 'sources');
    previousY = measured.y;
  }

  for (const [direction, id, expected] of [['back', 'benchmarks', steps.anchor], ['forward', 'sources', steps.bottom], ['back', 'benchmarks', steps.anchor]]) {
    await (direction === 'back' ? page.goBack() : page.goForward());
    const measured = await atSection(page, id);
    (steps.history ??= []).push({ direction, ...measured });
    assert.equal(measured.hash, '#' + id);
    assert.ok(Math.abs(measured.y - expected.y) <= 1);
    steps.history.at(-1).resolved = await readingFocus(page, '#' + id, false);
  }

  const historyNotes = center(await box(page.locator('#open-notes')));
  await page.mouse.click(historyNotes.x, historyNotes.y);
  await page.keyboard.press('Escape');
  await readingFocus(page, '#open-notes');
  const beforeIndependent = await page.evaluate(() => performance.now());
  await page.goForward();
  await atSection(page, 'sources');
  await page.waitForFunction(time => window.labEvents.some(event =>
    event.type === 'hashchange' && event.time >= time && event.hash === '#sources'), beforeIndependent);
  const nativeHistory = await page.evaluate(time =>
    window.labEvents.find(event => event.type === 'hashchange' && event.time >= time && event.hash === '#sources'),
  beforeIndependent);
  assert.ok(nativeHistory);
  steps.independentHistory = { nativeHistory, resolved: await readingFocus(page, '#open-notes', false) };
  assert.deepEqual(steps.independentHistory.resolved.current, ['#sources']);
  await page.goBack();
  await atSection(page, 'benchmarks');

  // Use one-pixel trusted wheel reversals at the anchor's activation line.
  await page.locator('#jump-benchmarks').click();
  await atSection(page, 'benchmarks');
  const wheelStart = await readingState(page);
  await page.mouse.move(page.viewportSize().width / 2, h - 40);
  await page.mouse.wheel(0, -1);
  await page.waitForFunction(y => scrollY < y, wheelStart.y);
  const reverse = await readingState(page);
  await page.mouse.wheel(0, 1);
  await page.waitForFunction(y => scrollY > y, reverse.y);
  const forward = await readingState(page);
  steps.boundary = { wheelStart, reverse, forward };
  for (const step of [wheelStart, reverse, forward]) {
    assert.deepEqual(step.current, ['#benchmarks']);
    assert.equal(step.focus, 'benchmarks');
  }
  assert.ok(steps.reverse.bar.height === steps.anchor.bar.height, 'Sticky layout height is stable');

  const notes = center(await box(page.locator('#open-notes')));
  await page.mouse.click(notes.x, notes.y);
  await page.keyboard.press('Escape');
  await focus(page, page.locator('#open-notes'));
  assert.equal((await readingState(page)).y, forward.y);
  for (const id of ['overview', 'benchmarks', 'sources']) {
    await tab(page);
    steps[id + 'NavFocus'] = await readingFocus(page, '#jump-' + id);
    assert.equal(steps[id + 'NavFocus'].y, forward.y, 'Moving along the sticky bar preserves reading position');
    const clip = await box(page.locator('.reading-nav ol'));
    const link = steps[id + 'NavFocus'].focusRect;
    assert.ok(link.left >= clip.x + 5 && link.right <= clip.x + clip.width - 5);
  }
  // Exact threshold positioning is a geometry probe, separate from the trusted input above.
  steps.threshold = [];
  for (const y of [899, 900, 901]) {
    await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForFunction(top => scrollY === top &&
      document.getElementById('back-to-top').hidden === (top <= 900), y, { timeout: 1250 });
    steps.threshold.push(await readingState(page));
  }
}

async function scrollTouch({ page, evidence, shot }) {
  evidence.initial = await readingTop(page);
  assert.equal(evidence.initial.scope, 'reading-scroll');
  const link = page.locator('#jump-sources');
  await control(page, link, 44);
  await link.tap();
  evidence.bottom = await atSection(page, 'sources');
  assert.ok(evidence.bottom.y > 900);
  assert.equal(evidence.bottom.rootY, 0);
  await control(page, page.getByRole('link', { name: 'Back to top' }), 44);
  await shot('bottom');
  const top = center(await box(page.getByRole('link', { name: 'Back to top' })));
  await page.touchscreen.tap(top.x, top.y);
  evidence.returned = await readingTop(page);
  assert.equal(evidence.returned.focus, 'scroll-top');
  await page.setViewportSize({ width: 760, height: 390 });
  await page.locator('#jump-benchmarks').tap();
  evidence.resized = await atSection(page, 'benchmarks');
  assert.equal(evidence.resized.scope, 'reading-scroll');
  assert.equal(evidence.resized.rootY, 0);
  await shot('resized');
  evidence.beforeReloadEvents = await page.evaluate(() => window.labEvents);
  await page.reload();
  evidence.containerDeepLink = await atSection(page, 'benchmarks');
  assert.equal(evidence.containerDeepLink.rootY, 0);
}

async function horizontalKeys({ page, evidence }) {
  const region = page.locator('#run-table');
  const state = () => region.evaluate(box => ({
    active: document.activeElement.id, x: box.scrollLeft, overflow: box.scrollWidth - box.clientWidth,
    fade: box.parentElement.dataset.more, rootX: scrollX, rootY: scrollY,
    selection: document.querySelector('#run-filter').selectionStart,
  }));
  await tabTo(page, region);
  evidence.focusGeometry = await readingFocus(page, '#run-table');
  const start = await state();
  await page.keyboard.press('ArrowRight');
  const right = await state();
  await page.waitForFunction(() => document.querySelector('.scroll-fade').dataset.more === 'start end');
  await page.keyboard.press('ArrowLeft');
  const left = await state();
  evidence.horizontal = { start, right, left };
  const arrows = await page.evaluate(() => window.labEvents.filter(event =>
    event.type === 'keydown' && ['ArrowRight', 'ArrowLeft'].includes(event.key)));
  assert.deepEqual(arrows.map(({ key, trusted, focus }) => [key, trusted, focus]),
    [['ArrowRight', true, 'run-table'], ['ArrowLeft', true, 'run-table']]);
  assert.ok(start.overflow > 0 && right.x > start.x && left.x < right.x);
  for (const measured of [start, right, left]) {
    assert.equal(measured.active, 'run-table');
    assert.equal(measured.rootX, 0);
    assert.equal(measured.rootY, start.rootY);
  }
  await tab(page);
  await focus(page, page.locator('#run-filter'));
  await page.keyboard.press('a');
  const beforeEdit = await state();
  await page.keyboard.press('ArrowLeft');
  const afterEdit = await state();
  assert.equal(afterEdit.selection, beforeEdit.selection - 1);
  assert.equal(afterEdit.x, beforeEdit.x);
  await tab(page, true);
  await focus(page, region);
  Object.assign(evidence.horizontal, { beforeEdit, afterEdit, reachedAgain: await state() });
  await axe(page, evidence, 'reading', async audit => {
    await atSection(audit, 'benchmarks');
  });
}

async function panelRelationships(page) {
  const links = await page.locator('.reading-tools [aria-controls]').evaluateAll(triggers =>
    triggers.map(trigger => {
      const id = trigger.getAttribute('aria-controls');
      const target = document.getElementById(id);
      const label = target && document.getElementById(target.getAttribute('aria-labelledby'));
      return { trigger: trigger.id, id, count: document.querySelectorAll('#' + id).length,
        sameDocument: target?.ownerDocument === document, role: target?.getAttribute('role'),
        name: label?.textContent.trim(), expanded: trigger.getAttribute('aria-expanded'), open: target?.matches(':popover-open'),
        rendered: !!target?.getClientRects().length, hiddenTrigger: trigger.hidden };
    }));
  assert.deepEqual(links.map(link => [link.trigger, link.id, link.name]),
    [['open-contents', 'reading-contents', 'Contents'], ['open-notes', 'reading-notes', 'Reading notes']]);
  for (const link of links) {
    assert.equal(link.count, 1);
    assert.equal(link.sameDocument, true);
    assert.equal(link.role, 'dialog');
    assert.equal(link.expanded, String(link.open));
    assert.equal(link.rendered, link.open);
  }
  return links;
}

async function tableContrast(page) {
  return page.evaluate(() => {
    const table = document.getElementById('run-table');
    const faded = table.parentElement;
    const colors = value => value.match(/[\d.]+/g).map(Number);
    const luminance = value => colors(value).slice(0, 3).map(channel => channel / 255)
      .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
      .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
    const cells = [...table.querySelectorAll('th, td, label, input')].map(element => {
      const foreground = getComputedStyle(element).color;
      const layers = [];
      for (let layer = element; layer; layer = layer.parentElement) {
        const style = getComputedStyle(layer);
        layers.push({ node: layer.id || layer.tagName, color: style.backgroundColor, image: style.backgroundImage });
        if (style.backgroundColor.startsWith('rgb(') || colors(style.backgroundColor)[3] === 1) break;
      }
      const background = layers.at(-1).color;
      const fg = luminance(foreground), bg = luminance(background);
      return { node: element.tagName, text: element.value ?? element.textContent.trim(), foreground, background, layers,
        rect: element.getBoundingClientRect().toJSON(), ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) };
    });
    const fades = ['::before', '::after'].map(pseudo => {
      const style = getComputedStyle(faded, pseudo);
      return { pseudo, background: style.backgroundImage, opacity: style.opacity, width: style.width };
    });
    return { cells, fades, clip: table.getBoundingClientRect().toJSON(), scrollLeft: table.scrollLeft };
  });
}

async function panelFocus({ page, evidence, shot }) {
  const panel = page.getByRole('dialog', { name: 'Contents' });
  const contents = page.locator('#open-contents');
  const notes = page.locator('#open-notes');
  const openContents = async () => {
    await page.keyboard.press('Enter');
    await panel.waitFor();
    return readingFocus(page, '#panel-jump');
  };
  const clean = async (target, hit, keyboard = false) => {
    const state = await readingFocus(page, target, keyboard);
    assert.deepEqual(state.panels, []);
    assert.deepEqual(state.animations.filter(anim => anim.target.startsWith('reading-')), []);
    assert.equal(state.bodyOverflow, 'visible');
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.deepEqual(await page.locator('.reading-tools [aria-expanded]').evaluateAll(nodes =>
      nodes.map(node => node.getAttribute('aria-expanded'))), ['false', 'false']);
    const ax = await page.locator('body').ariaSnapshot();
    assert.doesNotMatch(ax, /dialog|Close contents|Hide the contents shortcut|Close notes/);
    if (hit) assert.equal(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.reading-panel'), hit), false);
    return { ...state, ax };
  };
  await tabTo(page, contents);
  const states = evidence.recovery = {};
  const controls = evidence.manualPanel = { closed: await panelRelationships(page) };
  states.before = await readingFocus(page, '#open-contents');
  states.open = await openContents();
  controls.contents = await panelRelationships(page);
  assert.ok(states.open.focusRect.top >= states.open.bar.bottom + 5);
  const entry = states.open.animations.find(anim => anim.target === 'reading-contents');
  assert.equal(!!entry, evidence.reducedMotion === 'no-preference');
  if (entry) assert.equal(entry.duration, 350);
  const spot = center(await box(page.locator('#close-contents')));
  await shot('open');
  evidence.axChecks.panel = await page.locator('body').ariaSnapshot();
  assert.match(evidence.axChecks.panel, /dialog "Contents"/);
  await tab(page);
  await readingFocus(page, '#close-contents');
  await tab(page, true);
  await readingFocus(page, '#panel-jump');
  await page.keyboard.press('Escape');
  states.escape = await clean('#open-contents', spot, true);

  await openContents();
  const blank = await page.locator('.reading').evaluate(element => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x + 2, y: rect.y + 110 };
  });
  await page.mouse.click(blank.x, blank.y);
  states.blank = await clean('#open-contents', spot);

  await openContents();
  await tab(page);
  await focus(page, page.locator('#close-contents'));
  await page.keyboard.press('Enter');
  states.explicitClose = await clean('#open-contents', spot, true);

  await openContents();
  await tab(page, true);
  states.reverse = await readingFocus(page, '#open-contents');
  await tab(page);
  await readingFocus(page, '#panel-jump');
  await tab(page);
  await focus(page, page.locator('#close-contents'));
  await tab(page);
  await focus(page, page.locator('#retire-contents'));
  await tab(page);
  states.forward = await clean('#open-notes', spot, true);

  await tab(page, true);
  await focus(page, contents);
  states.beforeReplacement = await openContents();
  await notes.click();
  states.replacement = await readingFocus(page, '#close-reading-notes', false);
  controls.notes = await panelRelationships(page);
  assert.deepEqual(states.replacement.panels, ['reading-notes']);
  const oldMotion = states.beforeReplacement.animations.find(anim => anim.target === 'reading-contents');
  if (oldMotion) assert.ok(states.replacement.time - states.beforeReplacement.time < oldMotion.duration - oldMotion.time);
  await page.waitForTimeout(400);
  states.afterOldMotion = await readingFocus(page, '#close-reading-notes', false);
  assert.deepEqual(states.afterOldMotion.animations, []);
  const focusAfterSwitch = await page.evaluate(t => window.labEvents.filter(event => event.time > t && event.type === 'focusin'),
    states.replacement.time);
  assert.deepEqual(focusAfterSwitch, []);
  await page.keyboard.press('Escape');
  states.replacedClosed = await clean('#open-notes', undefined, true);
  await shot('keyboard-recovery');

  await tab(page, true);
  await focus(page, contents);
  await openContents();
  await page.locator('#jump-overview').click();
  states.outsideLink = await clean('#overview', spot);

  await tab(page, true);
  for (let step = 0; step < 7 && (await readingState(page)).focus !== 'open-contents'; step++) await tab(page, true);
  await focus(page, contents);
  await openContents();
  await tab(page);
  await tab(page);
  await focus(page, page.locator('#retire-contents'));
  await page.keyboard.press('Enter');
  states.fallback = await clean('#open-notes', spot, true);
  assert.equal(await contents.isVisible(), false);
  controls.afterFallback = await panelRelationships(page);
  const end = await readingState(page);
  await page.mouse.move(page.viewportSize().width / 2, page.viewportSize().height - 60);
  await page.mouse.wheel(0, 130);
  await page.waitForFunction(y => scrollY > y, end.y);
  states.afterWheel = await readingFocus(page, '#open-notes', false);
  assert.deepEqual(states.afterWheel.panels, []);
  await axe(page, evidence, 'nonmodal-open', async audit => {
    const trigger = audit.locator('#open-contents');
    await trigger.waitFor();
    await tabTo(audit, trigger);
    await audit.keyboard.press('Enter');
    await audit.locator('#reading-contents:popover-open').waitFor();
  }, async audit => {
    await audit.keyboard.press('Escape');
    await audit.emulateMedia({ reducedMotion: 'reduce' });
    await audit.locator('#jump-benchmarks').click();
    await atSection(audit, 'benchmarks');
    controls.baseContrast = await tableContrast(audit);
    assert.ok(controls.baseContrast.cells.every(cell => cell.ratio >= 4.5));
  });
}

async function readingForced({ page, evidence, shot }) {
  evidence.forcedColorsActive = await page.evaluate(() => matchMedia('(forced-colors: active)').matches);
  if (!evidence.forcedColorsActive) return 'UNSUPPORTED';
  await tabTo(page, page.locator('#open-contents'));
  evidence.trigger = await readingFocus(page, '#open-contents');
  await page.keyboard.press('Enter');
  evidence.panel = await readingFocus(page, '#panel-jump');
  assert.ok(evidence.panel.focusRect.top > evidence.panel.bar.bottom);
  await shot('forced-panel');
  await page.keyboard.press('Escape');
  evidence.returned = await readingFocus(page, '#open-contents');
}

async function keyboardHover({ page, evidence }) {
  const { trigger, branch, item } = menuArgs(page);
  async function openExport() {
    await tabTo(page, trigger);
    await page.keyboard.press('ArrowDown');
    await focus(page, branch('export'));
    await page.keyboard.press('ArrowRight');
    await focus(page, item('Markdown'));
  }
  await openExport();
  const share = center(await box(branch('share')));
  await page.mouse.move(share.x, share.y);
  await page.waitForTimeout(240);
  evidence.hovered = await finalState(page);
  await page.keyboard.press('Enter');
  evidence.confirmed = await finalState(page);
  assert.match(evidence.hovered.focus, /Markdown/);
  assert.equal(evidence.confirmed.menu, 'Markdown selected.');
  await openExport();
  await page.mouse.click(share.x, share.y);
  await focus(page, item('Review link'));
  await page.keyboard.press('Enter');
  evidence.switched = await finalState(page);
  assert.equal(evidence.switched.menu, 'Review link selected.');
  await noPopup(page);
}

async function heldMenuSibling({ page, evidence }) {
  const { trigger, branch, submenu } = menuArgs(page);
  await trigger.click();
  const anchor = await box(branch('export'));
  const start = center(anchor);
  await page.mouse.move(start.x, start.y);
  await submenu('export').waitFor();
  const side = await submenu('export').getAttribute('data-side');
  const sibling = await box(branch('share'));
  const point = { x: Math.floor(side === 'right' ? anchor.x + anchor.width - 6 : anchor.x + 6), y: Math.floor(sibling.y + 9) };
  assert.equal(side, evidence.viewport.width === 320 ? 'left' : 'right');
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-branch]')?.id, point), 'branch-share');
  await page.mouse.move(point.x, point.y, { steps: 6 });
  const heldAt = await page.evaluate(() => performance.now());
  await page.waitForTimeout(185);
  evidence.early = await finalState(page);
  assert.equal(await submenu('export').count(), 1);
  assert.equal(await submenu('share').count(), 0);
  await page.waitForTimeout(465);
  evidence.expired = await finalState(page);
  evidence.held = await page.evaluate(time =>
    window.labEvents.filter(event => event.time > time && event.type === 'pointermove'), heldAt);
  assert.deepEqual(evidence.held, []);
  assert.equal(await submenu('export').count(), 0);
  assert.equal(await submenu('share').count(), 1, 'The already-hit sibling opens when protection expires');
}

async function menuFocusOwnership({ page, evidence }) {
  const { trigger, branch, submenu, item } = menuArgs(page);
  const moveTo = async (target, edge = false) => {
    const bounds = await box(target);
    const point = center(bounds);
    if (edge) point.x = bounds.x + 8;
    assert.equal(await target.evaluate((node, { x, y }) => node.contains(document.elementFromPoint(x, y)), point), true);
    await page.mouse.move(point.x, point.y);
  };
  const state = () => page.evaluate(() => ({
    focus: document.activeElement.id || document.activeElement.textContent.trim(),
    keyboard: document.activeElement.matches(':focus-visible'),
    branch: document.querySelector('[data-submenu][data-open]')?.dataset.submenu,
  }));
  if (evidence.input === 'mouse') {
    await trigger.click();
    await branch('export').click();
    await focus(page, item('Markdown'));
    evidence.before = await state();
    assert.deepEqual(evidence.before, { focus: 'Markdown', keyboard: false, branch: 'export' });
    await moveTo(branch('share'), true);
    await page.waitForTimeout(700);
    evidence.held = await state();
    assert.equal(evidence.held.branch, 'share');
    await item('Review link').click();
    assert.equal(await page.locator('#menu-result').textContent(), 'Review link selected.');
  } else {
    await tabTo(page, trigger);
    await page.keyboard.press('ArrowDown');
    await focus(page, branch('export'));
    await moveTo(branch('export'));
    await submenu('export').waitFor();
    evidence.before = await state();
    assert.deepEqual(evidence.before, { focus: 'branch-export', keyboard: true, branch: 'export' });
    await moveTo(branch('share'));
    await page.waitForTimeout(700);
    evidence.held = await state();
    assert.deepEqual(evidence.held, evidence.before);
    await page.keyboard.press('Enter');
    await focus(page, item('Markdown'));
    await page.keyboard.press('Escape');
    await focus(page, branch('export'));
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await focus(page, item('Review link'));
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#menu-result').textContent(), 'Review link selected.');
  }
  await focus(page, trigger);
  await noPopup(page);
}

async function cancelDisclosure({ page, evidence }) {
  const { more, pin, status } = notesArgs(page);
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => {
    for (const type of ['scroll', 'scrollend']) {
      document.addEventListener(type, event => {
        if (event.target === document) window.labEvents.push({ type, trusted: event.isTrusted, time: performance.now(), scrollY });
      }, { passive: true });
    }
  });
  const position = async () => {
    const { x, y } = center(await box(pin));
    return { x: Math.floor(x), y: Math.floor(y) };
  };
  const state = () => page.evaluate(() => ({ ...window.labNotesState(), y: scrollY }));
  async function drag() {
    const { x, y } = await position();
    const before = await state();
    const start = await page.evaluate(() => performance.now());
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await touch('touchStart', [{ x, y }]);
    for (const distance of [12, 30, 70, 120, 160, 190]) await touch('touchMove', [{ x, y: y - distance }]);
    await touch('touchEnd', []);
    await page.mouse.move(8, 8);
    await page.waitForFunction(scroll => scrollY > scroll + 100, before.y, { timeout: 1750 });
    const after = await state();
    const events = await page.evaluate(time => window.labEvents.filter(event => event.time >= time), start);
    (evidence.gestures ??= []).push({ before, after, events });
    assert.ok(events.some(event => event.type === 'pointercancel' && event.trusted && event.pointer === 'touch'));
    assert.equal(events.filter(event => event.type === 'click').length, 0);
    for (const [index, bounds] of after.boxes.entries()) {
      assert.equal(bounds.x, before.boxes[index].x);
      assert.equal(bounds.width, before.boxes[index].width);
      assert.equal(bounds.height, before.boxes[index].height);
      assert.ok(Math.abs(bounds.y + after.y - before.boxes[index].y - before.y) <= 1);
    }
    return after;
  }
  const returnToTop = async options => {
    await page.mouse.wheel(0, -600);
    const reached = await page.waitForFunction(() =>
      scrollY === 0 && { y: scrollY, time: performance.now() }, null, options);
    (evidence.returns ??= []).push(await reached.jsonValue());
    await reached.dispose();
  };
  const point = await position();
  await page.mouse.move(point.x, point.y);
  assert.equal((await state()).expanded, 'true');
  const canceled = await drag();
  assert.deepEqual([canceled.expanded, canceled.inert, canceled.hitsSecondary], ['false', true, false]);
  await returnToTop();
  await tabTo(page, more);
  if (await pin.isEnabled()) {
    await tab(page);
    await focus(page, pin);
    await tab(page, true);
    await focus(page, more);
  }
  await page.keyboard.press('Escape');
  await tab(page);
  assert.equal(await pin.evaluate(target => target === document.activeElement), false);
  await returnToTop({ timeout: 1750 });
  const explicitTap = center(await box(more));
  await page.touchscreen.tap(explicitTap.x, explicitTap.y);
  assert.equal((await state()).expanded, 'true');
  const explicit = await drag();
  assert.deepEqual([explicit.expanded, explicit.inert], ['true', false]);
  await returnToTop();
  if (await pin.isEnabled()) {
    const start = await page.evaluate(() => performance.now());
    await pin.tap();
    assert.equal(await status.textContent(), 'Notes pinned.');
    assert.equal(await pin.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(time => window.labEvents.filter(event =>
      event.time >= time && event.type === 'click' && event.trusted && event.target === 'Pin notes').length, start), 1);
  } else {
    assert.equal(await pin.getAttribute('aria-pressed'), 'false');
    assert.equal(await status.textContent(), 'Notes ready.');
  }
}

async function resizeReadingFocus({ page, evidence, shot }) {
  const wide = page.viewportSize();
  const narrow = { width: 320, height: wide.height };
  const steps = evidence.steps = {};
  async function resizeNav(viewport) {
    await page.setViewportSize(viewport);
    // Let the browser lay out and deliver its ResizeObserver notifications.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const measured = await readingFocus(page, '#jump-sources');
    const clip = await box(page.locator('.reading-nav ol'));
    (steps.nav ??= []).push({ viewport, measured, clip });
    assert.ok(measured.focusRect.left >= clip.x + 5 && measured.focusRect.right <= clip.x + clip.width - 5);
    assert.deepEqual([measured.scope, measured.y, measured.rootX], [steps.navBefore.scope, steps.navBefore.y, 0]);
  }
  await tabTo(page, page.locator('#jump-sources'));
  steps.navBefore = await readingFocus(page, '#jump-sources');
  await resizeNav(narrow);
  await shot('nav-320');
  await resizeNav({ width: 761, height: wide.height });
  await resizeNav({ width: 760, height: wide.height });
  await page.setViewportSize(wide);
  const headingFixture = new URL(page.url());
  headingFixture.searchParams.set('check', 'heading-resize');
  await page.goto(headingFixture.href);
  await page.locator('#open-contents').waitFor();
  await tabTo(page, page.locator('#jump-benchmarks'));
  await page.keyboard.press('Enter');
  steps.headingBefore = await readingFocus(page, '#benchmarks');
  await page.setViewportSize(narrow);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  steps.headingAfter = await readingState(page);
  await page.waitForFunction(() => document.getElementById('benchmarks').getBoundingClientRect().top >=
    document.querySelector('.reading-bar').getBoundingClientRect().bottom + 5, null, { timeout: 1250 });
  steps.headingAfter = await readingState(page);
  assert.equal(steps.headingAfter.focus, 'benchmarks');
  assert.equal(steps.headingAfter.focusHit, true);
  assert.equal(steps.headingAfter.focusVisible, true);
  assert.ok(steps.headingAfter.focusRect.top >= steps.headingAfter.bar.bottom + 5);
  assert.deepEqual([steps.headingAfter.scope, steps.headingAfter.rootX], [steps.headingBefore.scope, 0]);
  if (steps.headingAfter.scope !== 'root') assert.equal(steps.headingAfter.rootY, 0);
  await shot('heading-320');
  await tab(page);
  steps.next = await readingFocus(page, '#benchmark-jump');
}

async function resizeShortReadingFocus({ page, evidence, shot }) {
  const wide = page.viewportSize();
  const narrow = { width: 320, height: 390 };
  const entry = new URL(page.url());
  const steps = evidence.steps = {};
  async function enterSources(check) {
    await page.setViewportSize(wide);
    entry.searchParams.set('check', check);
    await page.goto(entry.href);
    await page.locator('#open-contents').waitFor();
    await tabTo(page, page.locator('#jump-sources'));
    await page.keyboard.press('Enter');
    const before = await readingFocus(page, '#sources');
    assert.equal(before.hash, '#sources');
    return before;
  }
  async function resize() {
    await page.setViewportSize(narrow);
    // Allow delivery of ResizeObserver and its scheduled correction.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const measured = await readingState(page);
    const clip = await page.evaluate(() => {
      const scroller = document.querySelector('[data-container]');
      const rect = scroller?.getBoundingClientRect();
      return {
        top: Math.max(0, rect?.top ?? 0),
        bottom: Math.min(innerHeight, rect ? rect.top + scroller.clientHeight : innerHeight),
        left: Math.max(0, rect?.left ?? 0),
        right: Math.min(innerWidth, rect ? rect.left + scroller.clientWidth : innerWidth),
      };
    });
    return { ...measured, clip };
  }
  function sameScope(before, after) {
    assert.equal(after.scope, before.scope);
    assert.equal(after.rootX, 0);
    if (after.scope !== 'root') assert.equal(after.rootY, 0);
  }

  steps.before = await enterSources('short-resize');
  steps.resized = await resize();
  const { focusRect, clip, bar } = steps.resized;
  sameScope(steps.before, steps.resized);
  assert.equal(steps.resized.hash, '#sources');
  assert.equal(steps.resized.focus, 'sources');
  assert.equal(steps.resized.focusVisible, true);
  assert.ok(focusRect.top >= Math.max(clip.top, bar.bottom + 5) && focusRect.bottom <= clip.bottom,
    'The focused heading is inside the visible scrollport and below the sticky bar');
  assert.ok(focusRect.left >= clip.left && focusRect.right <= clip.right);
  assert.equal(steps.resized.focusHit, true);
  await shot('short-heading');
  await tab(page);
  steps.next = await readingFocus(page, '#sources-jump');
  sameScope(steps.before, steps.next);

  steps.beforeWheel = await enterSources('short-resize-wheel');
  await page.mouse.move(160, 330);
  await page.mouse.wheel(0, -1800);
  await page.waitForFunction(() => (document.querySelector('[data-container]') ?? document.scrollingElement).scrollTop === 0);
  steps.afterWheel = await readingState(page);
  assert.equal(steps.afterWheel.focus, 'sources');
  assert.equal(steps.afterWheel.focusHit, false);
  assert.ok(await page.evaluate(() => window.labEvents.some(event => event.type === 'wheel' && event.trusted && event.deltaY < 0)));
  steps.afterWheelResize = await resize();
  sameScope(steps.afterWheel, steps.afterWheelResize);
  assert.deepEqual([steps.afterWheelResize.y, steps.afterWheelResize.focus], [0, 'sources']);

  await enterSources('short-resize-handoff');
  const notes = center(await box(page.locator('#open-notes')));
  await page.mouse.click(notes.x, notes.y);
  await page.keyboard.press('Escape');
  steps.handoff = await readingFocus(page, '#open-notes', false);
  steps.handoffResize = await resize();
  sameScope(steps.handoff, steps.handoffResize);
  assert.equal(steps.handoffResize.focus, 'open-notes');
  assert.equal(steps.handoffResize.focusHit, true);
}

async function readingNativeFallback({ page, evidence }, unavailable) {
  await page.addInitScript(dependency => {
    if (dependency === 'navigation') Object.defineProperty(window, 'navigation', { value: undefined });
    else Object.defineProperty(window, 'sessionStorage', {
      get() { throw new DOMException('Storage is unavailable', 'SecurityError'); },
    });
  }, unavailable);
  const url = new URL(page.url());
  url.searchParams.set('check', unavailable);
  await page.goto(url.href);
  await page.locator('#open-contents').waitFor();
  const steps = evidence.steps = {};
  const historyLength = await page.evaluate(() => history.length);
  await tabTo(page, page.locator('#jump-sources'));
  await page.keyboard.press('Enter');
  const samples = evidence.sectionSamples = { anchor: {}, forward: {}, reloaded: {} };
  await atSection(page, 'sources', samples.anchor);
  steps.anchor = await readingFocus(page, '#sources');
  await tab(page);
  steps.next = await readingFocus(page, '#sources-jump');
  await page.waitForFunction(() => window.labEvents.some(event =>
    event.type === 'hashchange' && event.trusted && event.hash === '#sources'), null, { timeout: 1250 });
  evidence.beforeReloadEvents = await page.evaluate(() => window.labEvents);
  assert.ok(evidence.beforeReloadEvents.some(event => event.type === 'hashchange' && event.trusted && event.hash === '#sources'));
  assert.equal(await page.evaluate(() => history.length), historyLength + 1);
  assert.equal(await page.evaluate(() => history.state), null);
  assert.equal(await page.evaluate(() => history.scrollRestoration), 'auto');
  await page.goBack();
  assert.equal(new URL(page.url()).hash, '');
  await page.goForward();
  steps.forward = await atSection(page, 'sources', samples.forward);
  evidence.beforeReloadEvents = await page.evaluate(() => window.labEvents);
  assert.equal(steps.forward.hash, '#sources');
  await page.reload();
  await page.locator('#open-contents').waitFor();
  steps.reloaded = await atSection(page, 'sources', samples.reloaded);
  assert.equal(steps.reloaded.hash, '#sources');
  for (const step of Object.values(steps)) {
    assert.equal(step.scope, steps.anchor.scope);
    if (step.scope !== 'root') assert.equal(step.rootY, 0);
  }
}

async function readingHistory({ page, evidence, shot }) {
  const steps = evidence.steps = {};
  const jump = page.locator('#jump-sources');
  const mover = async (delta, previous) => {
    await page.mouse.move(160, 500);
    await page.mouse.wheel(0, delta);
    await page.waitForFunction(([y, direction]) => {
      const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
      return (scroller.scrollTop - y) * direction > 0;
    }, [previous, delta]);
  };
  await tabTo(page, jump);
  steps.start = await readingFocus(page, '#jump-sources');
  await page.keyboard.press('Enter');
  steps.anchor = await readingFocus(page, '#sources');
  assert.equal(steps.anchor.hash, '#sources');
  await page.goBack();
  steps.back = await readingState(page);
  assert.deepEqual([steps.back.hash, steps.back.y, steps.back.focus, steps.back.focusHit], ['', steps.start.y, 'jump-sources', true]);
  await shot('history-back');
  await tab(page);
  steps.backTab = await readingFocus(page, '#overview-jump');
  await page.goForward();
  steps.forward = await readingFocus(page, '#sources');
  assert.equal(steps.forward.y, steps.anchor.y);
  await tab(page);
  steps.forwardTab = await readingFocus(page, '#sources-jump');
  await mover(-65, steps.anchor.y);
  steps.scrolled = await readingState(page);
  await page.goBack();
  await readingFocus(page, '#overview-jump');
  await mover(65, steps.start.y);
  steps.plainScrolled = await readingState(page);

  const notes = center(await box(page.locator('#open-notes')));
  await page.mouse.click(notes.x, notes.y);
  await page.keyboard.press('Escape');
  await focus(page, page.locator('#open-notes'));
  await page.goForward();
  steps.external = await readingFocus(page, '#open-notes', false);
  assert.equal(steps.external.y, steps.scrolled.y, 'Restores the user-scrolled anchor entry');
  await page.goBack();
  steps.restored = await readingFocus(page, '#open-notes', false);
  assert.equal(steps.restored.y, steps.plainScrolled.y, 'Restores the user-scrolled plain entry');
  assert.equal(steps.restored.hash, '');
}

async function readingReload({ page, evidence, shot }) {
  const steps = evidence.steps = {};
  const jump = page.locator('#jump-sources');
  await tabTo(page, jump);
  steps.plain = await readingFocus(page, '#jump-sources');
  const historyLength = await page.evaluate(() => history.length);
  await page.evaluate(() => window.addEventListener('pagehide', event => {
    sessionStorage.setItem('test-reading-pagehide', JSON.stringify({
      trusted: event.isTrusted, entry: JSON.parse(sessionStorage.getItem('ts-reading:' + navigation.currentEntry?.key)),
    }));
  }, { once: true }));
  await page.keyboard.press('Enter');
  steps.fragment = await readingFocus(page, '#sources');
  await page.waitForTimeout(100);
  evidence.beforeReloadEvents = await page.evaluate(() => window.labEvents);
  await page.reload();
  await page.locator('#open-contents').waitFor();
  await page.waitForTimeout(200);
  steps.reloaded = await readingState(page);
  evidence.pagehide = await page.evaluate(() => JSON.parse(sessionStorage.getItem('test-reading-pagehide')));
  await page.goBack();
  await page.waitForTimeout(200);
  steps.back = await readingState(page);
  await tab(page);
  steps.backTab = await readingState(page);
  await page.goForward();
  await page.waitForTimeout(200);
  steps.forward = await readingState(page);
  await tab(page);
  steps.forwardTab = await readingState(page);
  assert.deepEqual([steps.reloaded.hash, steps.reloaded.y, steps.reloaded.focus, steps.reloaded.focusHit],
    ['#sources', steps.fragment.y, 'sources', true]);
  assert.deepEqual([steps.back.hash, steps.back.y, steps.back.focus, steps.back.focusHit], ['', steps.plain.y, 'jump-sources', true]);
  assert.equal(steps.backTab.focus, 'overview-jump');
  assert.deepEqual([steps.forward.hash, steps.forward.y, steps.forward.focus, steps.forward.focusHit], ['#sources', steps.fragment.y, 'sources', true]);
  assert.equal(steps.forwardTab.focus, 'sources-jump');
  assert.equal(steps.reloaded.scope, steps.fragment.scope);
  assert.equal(await page.evaluate(() => history.length), historyLength + 1);
  assert.equal(await page.evaluate(() => history.scrollRestoration), 'auto');
  assert.equal(await page.evaluate(() => history.state), null);
  assert.ok(evidence.beforeReloadEvents.some(event => event.type === 'hashchange' && event.trusted && event.hash === '#sources'));
  assert.equal(evidence.pagehide.trusted, true);
  assert.deepEqual([evidence.pagehide.entry.y, evidence.pagehide.entry.focusId], [steps.fragment.y, 'sources']);
  await shot('forward-tab');
  await page.mouse.move(160, 500);
  await page.mouse.wheel(0, -65);
  await page.waitForFunction(y => (document.querySelector('[data-container]') ?? document.scrollingElement).scrollTop < y,
    steps.forward.y, { timeout: 1250 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  steps.adjusted = await readingState(page);
  evidence.beforeReloadEvents.push(...await page.evaluate(() => window.labEvents));
  await page.reload();
  await page.locator('#open-contents').waitFor();
  evidence.adjustedSaved = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ts-reading:' + navigation.currentEntry?.key)));
  await page.waitForFunction(y => (document.querySelector('[data-container]') ?? document.scrollingElement).scrollTop === y,
    steps.adjusted.y, { timeout: 1250 });
  steps.adjustedReload = await readingFocus(page, '#sources-jump', false);
  assert.equal(steps.adjustedReload.y, steps.adjusted.y);
}

async function readingPendingReload({ page, evidence }) {
  const steps = evidence.steps = {};
  const jump = page.locator('#jump-sources');
  await tabTo(page, jump);
  steps.plain = await readingFocus(page, '#jump-sources');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.hash === '#sources');
  steps.pending = await readingState(page);
  assert.ok(steps.pending.y < steps.pending.max - 100, 'Reload starts before the anchor settles');
  evidence.beforeReloadEvents = await page.evaluate(() => window.labEvents);
  await page.reload();
  await page.locator('#open-contents').waitFor();
  await atSection(page, 'sources');
  steps.reloaded = await readingFocus(page, '#sources', false);
  assert.equal(steps.reloaded.y, steps.reloaded.max);

  await page.goBack();
  steps.back = await readingFocus(page, '#jump-sources', false);
  assert.deepEqual([steps.back.hash, steps.back.y], ['', steps.plain.y]);
  await tab(page);
  steps.backTab = await readingFocus(page, '#overview-jump');
  await page.goForward();
  steps.forward = await readingFocus(page, '#sources', false);
  assert.deepEqual([steps.forward.hash, steps.forward.y], ['#sources', steps.reloaded.y]);
  await tab(page);
  steps.forwardTab = await readingFocus(page, '#sources-jump');

  await page.goBack();
  await readingFocus(page, '#overview-jump', false);
  await tab(page, true);
  await focus(page, jump);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => {
    const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
    return scroller.scrollTop > 100 && scroller.scrollTop < 800;
  }, null, { timeout: 1250 });
  await page.mouse.move(160, 400);
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(650);
  steps.interrupted = await readingState(page);
  assert.equal(steps.interrupted.hash, '#sources');
  assert.ok(steps.interrupted.max - steps.interrupted.y > 150);
  evidence.beforeReloadEvents.push(...await page.evaluate(() => window.labEvents));
  assert.ok(evidence.beforeReloadEvents.some(event => event.type === 'wheel' && event.trusted && event.deltaY < 0));
  await page.reload();
  await page.locator('#open-contents').waitFor();
  evidence.interruptedEntry = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ts-reading:' + navigation.currentEntry?.key)));
  await page.waitForFunction(y => Math.abs((document.querySelector('[data-container]') ?? document.scrollingElement).scrollTop - y) <= 1,
    steps.interrupted.y, { timeout: 1750 });
  steps.interruptedReload = await readingFocus(page, '#jump-' + steps.interrupted.current[0].slice(1), false);
  assert.equal(steps.interruptedReload.hash, '#sources');
  assert.equal(evidence.interruptedEntry.pendingAnchor, undefined);
}



function replayLateReadingScroll({ savedY, anchorY, needsAck }) {
  if (sessionStorage.getItem('test-reading-replay') !== 'arm') return;
  sessionStorage.removeItem('test-reading-replay');
  const replay = window.testReadingReplay = { events: [] };
  window.addEventListener('pageshow', () => { replay.pageshow = performance.now(); }, { once: true });
  const scrollport = () => document.querySelector('[data-container]') ?? document.scrollingElement;
  let acknowledged = !needsAck;
  function scheduleReplay() {
    if (replay.scheduled || !acknowledged || document.activeElement?.id !== 'sources-jump' ||
        scrollport()?.scrollTop !== savedY) return;
    replay.scheduled = true;
    replay.scheduledAt = performance.now();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const scroller = scrollport();
      replay.before = replay.events.length;
      replay.input = { y: scroller.scrollTop, focus: document.activeElement.id, time: performance.now() };
      scroller.scrollTo({ top: anchorY, behavior: 'instant' });
      replay.y = scroller.scrollTop;
    }));
  }
  for (const type of ['scroll', 'scrollend']) {
    window.addEventListener(type, event => {
      const scroller = scrollport();
      if (event.target !== scroller && event.target !== document) return;
      const y = scroller.scrollTop;
      replay.events.push({ type, y, trusted: event.isTrusted, time: performance.now() });
      if (event.isTrusted && type === 'scrollend' && y === savedY) acknowledged = true;
      scheduleReplay();
    }, true);
  }
  // Focus can arrive after scrollend when React binds. Gecko can also retain the root offset.
  document.addEventListener('focusin', scheduleReplay);
}

async function readingRestoreRace({ page, evidence }, race) {
  const steps = evidence.steps = {};
  const frameSamples = () => page.evaluate(async () => {
    const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
    const samples = [];
    for (let frame = 0; frame < 8; frame++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      samples.push([scroller.scrollTop, document.activeElement.id]);
    }
    return samples;
  });
  const wheel = async (delta, y) => {
    await page.mouse.move(160, 500);
    await page.mouse.wheel(0, delta);
    await page.waitForFunction(top => (document.querySelector('[data-container]') ??
      document.scrollingElement).scrollTop === top, y, { timeout: 1250 });
  };
  if (race === 'stale-sample') await page.evaluate(() => {
    const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
    const suppressed = [];
    window.addEventListener('scroll', event => {
      if (location.hash === '#sources' && (event.target === scroller || event.target === document)) {
        suppressed.push({ y: scroller.scrollTop, trusted: event.isTrusted });
        event.stopImmediatePropagation();
      }
    }, true);
    window.addEventListener('pagehide', event => {
      const entry = JSON.parse(sessionStorage.getItem('ts-reading:' + navigation.currentEntry.key));
      sessionStorage.setItem('test-reading-stale-sample', JSON.stringify({ entry, suppressed, trusted: event.isTrusted }));
    }, { once: true });
  });

  await tabTo(page, page.locator('#jump-sources'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => {
    const scroller = document.querySelector('[data-container]') ?? document.scrollingElement;
    return scroller.scrollTop === scroller.scrollHeight - scroller.clientHeight &&
      window.labEvents.some(event => event.type === 'hashchange' && event.trusted && event.hash === '#sources');
  }, null, { timeout: 1250 });
  steps.anchor = await readingFocus(page, '#sources');
  if (race === 'stale-sample') {
    evidence.beforeReloadEvents = await page.evaluate(() => window.labEvents);
    await page.reload();
    await page.locator('#open-contents').waitFor();
    evidence.pagehide = await page.evaluate(() => JSON.parse(sessionStorage.getItem('test-reading-stale-sample')));
    evidence.frames = await frameSamples();
    steps.reloaded = await readingState(page);
    assert.ok(evidence.pagehide.trusted);
    assert.deepEqual([evidence.pagehide.entry.y, evidence.pagehide.entry.focusId], [steps.anchor.y, 'sources']);
    assert.deepEqual([steps.reloaded.y, steps.reloaded.focus, steps.reloaded.focusHit], [steps.anchor.y, 'sources', true]);
    await tab(page);
    steps.next = await readingFocus(page, '#sources-jump');
    return;
  }

  if (race === 'late-focus') {
    await page.goBack();
    steps.back = await readingFocus(page, '#jump-sources');
    await page.goForward();
    steps.forward = await readingFocus(page, '#sources');
    await page.evaluate(() => {
      document.getElementById('sources-jump').addEventListener('focusin', () => requestAnimationFrame(() => {
        document.getElementById('sources').focus({ preventScroll: true });
        window.testReadingReplay = { y: document.activeElement.id, time: performance.now() };
      }), { once: true });
    });
  }
  await tab(page);
  steps.tab = await readingFocus(page, '#sources-jump');
  if (race === 'late-scroll') {
    await wheel(-65, steps.anchor.y - 65);
    steps.adjusted = await readingState(page);
    evidence.beforeReloadEvents = await page.evaluate(() => window.labEvents);
    const needsAck = page.context().browser().browserType().name() !== 'firefox' || steps.adjusted.scope !== 'root';
    await page.addInitScript(replayLateReadingScroll, { savedY: steps.adjusted.y, anchorY: steps.anchor.y, needsAck });
    await page.evaluate(() => sessionStorage.setItem('test-reading-replay', 'arm'));
    await page.reload();
    await page.locator('#open-contents').waitFor();
    evidence.adjustedSaved = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ts-reading:' + navigation.currentEntry.key)));
    assert.deepEqual([evidence.adjustedSaved.y, evidence.adjustedSaved.focusId], [steps.adjusted.y, 'sources-jump']);
    await page.waitForFunction(() => window.testReadingReplay?.y !== undefined, null, { timeout: 1250 });
    evidence.replayed = await page.evaluate(() => window.testReadingReplay.y);
    assert.equal(evidence.replayed, steps.anchor.y);
  } else {
    await page.waitForFunction(() => window.testReadingReplay?.y !== undefined, null, { timeout: 1250 });
    evidence.replayed = await page.evaluate(() => window.testReadingReplay.y);
    assert.equal(evidence.replayed, 'sources');
  }

  evidence.frames = await frameSamples();
  if (race === 'late-scroll') {
    evidence.replay = await page.evaluate(() => window.testReadingReplay);
    const { before, events, input } = evidence.replay;
    assert.deepEqual([input.y, input.focus], [steps.adjusted.y, 'sources-jump']);
    assert.ok(events.slice(before).some(event => event.trusted && event.type === 'scroll' && event.y === steps.anchor.y));
  }

  steps.settled = await readingState(page);
  const expectedY = steps.adjusted?.y ?? steps.forward.y;
  assert.deepEqual([steps.settled.y, steps.settled.focus, steps.settled.focusHit], [expectedY, 'sources-jump', true]);
  assert.ok(evidence.frames.slice(-3).every(([y, focus]) => y === expectedY && focus === 'sources-jump'));
  await page.evaluate(() => {
    const follower = Object.assign(document.createElement('a'), { id: 'tab-follower', href: '#overview', textContent: 'Next test link' });
    document.getElementById('sources-jump').after(' ', follower);
  });
  await tab(page);
  steps.next = await readingFocus(page, '#tab-follower', false);
  await wheel(-1800, 0);
  steps.userTop = await readingState(page);
  const beforeUserReload = await page.evaluate(() => window.labEvents);
  assert.ok(beforeUserReload.some(event => event.type === 'wheel' && event.trusted && event.deltaY === -1800));
  evidence.beforeReloadEvents = (evidence.beforeReloadEvents ?? []).concat(beforeUserReload);
  await page.reload();
  await page.locator('#open-contents').waitFor();
  evidence.userSaved = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ts-reading:' + navigation.currentEntry.key)));
  evidence.afterUserReload = await frameSamples();
  steps.userReload = await readingState(page);
  assert.deepEqual([steps.userReload.y, steps.userReload.hash, steps.userReload.focusHit], [0, '#sources', true]);
}

const scenarios = [
  ...revealScenarios(normal, compact),
  ...panelScenarios(normal, mobile, compact),
  ...contextScenarios(normal, mobile, compact),
  ...chartScenarios(normal, mobile, compact),
  { name: 'scroll-motion', viewport: normal, theme: 'night', reading: true, run: scrollMotion, input: 'mouse', reducedMotion: 'no-preference' },
  { name: 'scroll-reduced', viewport: compact, theme: 'day', reading: true, fragment: '#benchmarks', run: scrollReduced, input: 'keyboard' },
  { name: 'scroll-touch', viewport: mobile, theme: 'day', reading: true, extra: 'scope=container', run: scrollTouch, hasTouch: true, input: 'touch' },
  { name: 'scroll-horizontal', viewport: compact, theme: 'night', reading: true, fragment: '#benchmarks', run: horizontalKeys, input: 'keyboard' },
  { name: 'panel-night', viewport: normal, theme: 'night', reading: true, run: panelFocus, input: 'keyboard', reducedMotion: 'no-preference' },
  { name: 'panel-day', viewport: compact, theme: 'day', reading: true, run: panelFocus, input: 'keyboard' },
  { name: 'scroll-forced', viewport: compact, theme: 'day', reading: true, run: readingForced, input: 'keyboard', forcedColors: 'active' },
  ...['root', 'container'].flatMap(scope => {
    const extra = 'scope=' + scope;
    return [
      { name: 'pr04-resize-' + scope, viewport: { width: 900, height: 700 }, theme: 'day', extra, reading: true, run: resizeReadingFocus, input: 'keyboard' },
      ...['navigation', 'storage'].map(unavailable => ({
        name: 'a18-05-no-' + unavailable + '-' + scope, viewport: normal, theme: 'day', extra,
        reading: true, reducedMotion: 'no-preference', run: params => readingNativeFallback(params, unavailable), input: 'keyboard',
      })),
      { name: 'a18-07-short-resize-' + scope, viewport: { width: 900, height: 700 }, theme: 'day', extra,
        reading: true, run: resizeShortReadingFocus, input: 'keyboard' },
      { name: 'pr05-history-' + scope, viewport: compact, theme: 'day', extra, reading: true, run: readingHistory, input: 'keyboard' },
      { name: 'pr05-reload-' + scope, viewport: compact, theme: scope === 'root' ? 'day' : 'night', extra, reading: true, run: readingReload, input: 'keyboard' },
      { name: 'pr05-pending-reload-' + scope, viewport: compact, theme: scope === 'root' ? 'day' : 'night', extra, reading: true,
        reducedMotion: 'no-preference', run: readingPendingReload, input: 'keyboard' },
      ...['stale-sample', 'late-scroll', 'late-focus'].map(race => ({
        name: 'pr05-' + race + '-' + scope, viewport: compact, theme: 'day', extra,
        reading: true, run: params => readingRestoreRace(params, race), input: 'keyboard',
      })),
    ];
  }),
  ...[false, true].flatMap(flipped => {
    const settings = { viewport: flipped ? compact : normal, theme: flipped ? 'day' : 'night', extra: flipped ? 'edge=end' : '' };
    return [
      { ...settings, name: 'pr01-hover-focus' + (flipped ? '-flipped' : ''), run: keyboardHover, input: 'keyboard' },
      { ...settings, name: 'pr02-held-sibling' + (flipped ? '-flipped' : ''), run: heldMenuSibling, input: 'mouse' },
    ];
  }),
  { name: 'pr01-mouse-ownership', viewport: normal, theme: 'night', run: menuFocusOwnership, input: 'mouse' },
  { name: 'pr01-keyboard-trigger', viewport: compact, theme: 'day', extra: 'edge=end', run: menuFocusOwnership, input: 'keyboard' },
  ...[false, true].map(disabled => ({
    name: 'pr03-touch-cancel' + (disabled ? '-disabled' : ''), viewport: { width: 1440, height: 500 },
    theme: disabled ? 'day' : 'night', extra: disabled ? 'disabled=1' : '', engine: 'chromium',
    exclusion: 'Touch drag cancellation requires Chromium CDP',
    hasTouch: true, input: 'touch', run: cancelDisclosure,
  })),
  { name: 'mouse-right', viewport: normal, theme: 'night', run: mouseMenu, input: 'mouse' },
  { name: 'mouse-flipped', viewport: compact, theme: 'day', extra: 'edge=end', run: mouseMenu, input: 'mouse' },
  { name: 'keyboard-menu', viewport: normal, theme: 'night', run: keyboardMenu, input: 'keyboard' },
  { name: 'disclosure-night', viewport: normal, theme: 'night', run: disclosure, input: 'keyboard' },
  { name: 'disclosure-day', viewport: compact, theme: 'day', run: disclosure, input: 'keyboard' },
  { name: 'mobile-touch', viewport: mobile, theme: 'day', run: touch, hasTouch: true, input: 'touch' },
  { name: 'mixed-touch', viewport: normal, theme: 'night', run: touch, hasTouch: true, input: 'touch' },
  { name: 'disabled', viewport: compact, theme: 'night', extra: 'disabled=1', run: disabled, input: 'mouse' },
  { name: 'motion', viewport: normal, theme: 'night', run: motion, input: 'keyboard', reducedMotion: 'no-preference' },
  { name: 'forced', viewport: normal, theme: 'day', run: forced, input: 'keyboard', forcedColors: 'active' },
];
function installObserver() {
  const events = [];
  const transitions = [];
  const identify = element => element?.getAttribute?.('id') || element?.getAttribute?.('data-branch') ||
    element?.textContent?.trim().slice(0, 60) || element?.nodeName;
  for (const kind of ['pointerenter', 'pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'click', 'keydown', 'focusin', 'focusout', 'wheel']) {
    document.addEventListener(kind, event => {
      if (kind === 'pointerenter' && event.target.id !== 'notes') return;
      events.push({ type: event.type, trusted: event.isTrusted, time: performance.now(), pointer: event.pointerType ?? null,
        key: event.key ?? null, altKey: event.altKey ?? null, shiftKey: event.shiftKey ?? null,
        x: event.clientX ?? null, y: event.clientY ?? null, deltaX: event.deltaX ?? null, deltaY: event.deltaY ?? null, target: identify(event.target),
        related: identify(event.relatedTarget), focus: identify(document.activeElement),
        openMenus: [...document.querySelectorAll('[role=menu][data-open]')].map(menu => menu.id),
        moreExpanded: document.querySelector('[aria-controls="notes-secondary"]')?.getAttribute('aria-expanded') });
    }, true);
  }
  window.labEvents = events;
  if (/\/(?:scroll|stress|reveal)\.html$/.test(location.pathname)) {
    for (const kind of ['popstate', 'hashchange']) {
      window.addEventListener(kind, event => {
        events.push({ type: kind, trusted: event.isTrusted, time: performance.now(), hash: location.hash,
          focus: document.activeElement?.id || document.activeElement?.nodeName, y: scrollY });
      });
    }
  }
  window.labNotesState = () => {
    const row = document.getElementById('notes');
    const [primary, more, secondary] = row.children;
    const pin = secondary.firstElementChild;
    const boxes = [row, primary, more, pin, document.getElementById('notes-status')]
      .map(element => element.getBoundingClientRect().toJSON());
    const { x, y, width, height } = boxes[3];
    return {
      time: performance.now(), scrollY, expanded: more.getAttribute('aria-expanded'), inert: secondary.inert,
      hitsSecondary: secondary.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
      focus: identify(document.activeElement), boxes,
    };
  };
  new MutationObserver(records => {
    if (records.some(({ target, oldValue }) => target.getAttribute('aria-controls') === 'notes-secondary' &&
      oldValue !== target.getAttribute('aria-expanded'))) {
      transitions.push(window.labNotesState());
    }
  }).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['aria-expanded'] });
  window.labNotesTransitions = transitions;
}
function finalState(page) {
  return page.evaluate(() => ({
    focus: document.activeElement?.outerHTML.slice(0, 500),
    menu: document.getElementById('menu-result')?.textContent,
    notes: document.getElementById('notes-status')?.textContent,
    expanded: [...document.querySelectorAll('[aria-expanded]')].map(element => [element.textContent.trim(), element.getAttribute('aria-expanded')]),
  }));
}

async function runCase(browser, engine, adapter, scenario, origin) {
  const startedUTC = new Date().toISOString();
  const { name, viewport, theme, extra, hasTouch, input, run, reducedMotion = 'reduce', forcedColors, reading, fragment = '', reveal, panel, context: graph, chart, noScript } = scenario;
  const isMobile = (name === 'mobile-touch' || name === 'scroll-touch' || name === 'drawer-touch') && engine !== 'firefox';
  const javaScriptEnabled = reveal !== 'no-script' && !noScript;
  const context = await browser.newContext({ viewport, hasTouch, isMobile, reducedMotion, forcedColors, javaScriptEnabled });
  const basename = `${engine}-${adapter}-${name}`;
  const evidence = { engine, adapter, name, startedUTC, viewport, theme, input, reducedMotion, isMobile, hasTouch: !!hasTouch,
    browserVersion: browser.version(), executable: engines[engine].executablePath(), axChecks: {}, errors: [], screenshots: [], screenshotHashes: {} };
  const external = [];
  const failedScripts = [];
  const stagedInput = reveal?.startsWith('early-') || ['leave', 'occluded', 'reduce'].includes(reveal);
  const delayedEntry = stagedInput ? Promise.withResolvers() : null;
  if (reveal) Object.assign(evidence, { revealMode: reveal, javaScriptEnabled, failedScripts });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) {
      if (request.resourceType() === 'script' && /\/assets\/scroll-entry-[^/]+\.js$/.test(url.pathname)) {
        if (reveal === 'script-failure') {
          failedScripts.push(url.pathname);
          return route.fulfill({ contentType: 'text/javascript', body: 'throw new Error(' + JSON.stringify(scriptFailure) + ');' });
        }
        if (delayedEntry) {
          evidence.delayedEntry = url.pathname;
          await delayedEntry.promise;
        }
      }
      return route.continue();
    }
    external.push(route.request().url());
    return route.abort();
  });
  await context.addInitScript(installObserver);
  if (graph && javaScriptEnabled) await context.addInitScript(observeContext);
  if (panel) {
    evidence.steps = {};
    evidence.accessibility = {};
    await context.addInitScript(observePanel);
  }
  if (reveal && javaScriptEnabled) await context.addInitScript({ content: revealProbe(reveal) });
  const page = await context.newPage();
  page.on('pageerror', error => evidence.errors.push(String(error)));
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type())) evidence.errors.push(message.text());
  });
  async function shot(label, target = page) {
    const file = `${basename}-${label}.png`;
    assert.ok(!Object.hasOwn(evidence.screenshotHashes, file), 'Duplicate screenshot: ' + label);
    const bytes = await target.screenshot({ path: join(output, file), fullPage: !!chart });
    evidence.screenshotHashes[file] = hash('sha256', bytes);
    evidence.screenshots.push(file);
  }
  try {
    const path = `/${reveal ? 'reveal' : reading ? 'scroll' : panel ? 'panel' : graph ? 'context' : chart ? 'chart' : 'index'}.html?adapter=${adapter}&theme=${theme}${extra ? '&' + extra : ''}${fragment}`;
    const response = await page.goto(origin + path, { waitUntil: delayedEntry ? 'commit' : reveal ? 'domcontentloaded' : 'load' });
    if (delayedEntry) {
      const interrupt = await prepareReveal(page, evidence);
      assert.ok(evidence.delayedEntry);
      if (interrupt) await interrupt(delayedEntry.resolve);
      else delayedEntry.resolve();
      await page.waitForLoadState('domcontentloaded');
    }
    evidence.route = path;
    evidence.url = origin + path;
    assert.equal(response.status(), 200);
    assert.equal(await page.title(), reading ? 'Scroll & Focus · Interaction Lab' : panel ? 'Reading Panel · Interaction Lab' : graph ? 'Focus and Context · Interaction Lab' : chart ? 'Interactive Data Visualization · Interaction Lab' : 'Interaction Lab · Tight Surface');
    const fallback = !javaScriptEnabled || reveal === 'script-failure';
    const contents = page.getByRole('button', { name: reading ? 'Contents' : panel ? 'Notes' : graph ? 'Pin request review' : chart ? 'Local · 20 requests' : 'Open notes', exact: !!(panel || graph || chart) });
    await contents.waitFor({ state: fallback ? 'hidden' : 'visible' });
    assert.equal(await page.locator('h1').textContent(), reading ? 'Scroll and focus' : panel ? 'Reading panel' : graph ? 'Focus and context' : chart ? 'Interactive data visualization' : 'Interaction Lab');
    evidence.capabilities = await page.evaluate(() => ({
      width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      media: Object.fromEntries(['pointer: coarse', 'pointer: fine', 'any-pointer: coarse', 'any-pointer: fine', 'any-hover: hover']
        .map(query => [query, matchMedia(`(${query})`).matches])),
      maxTouchPoints: navigator.maxTouchPoints,
    }));
    assert.equal(evidence.capabilities.scrollWidth, viewport.width);
    evidence.inputPath = noScript && chart ? 'Static page with JavaScript disabled' :
      input === 'touch' ? 'Playwright touchscreen tap via browser device simulation' :
        'Playwright mouse or keyboard via browser automation protocol';
    if (name.startsWith('pr03-')) evidence.inputPath = 'Chromium CDP touch drag and Playwright touch, mouse and keyboard';
    if (chart && hasTouch) evidence.inputPath += ' and Playwright touchscreen tap via browser device simulation';
    const result = await run({ page, evidence, shot, tab: backwards => tab(page, backwards),
      tabTo: target => tabTo(page, target), audit: (...args) => axe(page, evidence, ...args) });
    ({ events: evidence.events, transitions: evidence.disclosureTransitions } =
      await page.evaluate(() => ({ events: window.labEvents ?? [], transitions: window.labNotesTransitions ?? [] })));
    if (evidence.disclosureTransitions.length) {
      const documentBoxes = ({ boxes, scrollY }) => boxes.map(({ x, y, width, height }) => [x, y + scrollY, width, height]);
      const boxes = documentBoxes(evidence.disclosureTransitions[0]);
      for (const state of evidence.disclosureTransitions) {
        assert.deepEqual(documentBoxes(state), boxes);
        assert.equal(state.hitsSecondary, state.expanded === 'true');
        assert.equal(state.inert, state.expanded === 'false');
      }
    }
    if (reveal && javaScriptEnabled) {
      evidence.revealTrace = await page.evaluate(() => window.revealTrace);
      const starts = evidence.revealTrace.lifecycle.filter(event => event.type === 'animationstart');
      const plays = ['natural', 'leave', 'occluded', 'reduce', 'golden'].includes(reveal);
      assert.equal(starts.length, Number(plays), 'One eligible entrance, with no replay on preference change or return');
      if (reveal.startsWith('early-') || reveal === 'pending-resize') {
        assert.deepEqual(evidence.revealTrace.activations, []);
      }
      if (plays && reveal !== 'golden') {
        assert.equal(evidence.revealTrace.lifecycle.filter(event => event.type.startsWith('animation')).length, 2);
        assert.equal(evidence.revealTrace.observer.at(-1).type, 'drain');
      }
      if (['below-fold', 'pending-resize'].includes(reveal)) {
        assert.equal(evidence.revealTrace.observing, false);
        if (reveal === 'below-fold') {
          assert.ok(evidence.revealTrace.observer.every(event => !event.intersection?.some(entry => entry.intersects)));
        }
      } else if (!plays) assert.deepEqual(evidence.revealTrace.observer, []);
      if (['skip', 'leave', 'occluded', 'reduce', 'below-fold', 'early-wheel'].includes(reveal)) {
        const wheels = evidence.events.filter(event => event.type === 'wheel' && event.trusted);
        assert.ok(wheels.some(event => event.deltaY > 0));
        if (['skip', 'leave', 'occluded', 'reduce'].includes(reveal)) assert.ok(wheels.some(event => event.deltaY < 0));
      }
    }
    if (result !== 'UNSUPPORTED' && javaScriptEnabled && !scenario.legacy) {
      const trusted = [...(evidence.beforeReloadEvents ?? []), ...evidence.events].filter(event => event.trusted);
      assert.ok(trusted.some(event => input === 'keyboard' ? event.type === 'keydown' :
        event.type === 'pointerdown' && event.pointer === input), `Missing trusted ${input} input`);
      if (name === 'scroll-motion' || name === 'scroll-reduced') {
        assert.ok(trusted.some(event => event.type === 'wheel' && event.deltaY < 0));
      }
      if (name === 'mixed-touch') {
        assert.ok(trusted.some(event => event.type === 'pointermove' && event.pointer === 'mouse'));
      }
    }
    assert.deepEqual(external, [], 'Lab must run from local assets');
    if (reveal === 'script-failure') {
      assert.ok(failedScripts.length > 0);
      assert.deepEqual(evidence.errors, [`Error: ${scriptFailure}`]);
    } else assert.deepEqual(evidence.errors, []);
    evidence.functionalStatus = result ?? 'PASS';
    if (evidence.functionalStatus === 'PASS') evidence.completion = basename;
    const axStatus = Object.values(evidence.axChecks).map(check => check.status);
    evidence.status = axStatus.includes('ERROR') ? 'ERROR' : axStatus.includes('FAIL') ? 'FAIL' : evidence.functionalStatus;
  } catch (error) {
    evidence.status = 'FAIL';
    evidence.functionalStatus = 'FAIL';
    evidence.failure = error.stack;
    evidence.events = await page.evaluate(() => window.labEvents).catch(() => []);
    if (reading) evidence.beforeFailureCapture = await readingState(page).catch(() => null);
    if (reveal && javaScriptEnabled) evidence.revealTrace = await page.evaluate(() => window.revealTrace).catch(() => null);
    evidence.disclosureTransitions ??= await page.evaluate(() => window.labNotesTransitions).catch(() => []);
    await shot('failure').catch(() => {});
  } finally {
    delayedEntry?.resolve();
    if (graph && javaScriptEnabled) evidence.graphTrace = await page.evaluate(() => window.contextTrace).catch(() => null);
    if (panel) {
      evidence.drawer = await page.evaluate(() => window.drawerProbe.traces).catch(() => null);
      evidence.final = await page.evaluate(() => window.drawerProbe.state()).catch(() => null);
    }
    evidence.final ??= await (reading ? readingState(page) : finalState(page)).catch(() => null);
    await context.close();
  }
  evidence.finishedUTC = new Date().toISOString();
  const raw = `${basename}.json`;
  await writeFile(join(output, raw), JSON.stringify(evidence, null, 2) + '\n');
  const axeFindings = Object.values(evidence.axChecks).flatMap(check => check.violations?.map(rule => rule.id) ?? []);
  console.log(`${evidence.status} ${basename}${evidence.failure ? ': ' + evidence.failure.split('\n')[0] : ''}
${axeFindings.length ? '  axe: ' + axeFindings.join(', ') : ''}`.trimEnd());
  return { engine, adapter, name, browserVersion: evidence.browserVersion, status: evidence.status,
    functionalStatus: evidence.functionalStatus, axeFindings, raw };
}

await mkdir(output, { recursive: true });
if ((await readdir(output)).length) {
  console.error(JSON.stringify({ errors: ['Use an empty evidence directory'], executed: 0, exitCode: 1 }));
  process.exit(1);
}
const { jobs, scope, expected, excluded, errors } = planCases(Object.keys(engines), adapters, scenarios, values);
const checkpoints = checkpointPlan(expected);
await writeFile(join(output, 'checkpoints.json'), JSON.stringify(checkpoints, null, 2) + '\n');
const engineErrors = [];
if (!errors.length) {
  const selected = [...new Set(jobs.map(job => job.engine))];
  const active = new Map();
  const server = await serveFixtures(dist);
  try {
    const executions = await Promise.allSettled(selected.map(async engine => {
      const browser = await engines[engine].launch();
      try {
        for (const job of jobs.filter(job => job.engine === engine)) {
          // Context creation or teardown can fail before the case writes its receipt.
          active.set(engine, { key: `${engine}-${job.adapter}-${job.name}`, startedUTC: new Date().toISOString() });
          results.push(await runCase(browser, engine, job.adapter, job.scenario, server.origin));
          active.delete(engine);
        }
      } finally {
        const interrupted = active.get(engine);
        if (interrupted) interrupted.finishedUTC = new Date().toISOString();
        await browser.close();
      }
    }));
    executions.forEach((result, index) => {
      if (result.status === 'rejected') {
        const engine = selected[index];
        engineErrors.push({ engine, ...active.get(engine), error: String(result.reason) });
      }
    });
  } finally {
    await server.close();
  }
  errors.push(...await verifyCases(expected, results, engineErrors, output));
}
const summary = {
  head: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}'), status: git('status', '--short'),
  system: { platform: platform(), release: release(), arch: arch(), node: process.version },
  playwright: require('playwright/package.json').version, axe: require('axe-core/package.json').version,
  command: process.argv, scope, expected, excluded, checkpoints, executed: results.length,
  actual: results.map(({ engine, adapter, name }) => `${engine}-${adapter}-${name}`),
  exitCode: errors.length ? 1 : 0, errors, results, engineErrors,
};
await writeFile(join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
if (errors.length) console.error(errors.join('\n'));
console.log(`${scope} ${errors.length ? 'REJECTED' : 'PASS'}: ${results.length}/${expected.length} executed`);
process.exitCode = summary.exitCode;
