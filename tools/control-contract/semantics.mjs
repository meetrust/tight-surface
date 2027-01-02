import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';

const require = createRequire(import.meta.url);
const visibilitySource = new URL('../content/browser/visibility.js', import.meta.url);
const axeRule = 'label-content-name-mismatch';
const stateKeys = ['checked', 'selected', 'pressed', 'disabled', 'readonly', 'required', 'invalid', 'expanded'];
const roleStateTypes = {
  checked: ['checkbox', 'radio', 'switch', 'menuitemcheckbox', 'menuitemradio'],
  selected: ['option', 'tab', 'treeitem'],
  pressed: ['button'],
};
// Playwright omits a false value for these properties from its published JSON shape.
// A false declaration can corroborate an omission only on the already identified node.
const snapshotOmissions = new Set(['checked', 'selected', 'pressed', 'disabled', 'expanded', 'invalid']);
const axeSource = require.resolve('axe-core/axe.min.js');
const normalize = text => String(text ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();
const modeFor = new Set(['text', 'formula', 'icon']);
const controlRoles = new Set(['button', 'checkbox', 'combobox', 'link', 'listbox', 'menuitem', 'menuitemcheckbox',
  'menuitemradio', 'option', 'radio', 'searchbox', 'slider', 'spinbutton', 'switch', 'tab', 'textbox', 'treeitem']);
const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = value => typeof value === 'string' && value.trim().length > 0;

export const semanticsRuleIds = ['CTL-SEM-01', 'CTL-SEM-02', 'CTL-SEM-03'];

// Keep mathematical punctuation and symbols when they carry the label's meaning.
// Compare a complete literal phrase. Only the punctuation listed here becomes a separator.
function compareLabel(name, label, mode, language) {
  const canonical = text => {
    const folded = language ? normalize(text).toLocaleLowerCase(language) : normalize(text).toLowerCase();
    if (mode === 'formula') return folded;
    return normalize(folded.replace(/[‘’]/gu, "'").replace(/(^|\s)'|'(?=\s|$)/gu, '$1')
      .replace(/[.!?,:;…¡¿“”"。！？、，：；「」『』]/gu, ' '));
  };
  const nameText = canonical(name);
  const labelText = canonical(label);
  // Spaced scripts require segment edges to avoid matching unrelated words or identifiers
  // such as "Q01" in "Q012". In CJK, a literal phrase may be followed without spaces.
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  const word = /[\p{Letter}\p{Number}\p{Mark}]/u;
  const first = Array.from(labelText)[0] ?? '';
  const last = Array.from(labelText).at(-1) ?? '';
  let offset = labelText ? nameText.indexOf(labelText) : -1;
  while (offset !== -1) {
    const before = Array.from(nameText.slice(0, offset)).at(-1) ?? '';
    const after = Array.from(nameText.slice(offset + labelText.length))[0] ?? '';
    const boundary = (inside, outside) => !word.test(inside) || !word.test(outside) || cjk.test(inside) || cjk.test(outside);
    if (boundary(first, before) && boundary(last, after)) break;
    offset = nameText.indexOf(labelText, offset + labelText.length);
  }
  return { nameText, labelText, offset, match: offset !== -1 };
}

async function collectAxe(locator, { mismatch, compareHistoricalTags }) {
  return locator.evaluate(async (element, { mismatch, compareHistoricalTags }) => {
    const axe = window.axe;
    if (!axe?.commons?.aria) throw new Error('Locked axe-core implementation was not loaded.');
    const { accessibleText } = axe.commons.text;
    const { getRole } = axe.commons.aria;
    let rule = null;
    if (mismatch) {
      const id = 'label-content-name-mismatch';
      const metadata = axe.getRules().find(entry => entry.ruleId === id);
      if (!metadata?.tags.includes('wcag21a')) throw new Error(`Missing expected axe rule metadata for ${id}`);
      const results = await axe.run({ include: [element] }, { runOnly: { type: 'rule', values: [id] } });
      const evaluated = ['violations', 'passes', 'incomplete', 'inapplicable'].flatMap(category =>
        results[category].filter(entry => entry.id === id).map(entry => ({ category, nodes: entry.nodes })));
      if (evaluated.length !== 1) throw new Error(`Axe did not report an unambiguous ${id} outcome.`);
      rule = { id, tags: metadata.tags, configuration: 'explicit rule', ...evaluated[0] };
      if (compareHistoricalTags) {
        const historical = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'];
        const profiles = [historical, [...historical, 'wcag21a']];
        rule.tagComparison = [];
        for (const tags of profiles) {
          const runs = await axe.run({ include: [element] }, { runOnly: { type: 'tag', values: tags } });
          const found = ['violations', 'passes', 'incomplete', 'inapplicable'].flatMap(category =>
            runs[category].filter(entry => entry.id === id).map(entry => ({ category, nodes: entry.nodes })));
          rule.tagComparison.push({ tags, observed: found });
        }
        if (rule.tagComparison[1].observed.length !== 1 || rule.tagComparison[1].observed[0].category !== rule.category) {
          throw new Error('The corrected wcag21a tag profile did not corroborate the explicit rule outcome.');
        }
      }
    }
    axe.setup(element.ownerDocument);
    try {
      const describedby = (element.getAttribute('aria-describedby') ?? '').split(/\s+/u).filter(Boolean);
      // AccName §4.2 is ordered. Resolve IDREF text via axe's AccName implementation
      // in the reference context, which also includes a directly referenced hidden node.
      const descriptionFromReferences = describedby.map(id => element.ownerDocument.getElementById(id))
        .filter(Boolean).map(node => accessibleText(node, { inLabelledByContext: true })).filter(Boolean).join(' ');
      const description = descriptionFromReferences || element.getAttribute('aria-description') || '';
      return { version: axe.version, name: accessibleText(element), description,
        descriptionMethod: descriptionFromReferences ? 'AccName description IDREF order; axe text alternative' :
          element.hasAttribute('aria-description') ? 'AccName aria-description' : 'no supported description source',
        role: getRole(element), rule };
    } finally {
      axe.teardown();
    }
  }, { mismatch, compareHistoricalTags });
}

async function inspectNativeTree(page, selector) {
  if (page.context().browser()?.browserType().name() !== 'chromium') {
    return { status: 'UNSUPPORTED', reason: 'The current driver does not expose Chromium CDP AX for this engine.' };
  }
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) return { status: 'NOT_TESTED', reason: 'No main document node was available for native AX inspection.' };
    const { node: { backendNodeId } } = await cdp.send('DOM.describeNode', { nodeId });
    const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
    const node = nodes.find(candidate => candidate.backendDOMNodeId === backendNodeId);
    return node ? { status: 'PASS', method: 'Chromium CDP Accessibility.getPartialAXTree', node } :
      { status: 'NOT_TESTED', reason: 'No matching native AX node was emitted for this DOM identity.' };
  } finally {
    await cdp.detach();
  }
}

async function inspectDom(locator, options) {
  const source = await readFile(visibilitySource, 'utf8');
  // Content's runner uses the same composition pattern. These are unchanged rc.2 browser bytes.
  const inspect = new Function('element', 'options', `${source}
    const state = Object.fromEntries(['checked', 'selected', 'pressed', 'disabled', 'readonly', 'required', 'invalid', 'expanded']
      .map(key => [key, element.getAttribute('aria-' + key)]));
    const IDs = attribute => (element.getAttribute(attribute) || '').split(/\\s+/u).filter(Boolean).map(id => {
      const matches = [...element.ownerDocument.querySelectorAll('[id]')].filter(candidate => candidate.id === id);
      return { id, count: matches.length, self: matches[0] === element, target: matches[0]?.localName ?? null };
    });
    const box = visibilityElement(element, { constraints: visibilityDocumentConstraints(element) });
    const nativeLabels = [...(element.labels || [])];
    const associations = nativeLabels.map(label => ({ id: label.id || null, tag: label.localName }));
    const labelledby = IDs('aria-labelledby');
    const labelMatches = options.label?.selector ? [...document.querySelectorAll(options.label.selector)] : [element];
    const labelSource = labelMatches.length === 1 ? labelMatches[0] : null;
    const relatedSources = labelledby.filter(ref => ref.count === 1).map(ref => document.getElementById(ref.id));
    const label = labelSource && (element.contains(labelSource) ? element :
      [...nativeLabels, ...relatedSources].find(candidate => candidate.contains(labelSource)) ?? labelSource);
    const svgText = target => Boolean(target?.querySelector('svg text, svg foreignObject'));
    const generated = target => Boolean(target && [target, ...target.querySelectorAll('*')].some(node => ['::before', '::after']
      .some(pseudo => /^['\"][^'\"]+['\"]/u.test(getComputedStyle(node, pseudo).content))));
    const measureLabel = target => {
      const { nodes: _nodes, ...evidence } = visibilityText(target, {
        constraints: visibilityDocumentConstraints(target), includeVisibleText: true, probeObstruction: true,
        exclude: owner => Boolean(owner.closest('svg, input, textarea, select, option')),
      });
      return evidence;
    };
    const labelEvidence = label ? measureLabel(label) : null;
    const namedAlternatives = options.label?.kind === 'icon' ? [...new Set([
      ...nativeLabels, ...relatedSources,
    ])].filter(source => source !== label).map(source => ({ id: source.id || null, ...measureLabel(source) })) : [];
    const disabledHost = element.matches('button, input, select, textarea, option');
    const readonlyHost = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
    const nativeState = {
      disabled: disabledHost ? element.matches(':disabled') : null,
      checked: element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type) ? element.indeterminate ? 'mixed' : element.checked : null,
      readonly: readonlyHost ? element.readOnly && element.matches(':read-only') : null,
      required: element.matches(':required, :optional') ? element.matches(':required') : null,
      invalid: element.matches(':valid, :invalid') ? element.matches(':invalid') : null,
      selected: element instanceof HTMLOptionElement ? element.selected : null,
    };
    const nativeDisabledAncestor = element.closest('[aria-disabled="true" i]');
    const nativeValue = typeof element.value === 'string' ? element.value : null;
    const exposedValueText = element instanceof HTMLSelectElement ? element.selectedOptions[0]?.label ?? null :
      element.getAttribute('aria-valuetext') ?? element.getAttribute('aria-valuenow') ?? nativeValue;
    return { box, tag: element.localName, id: element.id || null, roleAttribute: element.getAttribute('role'),
      ariaHidden: Boolean(element.closest('[aria-hidden="true" i]')), inert: Boolean(element.closest('[inert]')),
      ariaLabel: element.getAttribute('aria-label'), title: element.getAttribute('title'), ariaLabelledby: labelledby,
      ariaDescribedby: IDs('aria-describedby'), associations, state, nativeState,
      language: (label ?? element).closest('[lang]')?.lang || document.documentElement.lang || null,
      disabledAncestor: Boolean(nativeDisabledAncestor), nativeValue, exposedValueText,
      label: { count: labelMatches.length, requestedId: labelSource?.id || null, id: label?.id || null, generated: generated(label), svgText: svgText(label),
        association: label ? element.contains(label) || nativeLabels.some(native => native.contains(label)) ||
          labelledby.some(ref => ref.count === 1 && document.getElementById(ref.id).contains(label)) : false,
        observation: labelEvidence, namedAlternatives },
      controlLabel: options.label && options.label.kind !== 'icon' && label && label !== element ? {
        language: element.closest('[lang]')?.lang || document.documentElement.lang || null,
        generated: generated(element), svgText: svgText(element), observation: measureLabel(element),
      } : null };
  `);
  return locator.evaluate(inspect, options);
}

function review(reason, expected, observed, status = 'FAIL') {
  return { status, reason, expected, observed };
}

export function validateSemanticsOptions(ruleId, options = {}) {
  if (!semanticsRuleIds.includes(ruleId) || !object(options)) return 'Semantics options must be an object for a registered rule.';
  const accepted = ruleId === 'CTL-SEM-01' ? ['role', 'name', 'states', 'value'] :
    ruleId === 'CTL-SEM-02' ? ['label', 'axeRequired'] : ['description', 'labelledby', 'describedby'];
  const unexpected = Object.keys(options).filter(key => !accepted.includes(key));
  if (unexpected.length) return `Unknown options: ${unexpected.join(', ')}.`;
  if (ruleId === 'CTL-SEM-01') {
    if (!controlRoles.has(options.role) || options.name !== undefined && !text(options.name)) {
      return 'Supply a supported ARIA control role and an optional nonempty accessible name.';
    }
    if (options.value !== undefined && typeof options.value !== 'string' && !Number.isFinite(options.value)) {
      return 'The exposed value assertion must be a string or finite number.';
    }
    if (options.states !== undefined) {
      const valid = ([key, value]) => stateKeys.includes(key) && (!roleStateTypes[key] || roleStateTypes[key].includes(options.role)) && (typeof value === 'boolean' ||
        ['checked', 'pressed'].includes(key) && value === 'mixed' || key === 'invalid' && ['grammar', 'spelling'].includes(value));
      if (!object(options.states) || !Object.entries(options.states).every(valid)) {
        return 'State assertions must use supported state names and typed values.';
      }
    }
  }
  if (ruleId === 'CTL-SEM-02' && (!object(options.label) || !modeFor.has(options.label.kind) ||
      Object.keys(options.label).some(key => !['kind', 'selector'].includes(key)) ||
      options.label.selector !== undefined && !text(options.label.selector) ||
      options.axeRequired !== undefined && typeof options.axeRequired !== 'boolean')) {
    return 'Declare a text, formula or icon label and an optional CSS source selector.';
  }
  if (ruleId === 'CTL-SEM-03') {
    const ids = value => Array.isArray(value) && value.every(id => text(id) && !/\s/u.test(id)) && new Set(value).size === value.length;
    if (!Object.keys(options).length || options.labelledby !== undefined && !ids(options.labelledby) ||
        options.describedby !== undefined && !ids(options.describedby) || options.description !== undefined && typeof options.description !== 'string') {
      return 'Declare named ID references in order, or an exact computed description.';
    }
  }
  return null;
}

const xmlToken = value => value === 'true' ? true : value === 'false' ? false : value;

function stateEvidence(dom, ariaNode, native) {
  return Object.fromEntries(stateKeys.map(key => {
    const nativeProperty = native.node?.properties?.find(property => property.name === key)?.value?.value;
    const chromiumAX = xmlToken(nativeProperty) ?? null;
    const playwrightSnapshot = ariaNode?.[key] ?? null;
    const nativeHTML = dom.nativeState[key] ?? null;
    const ariaAttribute = xmlToken(dom.state[key]);
    const observed = [
      { value: chromiumAX === 'undefined' ? null : chromiumAX, source: 'chromium-ax' },
      { value: playwrightSnapshot, source: 'playwright-aria-snapshot' },
      { value: nativeHTML, source: 'live-native-html-state' },
      { value: ariaNode && ariaAttribute === false && snapshotOmissions.has(key) ? false : null,
        source: 'playwright-false-omission-with-matching-declaration' },
    ].find(({ value }) => value !== null);
    // Keep an uncorroborated ARIA declaration as an observation. It cannot satisfy
    // a required assertion on the current accessible state.
    return [key, { current: observed?.value ?? null, source: observed?.source ?? null,
      chromiumAX, playwrightSnapshot, ariaAttribute: dom.state[key], nativeHTML }];
  }));
}

function adjudicateIdentity(options, observed) {
  const expected = { role: options.role, name: options.name ?? 'nonempty computed name', states: options.states ?? {},
    ...(options.value !== undefined ? { value: options.value } : {}) };
  const { identity, states, dom, axe, native } = observed;
  if (dom.box.unsupported?.length && !identity.exposed) return review('The current control geometry cannot confirm visual presence.', expected, observed, 'UNSUPPORTED');
  if (!dom.box.visible || !identity.exposed || dom.ariaHidden || dom.inert) {
    return review('The declared control is hidden, obscured from semantic exposure, or is not the measured accessible node.', expected, observed);
  }
  const failures = [];
  if (identity.role !== options.role) failures.push('role');
  if (!normalize(identity.name) || options.name !== undefined && normalize(identity.name) !== normalize(options.name)) failures.push('name');
  const missingStates = [];
  for (const [key, value] of Object.entries(options.states ?? {})) {
    if (states[key].current === null) missingStates.push(key);
    else if (states[key].current !== value) failures.push(key);
  }
  const value = typeof options.value === 'number' ? Number(observed.value.exposed) : observed.value.exposed;
  if (options.value !== undefined && observed.value.exposed !== null && value !== options.value) failures.push('value');
  if (failures.length) return review(`Current control differs on ${failures.join(', ')}.`, expected, observed);
  if (missingStates.length) {
    return review(`Required state evidence is missing for ${missingStates.join(', ')}.`, expected, observed, 'NOT_TESTED');
  }
  if (options.value !== undefined && observed.value.exposed === null) {
    return review('The declared current value is missing from the available accessibility snapshots.', expected, observed, 'NOT_TESTED');
  }
  if (normalize(identity.name) !== normalize(axe.name) || native.node && observed.ariaNode &&
      normalize(native.node.name?.value) !== normalize(observed.ariaNode.name)) {
    return review('Accessibility sources disagree on the current computed name.', expected, observed, 'NOT_TESTED');
  }
  return review('The exposed control identity and declared current state match.', expected, observed, 'PASS');
}

function adjudicateLabel(options, observed) {
  const expected = { label: options.label, accessibleNameContainsVisibleLabel: true, explicitAxeOutcome: Boolean(options.axeRequired) };
  const { dom, identity, axe } = observed;
  const label = dom.label.observation;
  if (!label || dom.label.count !== 1) return review('The declared visible label did not resolve exactly once.', expected, observed, 'NOT_TESTED');
  if (label.unsupported.length || dom.label.svgText) return review('The reused Content text measurement cannot model this label.', expected, observed, 'UNSUPPORTED');
  if (label.missing.length || label.obstructions.length || dom.label.generated) {
    return review('The visible label has incomplete paint evidence.', expected, observed, 'NOT_TESTED');
  }
  if (options.label.kind === 'icon') {
    if (label.visibleText || dom.label.namedAlternatives.some(alternative => alternative.visibleText)) {
      return review('Visible language text contradicts the icon-only declaration.', expected, observed);
    }
    if (options.label.selector || dom.label.namedAlternatives.some(alternative =>
      alternative.unsupported.length || alternative.missing.length || alternative.obstructions.length)) {
      return review('An associated label source still requires visual inspection.', expected, observed, 'NOT_TESTED');
    }
    return review('The measured icon button does not present a visible language label. Identity has a separate rule.', expected, observed, 'N/A');
  }
  if (!dom.label.association) return review('The declared label source is not associated with the control. Its applicability needs review.', expected, observed, 'NOT_TESTED');
  const partlyVisible = text => text.fragments.some(({ visible, complete }) =>
    !complete && visible && visible.right > visible.left && visible.bottom > visible.top);
  if (partlyVisible(label) || !label.visibleText) return review('The declared text label lacks fully visible text evidence.', expected, observed, 'NOT_TESTED');
  if (!identity.exposed || !normalize(identity.name) || dom.ariaHidden || dom.inert) return review('The visibly labeled control has no exposed accessible name.', expected, observed);
  // Browser-provided locale strings may contain a private or invalid language tag. Such a page
  // falls back to default Unicode case mappings rather than losing all other observation data.
  const compare = (text, language) => {
    try { return compareLabel(identity.name, text, options.label.kind, language); }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return compareLabel(identity.name, text, options.label.kind);
    }
  };
  const evidence = { ...observed, comparison: compare(label.visibleText, dom.language) };
  if (!evidence.comparison.match) return review('The computed accessible name omits the visible label phrase.', expected, evidence);
  if (dom.controlLabel) {
    const { observation: own, svgText, generated, language } = dom.controlLabel;
    if (own.unsupported.length || svgText) {
      return review('The reused Content text measurement cannot model the control’s own label.', expected, evidence, 'UNSUPPORTED');
    }
    if (own.missing.length || own.obstructions.length || generated || partlyVisible(own)) {
      return review('The control’s own label has incomplete paint evidence.', expected, evidence, 'NOT_TESTED');
    }
    if (own.visibleText) {
      evidence.controlComparison = compare(own.visibleText, language);
      if (!evidence.controlComparison.match) {
        return review('The computed accessible name omits the control’s own visible label phrase.', expected, evidence);
      }
    }
  }
  if (normalize(identity.name) !== normalize(axe.name)) return review('Accessibility sources disagree on the current computed name.', expected, evidence, 'NOT_TESTED');
  if (options.axeRequired && axe.rule?.category !== 'passes') {
    return review('The required explicit axe check did not validate this fixture.', expected, evidence, 'NOT_TESTED');
  }
  return review('The computed accessible name contains the complete measured label phrase.', expected, evidence, 'PASS');
}

function adjudicateReferences(options, observed) {
  const expected = { ...options, referencedIdsResolveUniquely: true };
  if (!observed.identity.exposed) return review('The current control is absent from the exposed accessibility tree.', expected, observed);
  for (const [key, actual] of Object.entries({ labelledby: observed.dom.ariaLabelledby, describedby: observed.dom.ariaDescribedby })) {
    if (actual.some(ref => ref.count !== 1) || new Set(actual.map(ref => ref.id)).size !== actual.length ||
        options[key] !== undefined && JSON.stringify(options[key]) !== JSON.stringify(actual.map(ref => ref.id))) {
      return review(`Invalid or unexpected aria-${key} association.`, expected, observed);
    }
  }
  const { description } = observed.identity;
  if (options.description !== undefined && normalize(description) !== normalize(options.description)) {
    return review('The computed description differs from the declared description.', expected, observed);
  }
  if (observed.native.node && normalize(description) !== normalize(observed.axe.description)) {
    return review('The native accessibility tree and axe disagree on the computed description.', expected, observed, 'NOT_TESTED');
  }
  return review('The declared associations and computed description match.', expected, observed, 'PASS');
}

export async function measureSemantics({ page, axePage = page, ruleId, selector, options = {} }) {
  if (!semanticsRuleIds.includes(ruleId)) throw new Error(`Unknown Control semantics rule: ${ruleId}`);
  const invalid = validateSemanticsOptions(ruleId, options);
  if (invalid) return review(invalid, { validOptions: true }, { options }, 'ERROR');
  const locator = page.locator(selector);
  const count = await locator.count();
  if (count !== 1) return review('The current control did not resolve exactly once.', { count: 1 }, { count }, count === 0 ? 'NOT_TESTED' : 'ERROR');
  // Playwright's Firefox can crash when ARIA snapshots and reflected IDREFs
  // are read on one page. Require a matching fixture state for the axe pass.
  // A referenced description can be outside the control, even on a hidden node.
  if (axePage !== page && await page.content() !== await axePage.content()) {
    return review('The axe replay resolved a different fixture DOM.', { sameDOM: true }, { sameDOM: false }, 'NOT_TESTED');
  }
  const axeLocator = axePage.locator(selector);
  await axePage.addScriptTag({ path: axeSource });
  const dom = await inspectDom(locator, options);
  if (axePage !== page && !isDeepStrictEqual(dom, await inspectDom(axeLocator, options))) {
    return review('The axe replay resolved a different control state.', { sameState: true }, { sameState: false }, 'NOT_TESTED');
  }
  const snapshot = await locator.ariaSnapshotJSON();
  const native = await inspectNativeTree(page, selector);
  const axe = await collectAxe(axeLocator, { mismatch: ruleId === 'CTL-SEM-02', compareHistoricalTags: options.axeRequired === true });
  if (axePage !== page) axe.replay = 'matched fixture environment, resources and control state';
  const match = snapshot[0];
  // A snapshot of a generic DOM wrapper can contain the child button as its first node.
  // Intersect a role query with the original locator so the identity stays on the control.
  const exactMatch = match?.role && match.role !== 'text' &&
    await locator.and(page.getByRole(match.role, { name: match.name ?? '', exact: true })).count() === 1;
  const ariaNode = exactMatch ? match : null;
  const node = native.node;
  const identity = { exposed: node ? !node.ignored : Boolean(ariaNode),
    role: node ? node.role?.value ?? null : ariaNode?.role ?? null,
    name: node ? node.name?.value ?? '' : ariaNode?.name ?? '',
    description: node ? node.description?.value ?? '' : axe.description ?? '',
    source: node ? 'Chromium native accessibility tree' : 'Playwright ARIA snapshot; description from AccName subset' };
  const selected = ariaNode?.children?.find(child => child.role === 'option' && child.selected)?.name;
  const textBox = ariaNode?.role === 'textbox' || ariaNode?.role === 'searchbox';
  const observedText = textBox ? ariaNode?.text ?? (dom.nativeValue === '' ? '' : null) : null;
  const observed = { identity, dom, snapshot, ariaNode, native, axe, states: stateEvidence(dom, ariaNode, native),
    value: { exposed: node?.value?.value ?? selected ?? observedText, chromiumAX: node?.value?.value ?? null,
      playwrightSelectedOption: selected ?? null, playwrightTextBox: observedText, nativeHTML: dom.nativeValue,
      declaredDOMValueText: dom.exposedValueText },
    manual: { voiceControl: 'NOT_TESTED', screenReader: 'NOT_TESTED', assistiveTechnologyStateNotifications: 'NOT_TESTED' } };
  if (ruleId === 'CTL-SEM-01') return adjudicateIdentity(options, observed);
  if (ruleId === 'CTL-SEM-02') return adjudicateLabel(options, observed);
  return adjudicateReferences(options, observed);
}
