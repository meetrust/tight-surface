import { readFile } from 'node:fs/promises';

const visibility = new URL('../content/browser/visibility.js', import.meta.url);
const browserMeasurements = new URL('./measurement-browser.js', import.meta.url);
const source = (await Promise.all([visibility, browserMeasurements].map(url => readFile(url, 'utf8')))).join('\n');
const measure = new Function('input', `
  ${source}
  const roots = document.querySelectorAll(input.selector);
  if (roots.length !== 1) return outcome(roots.length ? 'ERROR' : 'NOT_TESTED',
    roots.length ? 'Operation selector is ambiguous' : 'Operation is absent from the current state',
    { operationCount: 1 }, { selector: input.selector, operationCount: roots.length });
  return measurement(input.action, roots[0], input.options);
`);

const profileHeight = { compact: 26, regular: 36, touch: 36, copy: 28, resource: 48 };
const toggleFamilies = ['checkbox', 'radio', 'switch'];
const families = [
  'button', 'icon-button', 'input', 'textarea', 'native-select', 'select-trigger', 'checkbox',
  'radio', 'switch', 'segmented', 'tab', 'search', 'filter',
];
const boxOptions = ['visual', 'shell', 'hit'];
const regionOptions = ['hit', 'inset', 'region', 'arrow'];
const keyboardOptions = ['tabSteps', 'tabKey'];

const optionFields = {
  'CTL-GEO-01': ['family', 'density', 'peers', 'reflow', ...boxOptions],
  'CTL-GEO-02': ['content', 'icons', 'minimumGap', ...boxOptions],
  'CTL-HIT-01': [...regionOptions, 'shape'],
  'CTL-HIT-02': ['visual', 'level', 'spacingScope', 'neighborSelector'],
  'CTL-HIT-03': ['input', 'point', 'outcome', 'stableGeometry', ...regionOptions],
  'CTL-SEL-01': ['arrow', 'minimumGap', ...boxOptions],
  'CTL-SEL-02': ['keys', 'value', ...keyboardOptions],
  'CTL-FOC-01': keyboardOptions,
  'CTL-FOC-02': [...keyboardOptions, 'verifyComponentPaint'],
  'CTL-FOC-03': ['neighbors', ...keyboardOptions],
};

export const measurementRuleIds = Object.keys(optionFields);

function result(status, reason, expected = {}, observed = {}) {
  return { status, reason, expected, observed };
}

const object = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const bounded = (value, limit) => Number.isFinite(value) && value >= 0 && value <= limit;
const selectors = value => Array.isArray(value) && value.length > 0 && value.every(nonempty) &&
  new Set(value).size === value.length;
const terminalProperty = value => typeof value === 'string' &&
  (/^(?:textContent|checked|value|selectedIndex|readOnly|disabled)$/.test(value) || /^(?:data|aria)-[a-z][a-z0-9-]*$/.test(value));

function exactKeys(value, fields) {
  return object(value) && Object.keys(value).every(key => fields.includes(key));
}

