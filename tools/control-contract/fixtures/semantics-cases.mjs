const text = (selector, axeRequired = false, kind = 'text') => ({ label: { kind, ...(selector ? { selector } : {}) }, ...(axeRequired ? { axeRequired } : {}) });
const check = (status, rule, options) => ({ control: 'operation', selector: '#operation', region: 'fixture', rule, options, status });
const identity = (status, role, name, states, value) => ({ ...check(status, 'CTL-SEM-01', {
  role, ...(name !== undefined ? { name } : {}), ...(states ? { states } : {}), ...(value !== undefined ? { value } : {}),
}) });
const label = (status, selector, axeRequired, kind) => check(status, 'CTL-SEM-02', text(selector, axeRequired, kind));
const references = (status, options) => check(status, 'CTL-SEM-03', options);

const semanticsCases = {
  'll-w01-original': [identity('PASS', 'button', '第 1 题：因果掩码，未作答'), label('FAIL', null, true)],
  'll-w01-reference': [identity('PASS', 'button', 'Q01，第 1 题：因果掩码，未作答'), label('PASS', null, true)],
  'q01-is-not-q012': [label('FAIL')],
  'case-punctuation': [label('PASS', '#field-label')],
  'unicode-cjk': [label('PASS')],
  'formula-equivalence': [label('PASS', null, false, 'formula')],
  'formula-mismatch': [label('FAIL', null, false, 'formula')],
  'icon-named': [identity('PASS', 'button', 'Add filter'), label('N/A', null, false, 'icon')],
  'icon-unlabelled': [identity('FAIL', 'button'), label('N/A', null, false, 'icon')],
  'icon-has-text': [label('FAIL', null, false, 'icon')],
  'icon-external-label': [label('FAIL', null, false, 'icon')],
  'icon-hidden-label': [identity('PASS', 'button', 'Add filter'), label('N/A', null, false, 'icon')],
  'hidden-by-aria': [identity('FAIL', 'button', 'Visible action'), label('FAIL')],
  'wrong-disabled': [identity('FAIL', 'button', 'Apply filters', { disabled: false })],
  'readonly-current-value': [identity('PASS', 'textbox', 'Run ID', { readonly: true, required: true, invalid: true }, 'run_2026_12_07')],
  'state-mismatch': [identity('FAIL', 'switch', 'Live updates', { checked: true })],
  'tag-is-not-control': [identity('FAIL', 'button', 'Apply filters')],
  'valid-describedby': [identity('PASS', 'textbox', 'First Name'), references('PASS', {
    labelledby: ['field-label'], describedby: ['assistive-one', 'assistive-two'],
    description: 'Enter your given name. It appears on your report.',
  })],
  'missing-idref': [references('FAIL', { labelledby: ['missing'] })],
  'self-idref': [identity('PASS', 'button', 'Delete Audit report'), references('PASS', { labelledby: ['operation', 'resource'] })],
  'partial-label': [label('NOT_TESTED')],
  'internal-underspecification': [label('FAIL', '#visible')],
  'external-replacement': [label('FAIL', '#short')],
  'external-extension': [label('PASS', '#short')],
  'unsupported-label': [label('UNSUPPORTED')],
  'supplemental-text': [identity('PASS', 'button', 'Save run as a draft'), label('PASS', '#visible')],
};

export const semanticsTargets = ['chromium', 'webkit'].flatMap(engine =>
  Object.entries(semanticsCases).map(([name, checks]) => ({
    id: `${engine}-${name}`, adapter: 'native', route: `/fixtures/semantics.html?case=${name}`,
    state: 'initial', ready: '[data-fixture-ready=true]',
    environment: { engine, width: 390, height: 844, theme: 'night', input: 'keyboard' }, checks,
  })),
);
