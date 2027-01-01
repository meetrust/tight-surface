const check = (rule, status, options = {}, region = 'body') => ({
  control: 'operation', selector: '#operation', region, rule, options, status,
});

const geometry = (status = 'PASS', options = {}) => check('CTL-GEO-01', status, { family: 'button', density: 'regular', ...options });
const text = status => check('CTL-GEO-02', status, {
  content: '#label', icons: [{ selector: '#glyph', kind: 'decorative' }],
});
const hit = (status, options = {}, region) => check('CTL-HIT-01', status, options, region);
const size = (status, options) => check('CTL-HIT-02', status, options);
const pointer = (status, options, region) => check('CTL-HIT-03', status, options, region);
const selectMetrics = (status, options = { arrow: '#arrow' }) => check('CTL-SEL-01', status, options);
const selectTab = (status, options = {}) => check('CTL-SEL-02', status, options);
const focusState = status => check('CTL-FOC-01', status);
const focusRaster = (status, options) => check('CTL-FOC-02', status, options);
const clearance = status => check('CTL-FOC-03', status, { neighbors: ['#neighbor'] });

const arrow = { arrow: '#arrow', region: 'arrow', inset: 1 };
const main = { arrow: '#arrow', region: 'main', inset: 1 };
const extended = input => ({
  input, stableGeometry: true, point: { x: 0.125, y: 0.5 }, outcome: { selector: '#operation', property: 'aria-pressed', equals: 'true' },
});

const familyChecks = [
  ['field', 'input'], ['notes', 'textarea'], ['combobox', 'select-trigger'], ['check', 'checkbox'],
  ['radio', 'radio'], ['switch', 'switch'], ['tab', 'tab'], ['segment', 'segmented', 'compact'],
  ['search', 'search'], ['clear', 'filter'],
].map(([control, family, density = 'regular']) => ({
  ...geometry('PASS', { family, density }), control, selector: `#${control}`,
}));

const reference = [
  ['nominal', [geometry(), hit('PASS')]],
  ['shell-height', [geometry('FAIL', { shell: '#shell' })]],
  ['inline-disjoint', [geometry('FAIL', { reflow: { peer: '#peer', arrangement: 'inline' } })]],
  ['inline-rtl', [geometry('PASS', { reflow: { peer: '#peer', arrangement: 'inline' } })]],
  ['localized', [text('PASS')]],
  ['label-overlap', [text('FAIL')]],
  ['edge-overlay', [hit('FAIL'), pointer('FAIL', { point: { x: 0.08, y: 0.5 } })]],
  ['fixed-portal-cover', [hit('FAIL'), pointer('FAIL', { point: { x: 0.9, y: 0.5 } })]],
  ['ancestor-clip', [hit('FAIL')]],
  ['svg-hit', [hit('PASS'), pointer('PASS', { ...extended('mouse'), point: { x: 0.5, y: 0.5 } })]],
  ['transparent-extension', [hit('PASS'), size('PASS', { level: 'enhanced', visual: '#visual' }), pointer('PASS', extended('mouse'))]],
  ['aa-exact', [size('PASS')]],
  ['aa-under', [size('NOT_TESTED')]],
  ['pill', [size('PASS', { level: 'enhanced' })]],
  ['clipped-corners', [size('FAIL', { level: 'enhanced' })]],
  ['nonrectangular', [hit('PASS', { shape: 'ellipse' }), size('UNSUPPORTED')]],
  ['spacing-edge', [size('PASS', { spacingScope: '#pair' })]],
  ['spacing-conflict', [size('FAIL', { spacingScope: '#pair' })]],
  ['spacing-hidden', [size('PASS', { spacingScope: '#pair' })]],
  ['spacing-inert-pointer', [size('PASS', { spacingScope: '#pair' })]],
  ['spacing-transparent', [size('FAIL', { spacingScope: '#pair' })]],
  ['inactive', [hit('N/A'), focusState('N/A')]],
  ['offscreen-hit', [hit('NOT_TESTED')]],
  ['select-good', [selectMetrics('PASS'), hit('PASS', arrow, 'arrow'), hit('PASS', main, 'main'),
    pointer('PASS', arrow, 'arrow'), pointer('PASS', main, 'main')]],
  ['select-cover', [hit('FAIL', arrow, 'arrow'), pointer('FAIL', arrow, 'arrow')]],
  ['select-label-forwarded', [hit('NOT_TESTED', arrow, 'arrow'), pointer('PASS', arrow, 'arrow')]],
  ['select-label-canceled', [hit('NOT_TESTED', arrow, 'arrow'), pointer('FAIL', arrow, 'arrow')]],
  ['select-text-overlap', [selectMetrics('FAIL')]],
  ['select-ua', [selectMetrics('UNSUPPORTED', {})]],
  ['focus-good', [focusState('PASS'), focusRaster('PASS', { verifyComponentPaint: true }), clearance('PASS')]],
  ['focus-touching', [clearance('FAIL')]],
  ['focus-absent', [focusRaster('FAIL')]],
  ['focus-masked', [focusRaster('FAIL')]],
  ['focus-component-masked', [focusRaster('FAIL', { verifyComponentPaint: true })]],
  ['control-families', familyChecks],
];

function setup(engine, mode, checks, environment = {}, suffix = '') {
  return {
    id: `measurement-${engine}-${mode}${suffix}`, adapter: 'native',
    route: `/fixtures/measurement.html?case=${mode}`, state: mode, ready: 'html[data-fixture-ready=true]',
    environment: { engine, width: 1024, height: 720, theme: 'day', input: 'mouse', ...environment },
    checks,
  };
}

export const measurementTargets = ['chromium', 'webkit'].flatMap(engine => [
  ...reference.map(([mode, checks]) => setup(engine, mode, checks, mode.startsWith('focus') ? { input: 'keyboard' } : {})),
  setup(engine, 'select-good', [selectTab('PASS', { value: 'eu', keys: ['e'] })], { input: 'keyboard' }, '-keyboard'),
  setup(engine, 'focus-good', [focusRaster('PASS')], { width: 760, theme: 'night', input: 'keyboard', reducedMotion: 'reduce' }, '-night'),
  setup(engine, 'focus-good', [focusRaster('PASS')],
    { width: 760, input: 'keyboard', forcedColors: 'active' }, '-forced'),
  setup(engine, 'transparent-extension', [geometry('PASS', { density: 'touch' }), size('PASS', { level: 'touch' }), pointer('PASS', extended('touch'))],
    { width: 390, height: 800, theme: 'night', input: 'touch', deviceScaleFactor: 2, mobileViewport: true }, '-touch'),
  setup(engine, 'select-good', [pointer('PASS', { ...arrow, input: 'touch' }, 'arrow'), pointer('PASS', { ...main, input: 'touch' }, 'main')],
    { width: 320, height: 800, input: 'touch', deviceScaleFactor: 2, mobileViewport: true }, '-touch'),
  ...[390, 420, 421, 760].map(width => setup(engine, 'fold-layout', [geometry('PASS', {
    reflow: { peer: '#peer', arrangement: width <= 420 ? 'stack' : 'inline', separator: '.hinge' },
  }), hit('PASS')],
    { width, input: 'hybrid', theme: 'night', reducedMotion: 'reduce' }, `-${width}`)),
]);