export function validateMeasurementOptions(ruleId, options) {
  if (!Object.hasOwn(optionFields, ruleId)) return `Unknown measurement rule ${ruleId}`;
  if (!exactKeys(options, optionFields[ruleId])) return `Unexpected options for ${ruleId}`;
  if (ruleId === 'CTL-GEO-01' && (!families.includes(options.family) || !Object.hasOwn(profileHeight, options.density))) {
    return 'Geometry requires a supported family and named Tight Surface density';
  }
  for (const key of ['content', 'visual', 'shell', 'hit', 'arrow', 'spacingScope', 'neighborSelector']) {
    if (options[key] !== undefined && !nonempty(options[key])) return `Invalid selector for ${key}`;
  }
  for (const key of ['peers', 'neighbors']) {
    if (options[key] !== undefined && !selectors(options[key])) return `Expected nonempty unique selectors for ${key}`;
  }
  if (options.reflow !== undefined && (!exactKeys(options.reflow, ['peer', 'arrangement', 'separator']) ||
      !nonempty(options.reflow.peer) || !['inline', 'stack'].includes(options.reflow.arrangement) ||
      (options.reflow.separator !== undefined && !nonempty(options.reflow.separator)))) return 'Invalid representative reflow declaration';
  if (options.icons !== undefined && (!Array.isArray(options.icons) || !options.icons.length ||
      options.icons.some(icon => !exactKeys(icon, ['selector', 'kind']) || !nonempty(icon.selector) ||
        !['decorative', 'action'].includes(icon.kind)) ||
      new Set(options.icons.map(icon => icon.selector)).size !== options.icons.length)) {
    return 'Icons need distinct selectors and an action or decorative classification';
  }
  for (const key of ['inset', 'minimumGap']) {
    if (options[key] !== undefined && !bounded(options[key], 1_000)) return `Invalid CSS pixel quantity for ${key}`;
  }
  if (options.shape !== undefined && !['rectangle', 'ellipse'].includes(options.shape)) return 'Unrecognized hit sample shape';
  if (options.shape === 'ellipse' && options.region && options.region !== 'full') return 'Elliptical sampling needs the full declared box';
  if (options.region !== undefined && !['full', 'main', 'arrow'].includes(options.region)) return 'Unrecognized hit region';
  if (['main', 'arrow'].includes(options.region) && !options.arrow) return 'Main and arrow regions need an arrow selector';
  if (options.level !== undefined && !['minimum', 'enhanced', 'touch'].includes(options.level)) return 'Unrecognized target-size policy';
  if (options.input !== undefined && !['mouse', 'touch'].includes(options.input)) return 'Unsupported trusted pointer input';
  if (options.point !== undefined && (!exactKeys(options.point, ['x', 'y']) ||
      !['x', 'y'].every(axis => bounded(options.point[axis], 1)))) return 'Point must have x/y fractions from 0 to 1';
  if (options.outcome !== undefined && (!exactKeys(options.outcome, ['selector', 'property', 'equals']) ||
      !nonempty(options.outcome.selector) || !terminalProperty(options.outcome.property) ||
      !['string', 'number', 'boolean'].includes(typeof options.outcome.equals))) return 'Invalid applicable input outcome';
  if (options.verifyComponentPaint !== undefined && typeof options.verifyComponentPaint !== 'boolean') return 'Invalid verifyComponentPaint flag';
  if (options.stableGeometry !== undefined && typeof options.stableGeometry !== 'boolean') return 'Invalid stableGeometry flag';
  if (options.tabKey !== undefined && !['Tab', 'Alt+Tab'].includes(options.tabKey)) return 'Unrecognized sequential focus key';
  if (options.tabSteps !== undefined && (!Number.isInteger(options.tabSteps) ||
      options.tabSteps < 1 || options.tabSteps > 30)) return 'Invalid Tab evidence budget';
  if (options.keys !== undefined && (!Array.isArray(options.keys) || !options.keys.length || options.keys.length > 8 ||
      !options.keys.every(key => typeof key === 'string' && (/^[a-z0-9]$/i.test(key) || ['ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', 'Escape'].includes(key))))) {
    return 'Invalid representative native-select keyboard sequence';
  }
  if (options.value !== undefined && typeof options.value !== 'string') return 'Native select outcome needs a string value';
  return null;
}

function trackControl(page, selector, options) {
  return (action, replacement = options) => page.evaluate(measure, { action, selector, options: replacement });
}

