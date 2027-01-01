import { measurementTargets } from './measurement-cases.mjs';

const ready = 'html[data-fixture-ready=true]';
const check = (control, rule, options, region = 'body') => ({ control, selector: `#${control}`, region, rule, options });
const semantics = (id, role, name, extra = {}) => check(id, 'CTL-SEM-01', { role, name, ...extra });
const label = (id, selector) => check(id, 'CTL-SEM-02', { label: { kind: 'text', ...(selector ? { selector } : {}) } });
const arrow = '[data-control-arrow="region"]';

const sharedIdentity = [
  semantics('apply', 'button', 'Apply filters'), label('apply'),
  semantics('icon', 'button', 'Filter help'),
  semantics('query', 'searchbox', 'Run identifier', { value: 'run_2026_12_06_volcanic_crane' }), label('query', '#query-label'),
  check('query', 'CTL-SEM-03', { description: 'Enter the stable run identifier.', describedby: ['query-description'] }),
  semantics('notes', 'textbox', 'Notes'),
  semantics('region', 'combobox', 'Deployment region', { value: '亚洲 · 东京' }), label('region', '#region-label'),
  semantics('custom-select', 'combobox', 'Run category'),
  semantics('include', 'checkbox', 'Include archived'),
  semantics('mode-a', 'radio', 'Quick', { states: { checked: true } }),
  semantics('switch', 'switch', 'Live updates'),
  semantics('tab-runs', 'tab', 'Runs', { states: { selected: true } }),
  semantics('clear', 'button', 'Clear search'),
  semantics('locked', 'button', 'Archived', { states: { disabled: true } }),
  semantics('read-only', 'textbox', 'Run owner', { states: { readonly: true }, value: 'Audit team' }),
];

function scope(adapter, engine, state, width, checks, environment = {}, query = '') {
  return { id: `${adapter}-${engine}-${state}-${width}`, adapter, route: `/references/${adapter}.html${query}`, state, ready,
    environment: { engine, width, height: 820, theme: 'day', input: 'mouse', ...environment }, checks };
}

const applyFit = check('apply', 'CTL-GEO-02', { content: '[data-control-content="apply"]' });
const applyPointer = check('apply', 'CTL-HIT-03', { outcome: { selector: '#outcome', property: 'value', equals: 'Filters applied' } });
const applyHit = check('apply', 'CTL-HIT-01', { inset: 2 });
const selectBoxes = check('region', 'CTL-SEL-01', { arrow });
const selectHit = region => check('region', 'CTL-HIT-01', { region, arrow, inset: 2 }, region);

export const adapterTargets = ['chromium', 'webkit'].flatMap(engine => ['native', 'kumo', 'base-ui'].flatMap(adapter => [
  scope(adapter, engine, 'wide', 1440, [...sharedIdentity, applyFit, applyHit, selectBoxes, selectHit('arrow'), selectHit('main')]),
  scope(adapter, engine, 'wide-night', 1440, [applyFit, applyHit], { theme: 'night' }),
  scope(adapter, engine, 'compact', 320, [semantics('query', 'searchbox', 'Run identifier'), applyFit, applyHit], { theme: 'night' }),
  scope(adapter, engine, 'touch-layout', 390, [applyFit, applyPointer, semantics('icon', 'button', 'Filter help')],
    { theme: 'night', input: 'touch', deviceScaleFactor: 2, mobileViewport: true }),
  ...[459, 460].map(width => scope(adapter, engine, 'reflow', width, [applyFit, applyHit], { input: 'hybrid', reducedMotion: 'reduce' })),
]));

const applyDensity = density => check('apply', 'CTL-GEO-01', {
  family: 'button', density, peers: ['#icon', '#locked'], shell: '[data-control-shell="apply"]',
});

export const adapterDensityTargets = ['chromium', 'webkit'].flatMap(engine => ['native', 'kumo', 'base-ui'].flatMap(adapter =>
  ['day', 'night'].flatMap(theme => ['regular', 'compact'].map(density =>
    scope(adapter, engine, `density-${density}-${theme}`, 1440, [applyDensity(density)], { theme },
      density === 'compact' ? '?density=compact' : '')))));

// These are required coordinates in the built-in reference gate. The fixture expectations
// are an independent regression oracle and neither add nor remove required checks.
const requiredMeasurements = {
  nominal: ['CTL-GEO-01/body', 'CTL-HIT-01/body'],
  localized: ['CTL-GEO-02/body'],
  'aa-exact': ['CTL-HIT-02/body'],
  'spacing-edge': ['CTL-HIT-02/body'],
  'select-good': ['CTL-SEL-01/body', 'CTL-HIT-01/arrow', 'CTL-HIT-01/main', 'CTL-HIT-03/arrow', 'CTL-HIT-03/main'],
  'select-good-keyboard': ['CTL-SEL-02/body'],
  'focus-good': ['CTL-FOC-01/body', 'CTL-FOC-02/body', 'CTL-FOC-03/body'],
  'focus-good-forced': ['CTL-FOC-02/body'],
};

function fixedMeasurements() {
  return ['chromium', 'webkit'].flatMap(engine => Object.entries(requiredMeasurements).map(([scenario, identities]) => {
    const id = `measurement-${engine}-${scenario}`;
    const target = measurementTargets.find(item => item.id === id);
    if (!target) throw new Error(`Missing reference target ${id}`);
    return { ...target, checks: identities.map(identity => {
      const check = target.checks.find(item => `${item.rule}/${item.region}` === identity);
      if (!check) throw new Error(`Missing required reference check ${id}/${identity}`);
      const { status, ...declaration } = check;
      return declaration;
    }) };
  }));
}

export function referencePlanBytes() {
  return Buffer.from(JSON.stringify({ schemaVersion: 1, fixtureVersion: '1.0.0-rc.1', targets: [...adapterTargets, ...fixedMeasurements()] }, null, 2) + '\n');
}