async function observePointer(page, valid, options, target) {
  const input = options.input ?? (target.environment?.input === 'touch' ? 'touch' : 'mouse');
  const pointer = { ...options, input };
  const expected = { input, region: options.region ?? 'full', terminal: options.outcome ?? null,
    stableGeometry: options.stableGeometry === true };
  const before = await valid('beginProbe', pointer);
  if (before.status) return before;
  if (before.select && !options.outcome) expected.terminal = 'Native Select receives focus after trusted activation';
  let probe;
  let early;
  try {
    if (before.inactive) {
      early = result('N/A', 'The declared operation is inactive', expected, { before });

    } else if (before.point.status === 'unobserved' || before.point.bounds.width <= 0 || before.point.bounds.height <= 0) {
      early = result('NOT_TESTED', 'The declared action coordinate is outside the visible measured region', expected, { before });
    } else {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const next = await valid('snapshot', pointer);
      if (next.status || next.point.status === 'unobserved' ||
          ['x', 'y'].some(axis => Math.abs(next.point[axis] - before.point[axis]) > 0.5)) {
        early = result('NOT_TESTED', 'The relative action point did not stay stable over two animation frames', expected, { before, next });
      } else if (input === 'touch') {
        try {
          await page.touchscreen.tap(next.point.x, next.point.y);
        } catch (error) {
          if (!String(error.message).includes('hasTouch')) throw error;
          early = result('UNSUPPORTED', 'The Playwright context rejects browser touch input', expected, { before, next });
        }
      } else {
        await page.mouse.click(next.point.x, next.point.y);
      }
    }
  } finally {
    probe = await valid('endProbe', pointer);
  }
  if (early) return early;
  const observed = { before, after: probe.snapshot, events: probe.events,
    nativeSystemMenu: before.select ? 'NOT_TESTED — the native picker surface is outside DOM observation' : null,
    boundary: 'Browser-generated Playwright input; physical device actuation is not observed' };
  const down = probe.events.find(event => event.type === 'pointerdown' && event.trusted && event.pointerType === input);
  if (!down) return result('NOT_TESTED', 'No browser-trusted pointerdown was observed for the requested modality', expected, observed);
  const eventBounds = probe.snapshot?.point?.bounds;
  const eventPoint = down.point;
  const aligned = eventPoint && eventBounds && Math.abs(eventPoint.x - before.point.x) <= 1 &&
    Math.abs(eventPoint.y - before.point.y) <= 1;
  if (options.stableGeometry && (!probe.snapshot?.focus?.box || !sameBox(before.focus.box, probe.snapshot.focus.box))) {
    return result('FAIL', 'The operation geometry moved across a declared stable input transition', expected, observed);
  }
  if (!aligned || (!down.owned && !down.forwarding)) {
    return result('FAIL', 'The browser input landed outside the intended point or on a different operation', expected, observed);
  }
  const triggered = probe.events.some(event => event.type === 'click' && event.trusted && event.owned);
  if (down.forwarding && !triggered) {
    return result('FAIL', 'The associated label received the pointer but no trusted click reached the operation', expected, observed);
  }
  if (options.outcome) {
    if (before.outcome === options.outcome.equals) {
      return result('NOT_TESTED', 'Applicable terminal state was already present before input', expected, observed);
    }
    if (!triggered || probe.snapshot.outcome !== options.outcome.equals) {
      return result('FAIL', 'The trusted operation did not produce its declared terminal state', expected, observed);
    }
    return result('PASS', 'A trusted pointer interaction reached the intended owner and applicable terminal state', expected, observed);
  }
  if (before.select) {
    if (before.focused) return result('NOT_TESTED', 'The Native Select was already focused before pointer input', expected, observed);
    const focused = probe.snapshot.focused && probe.events.some(event => event.type === 'focusin' && event.trusted && event.owned);
    if (!triggered || !focused) {
      return result('FAIL', 'Trusted input did not produce both a click on the native Select and a focus transition', expected, observed);
    }
    return result('PASS', down.forwarding ? 'The label forwarded a trusted click and the native Select received focus' :
      'Trusted pointer input reached the native Select and it received focus', expected, observed);
  }
  return result('NOT_TESTED', 'Pointerdown ownership was recorded; this operation needs a declared terminal observation', expected, observed);
}

async function tabTo(page, valid, options, start) {
  const phases = [];
  if (start.focused) return { phases, focused: false, alreadyFocused: true };
  for (let step = 0; step < (options.tabSteps ?? 15); step++) {
    await page.keyboard.press(options.tabKey ?? 'Tab');
    const current = await valid('snapshot');
    phases.push({ active: current.active, focused: current.focused, focusVisible: current.focus?.focusVisible, view: current.view });
    if (current.focused) return { phases, focused: true };
  }
  return { phases, focused: false };
}

const sameBox = (a, b) => ['left', 'top', 'right', 'bottom'].every(key => Math.abs(a[key] - b[key]) <= 0.5);

async function observeKeyboard(page, valid, options, ruleId, target) {
  const expected = { input: options.tabKey ?? 'Tab', operation: 'the declared current DOM control', tabSteps: options.tabSteps ?? 15 };
  const before = await valid('beginProbe');
  if (before.status) return before;
  const observed = { before };
  let evidence;
  try {
    evidence = await keyboardAction(page, valid, options, ruleId, target, expected, observed, before);
  } finally {
    const { events, snapshot } = await valid('endProbe');
    observed.events = events;
    observed.after = snapshot;
  }
  // The trusted native key event and subsequent focus transition must both exist.
  if (evidence.status === 'PASS' && !observed.events.some(event => event.type === 'keydown' && event.key === 'Tab' && event.trusted && event.altKey === (options.tabKey === 'Alt+Tab'))) {
    return result('NOT_TESTED', 'The browser did not report trusted Tab input', evidence.expected, observed);
  }
  if (evidence.status === 'PASS' && ruleId === 'CTL-SEL-02' &&
      !observed.events.some(event => event.trusted && event.owned && ['input', 'change'].includes(event.type))) {
    return result('NOT_TESTED', 'The native selected value changed without an observed trusted input or change event', evidence.expected, observed);
  }
  return evidence;
}

async function keyboardAction(page, valid, options, ruleId, target, expected, observed, before) {
  if (before.inactive) return result('N/A', 'The current operation is inactive', expected, observed);
  if (ruleId === 'CTL-SEL-02' && !before.select) return result('N/A', 'The current operation is not a native select', expected, observed);
  if (ruleId === 'CTL-FOC-02' && target.environment?.forcedColors === 'active' && !before.view.media['(forced-colors: active)']) {
    return result('UNSUPPORTED', 'The browser did not expose requested Forced Colors mode', expected, observed);
  }
  let unfocused;
  let clip;
  if (ruleId === 'CTL-FOC-02') {
    clip = await valid('focusPlan');
    if (!(clip.width > 0 && clip.height > 0)) return result('NOT_TESTED', 'No in-viewport focus reference pixels', expected, observed);
    unfocused = await page.screenshot({ clip, scale: 'css' });
  }
  observed.tab = await tabTo(page, valid, options, before);
  if (observed.tab.alreadyFocused) return result('NOT_TESTED', 'The operation was already focused at the beginning of the probe', expected, observed);
  if (!observed.tab.focused) return result('FAIL', 'The declared operation was not reached within trusted Tab scope', expected, observed);
  if (ruleId === 'CTL-FOC-01') return result('PASS', 'The declared operation received focus following browser Tab input', expected, observed);
  if (ruleId === 'CTL-FOC-03') {
    const clearance = await valid('focusClearance');
    observed.clearance = clearance.observed;
    return result(clearance.status, clearance.reason, clearance.expected, observed);
  }
  if (ruleId === 'CTL-SEL-02') {
    expected.keys = options.keys ?? ['ArrowDown'];
    expected.value = options.value ?? before.select.options.slice(before.select.selectedIndex + 1).find(item => !item.disabled)?.value;
    if (expected.value === undefined || expected.value === before.select.value) {
      return result('NOT_TESTED', 'The current NativeSelect has no independent declared next value', expected, observed);
    }
    observed.keyboardPhases = [];
    for (const key of expected.keys) {
      await page.keyboard.press(key);
      const current = await valid('snapshot');
      observed.keyboardPhases.push({ key, focus: current.active, select: current.select });
    }
    const end = observed.keyboardPhases.at(-1);
    observed.nativeSystemMenu = 'NOT_TESTED — keyboard terminal selection does not reveal system picker paint';
    const pass = end.select?.value === expected.value;
    return result(pass ? 'PASS' : 'FAIL', pass ? 'The browser keyboard sequence changed the native selected value' :
      'The trusted keyboard sequence did not reach the expected native selected value', expected, observed);
  }
  const after = await valid('snapshot');
  const { outline, focusVisible, box } = after.focus;
  if (!sameBox(before.focus.box, box) || before.view.scroll.x !== after.view.scroll.x || before.view.scroll.y !== after.view.scroll.y) {
    return result('NOT_TESTED', 'The operation or viewport moved between the focus reference captures', expected, observed);
  }
  if (!focusVisible || outline.style === 'none' || !(outline.width > 0)) {
    return result('FAIL', 'The current keyboard-focus state has no supported focus-visible outline', expected, observed);
  }
  if (outline.style !== 'solid' || outline.offset + outline.width > 16) {
    return result('UNSUPPORTED', 'The current outline is outside the supported solid focus raster model', expected, observed);
  }
  const focused = await page.screenshot({ clip, scale: 'css' });
  observed.screenshots = { clip, format: 'png-base64', unfocused: unfocused.toString('base64'), focused: focused.toString('base64') };
  expected.sides = ['top', 'right', 'bottom', 'left'];
  expected.focusAppearanceAAA = 'NOT_TESTED — representative outline samples do not establish AAA contrast delta and perimeter area';
  expected.focusNotObscuredAA = options.verifyComponentPaint ?
    'The current component visibly contributes pixels in the opaque screenshot within its measured bounds' :
    'NOT_TESTED — the outline alone does not establish visible component area';
  if (options.verifyComponentPaint) {
    if (outline.offset < 0 || !after.focus.visual.visible || box.left < clip.x || box.top < clip.y ||
        box.right > clip.x + clip.width || box.bottom > clip.y + clip.height) {
      return result('UNSUPPORTED', 'Current component paint diagnostic requires complete in-viewport bounds and an outer outline', expected, observed);
    }
    const previousPaint = await valid('hidePaint');
    try {
      const probe = await valid('snapshot');
      if (!probe.focused || !sameBox(box, probe.focus.box) || previousPaint.computed !== '0') {
        return result('NOT_TESTED', 'Temporary paint-only comparison could not preserve geometry and keyboard focus', expected, observed);
      }
      const hidden = await page.screenshot({ clip, scale: 'css' });
      observed.screenshots.hiddenPaintDiagnostic = hidden.toString('base64');
    } finally {
      await valid('restorePaint', previousPaint);
    }
  }
  observed.pixels = await valid('focusPixels', { before: observed.screenshots.unfocused,
    after: observed.screenshots.focused, hidden: observed.screenshots.hiddenPaintDiagnostic, clip, bounds: box, outline });
  if (!observed.pixels) return result('UNSUPPORTED', 'Screenshot decode or pixel readback is unavailable', expected, observed);
  if (options.verifyComponentPaint && !observed.pixels.component?.contributingPixels) {
    return result('FAIL', 'The current operation contributes no visible interior pixel in the focus-state comparison', expected, observed);
  }
  if (observed.pixels.plan.some(pixel => pixel.status === 'unobserved')) {
    return result('NOT_TESTED', 'One or more declared outline pixels is outside the capture', expected, observed);
  }
  const pass = observed.pixels.plan.every(pixel => pixel.status === 'visible-outline-ink');
  return result(pass ? 'PASS' : 'FAIL', pass ? 'Focused screenshot contains changed outline ink at all twelve declared sample points' :
    'The measured outline raster does not show visible new outline ink at all declared points', expected, observed);
}

const staticActions = {
  'CTL-GEO-01': 'geometry', 'CTL-GEO-02': 'content', 'CTL-HIT-01': 'hit', 'CTL-HIT-02': 'hitSize', 'CTL-SEL-01': 'selectGeometry',
};

export async function measureControl({ page, ruleId, selector, options = {}, target = {} }) {
  const invalid = validateMeasurementOptions(ruleId, options);
  if (invalid) return result('ERROR', invalid, {}, { ruleId, selector });
  if (!nonempty(selector)) return result('ERROR', 'Missing operation selector');
  if (ruleId === 'CTL-GEO-01') {
    const isToggle = toggleFamilies.includes(options.family);
    const height = isToggle ? 24 : profileHeight[options.density];
    const minimumHeight = options.family === 'textarea' || options.density === 'touch';
    options = { ...options, height, minimumHeight };
  }
  const valid = trackControl(page, selector, options);
  try {
    if (Object.hasOwn(staticActions, ruleId)) return await valid(staticActions[ruleId]);
    if (ruleId === 'CTL-HIT-03') return await observePointer(page, valid, options, target);
    return await observeKeyboard(page, valid, options, ruleId, target);
  } catch (error) {
    return result('ERROR', 'Control measurement failed', {}, { selector, error: String(error.message ?? error) });
  }
}
