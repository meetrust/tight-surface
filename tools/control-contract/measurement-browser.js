const allowance = 0.5;
const controlRoles = 'button link checkbox radio switch tab combobox listbox option textbox searchbox slider spinbutton menuitem menuitemcheckbox menuitemradio treeitem'.split(' ');
const actions = [
  'button', 'input:not([type=hidden])', 'select', 'textarea', 'a[href]', 'summary', 'label',
  ...controlRoles.map(role => `[role~="${role}"]`), '[data-control-action]',
].join(',');

function outcome(status, reason, expected = {}, observed = {}) {
  return { status, reason, expected, observed };
}

function one(selector) {
  const elements = document.querySelectorAll(selector);
  if (elements.length !== 1) throw new Error(`Expected one element for "${selector}", found ${elements.length}`);
  return elements[0];
}

function identity(element) {
  if (!(element instanceof Element)) return null;
  return { tag: element.localName, id: element.id || null, control: element.getAttribute('data-control'),
    role: element.getAttribute('role'), pointerEvents: getComputedStyle(element).pointerEvents };
}

function rect(left, top, right, bottom) {
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

function box(element) {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return rect(left, top, right, bottom);
}

function inset(bounds, value) {
  return rect(bounds.left + value, bounds.top + value, bounds.right - value, bounds.bottom - value);
}

function contentBox(element, bounds = box(element), style = getComputedStyle(element)) {
  return rect(bounds.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
    bounds.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop),
    bounds.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight),
    bounds.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom));
}

function contains(outer, inner) {
  return inner.left >= outer.left - allowance && inner.right <= outer.right + allowance &&
    inner.top >= outer.top - allowance && inner.bottom <= outer.bottom + allowance;
}

function overlaps(a, b) {
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > allowance &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > allowance;
}

function disabled(element) {
  return element.matches(':disabled') || Boolean(element.closest('[inert]'));
}

function inactive(element) {
  return disabled(element) || element.getAttribute('aria-disabled') === 'true';
}

function owner(element, root) {
  if (!(element instanceof Element)) return null;
  if (element === root) return root;
  const nearest = element.closest(actions);
  if (nearest && nearest !== root && root.contains(nearest)) return nearest;
  if (root.contains(element)) return root;
  return nearest;
}

function mayForward(action, root) {
  return action?.localName === 'label' && action.control === root;
}

const capabilityQueries = [
  '(pointer: fine)', '(pointer: coarse)', '(pointer: none)', '(any-pointer: fine)', '(any-pointer: coarse)',
  '(hover: hover)', '(hover: none)', '(any-hover: hover)', '(forced-colors: active)',
  '(prefers-reduced-motion: reduce)', '(prefers-color-scheme: dark)',
  '(horizontal-viewport-segments: 2)', '(vertical-viewport-segments: 2)',
];

function view() {
  const v = window.visualViewport;
  return { viewport: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
    visualViewport: v ? { x: v.offsetLeft, y: v.offsetTop, width: v.width, height: v.height, scale: v.scale } : null,
    scroll: { x: scrollX, y: scrollY }, devicePixelRatio,
    maxTouchPoints: navigator.maxTouchPoints, media: Object.fromEntries(capabilityQueries.map(query => [query, matchMedia(query).matches])) };
}

function boxes(root, options) {
  const visual = options.visual ? one(options.visual) : root;
  const hit = options.hit ? one(options.hit) : root;
  const shell = options.shell ? one(options.shell) : null;
  return { operation: { element: identity(root), layout: box(root), offsetWidth: root.offsetWidth,
    offsetHeight: root.offsetHeight, fragments: [...root.getClientRects()].map(r => rect(r.left, r.top, r.right, r.bottom)) },
    visual: { element: identity(visual), box: box(visual), visibility: visibilityElement(visual) },
    content: { element: identity(visual), box: contentBox(visual) },
    hitDeclaration: { element: identity(hit), box: box(hit) },
    shell: shell ? { element: identity(shell), box: box(shell) } : null };
}

function geometry(root, options) {
  const observed = { ...boxes(root, options), view: view(), computed: {
    direction: getComputedStyle(root).direction, boxSizing: getComputedStyle(root).boxSizing,
  } };
  const expected = { family: options.family, density: options.density, height: options.height,
    toleranceCssPx: allowance, heightPolicy: options.minimumHeight ? 'minimum' : 'nominal', comparison: 'actual visual element; operation and shell measured independently' };
  if (observed.visual.visibility.unsupported.length) {
    return outcome('UNSUPPORTED', 'Visual box geometry is outside the supported measurement model', expected, observed);
  }
  if (!observed.visual.visibility.visible || observed.operation.layout.width <= 0 || !observed.operation.layout.height ||
      observed.visual.box.width <= 0 || !observed.visual.box.height) {
    return outcome('FAIL', 'A required operation or visual box has no measurable visible area', expected, observed);
  }
  if (options.visual && !root.contains(one(options.visual))) {
    return outcome('ERROR', 'Declared visual element must belong to the measured operation', expected, observed);
  }
  if (options.shell && (!one(options.shell).contains(root) || one(options.shell) === root)) {
    return outcome('ERROR', 'Declared shell must be an ancestor distinct from the operation', expected, observed);
  }
  const peers = (options.peers ?? []).map(selector => ({
    selector, height: box(one(selector)).height,
  }));
  observed.peers = peers;
  const densityPass = [observed.visual.box.height, ...peers.map(peer => peer.height)]
    .every(height => options.minimumHeight ? height >= options.height - allowance : Math.abs(height - options.height) <= allowance);
  let reflowPass = true;
  if (options.reflow) {
    expected.reflow = options.reflow;
    const operation = observed.operation.layout;
    const peer = box(one(options.reflow.peer));
    const separator = options.reflow.separator ? box(one(options.reflow.separator)) : null;
    const rtl = observed.computed.direction === 'rtl';
    const inlineGap = rtl ? operation.left - peer.right : peer.left - operation.right;
    const inlineOverlap = Math.min(operation.bottom, peer.bottom) - Math.max(operation.top, peer.top);
    const blockGap = peer.top - operation.bottom;
    const separatorPresent = Boolean(separator?.width && separator?.height);
    const inlineStart = rtl ? peer.right : operation.right;
    const inlineEnd = rtl ? operation.left : peer.left;
    observed.reflow = { peer, separator, separatorPresent, inlineGap, inlineOverlap, blockGap };
    if (options.reflow.arrangement === 'inline') {
      reflowPass = inlineGap >= 0 && inlineOverlap > 0 && peer.width > 0 && (!separator || (separatorPresent &&
        separator.left >= inlineStart - allowance && separator.right <= inlineEnd + allowance));
    } else {
      reflowPass = blockGap >= 0 && !separatorPresent;
    }
  }
  const pass = densityPass && reflowPass;
  return outcome(pass ? 'PASS' : 'FAIL', pass ? 'The declared visual density and applicable reflow match the measured operation' :
    'The measured visual box, peer, or reflow differs from its declared geometry', expected, observed);
}

function contentGeometry(root, options) {
  const measuredBoxes = boxes(root, options);
  const target = options.content ? one(options.content) : root;
  const expected = { usableBox: measuredBoxes.content.box, minimumGap: options.minimumGap ?? 0,
    iconKinds: ['decorative', 'action'], textMeasuredAs: 'Content Contract DOM fragment and clipping facts' };
  if (!root.contains(target)) return outcome('ERROR', 'Content selector is outside the operation', expected, measuredBoxes);
  const content = visibilityText(target, { includeVisibleText: true, documentBounds: true,
    exclude: node => Boolean(node.closest('svg,[aria-hidden=true]')) });
  // Omit live DOM Text objects from the serialized evidence.
  const { nodes: _nodes, ...text } = content;
  const icons = (options.icons ?? []).map(({ selector, kind }) => {
    const icon = one(selector);
    return { selector, kind, element: identity(icon), box: box(icon), visibility: visibilityElement(icon),
      owner: identity(owner(icon, root)), sameOperation: owner(icon, root) === root,
      independent: icon !== root && icon.matches(actions) && owner(icon, root) === icon };
  });
  const observed = { ...measuredBoxes, text, icons, geometry: 'layout fragments; glyph ink and raster paint are outside this rule', view: view() };
  if (text.unsupported.length || icons.some(icon => icon.visibility.unsupported.length)) {
    return outcome('UNSUPPORTED', 'Content or icon clipping uses geometry outside the shared visibility model', expected, observed);
  }
  if (!text.fragments.length && !icons.length) {
    return outcome('NOT_TESTED', 'No DOM text fragments or declared icon boxes; native value paint needs a specialized observation', expected, observed);
  }
  const iconFailure = icons.some(icon => !icon.visibility.visible ||
    (icon.kind === 'decorative' ? !icon.sameOperation || !contains(expected.usableBox, icon.box) : !icon.independent));
  const clipping = text.fragments.some(fragment => !fragment.complete ||
    fragment.rect.left < expected.usableBox.left - allowance || fragment.rect.right > expected.usableBox.right + allowance ||
    fragment.rect.top < measuredBoxes.visual.box.top - allowance || fragment.rect.bottom > measuredBoxes.visual.box.bottom + allowance);
  const interference = text.fragments.some(fragment => icons.some(icon => overlaps(fragment.rect, inset(icon.box, -expected.minimumGap))));
  const requiredTextMissing = options.content && !text.fragments.length;
  const failed = requiredTextMissing || iconFailure || clipping || interference || text.missing.length > 0;
  return outcome(failed ? 'FAIL' : 'PASS', failed ? 'Declared control text or icons are clipped, overlapping, missing, or incorrectly owned' :
    'Measured DOM text fragments and declared icon boxes fit their supported layout bounds', expected, observed);
}

function nativeArrow(root, options) {
  if (root.localName !== 'select' || root.multiple || root.size > 1) return null;
  return options.arrow ? one(options.arrow) : null;
}

function selectGeometry(root, options) {
  const expected = { minimumGap: options.minimumGap ?? 4, model: 'single select with author-defined inline-end arrow and padding' };
  if (root.localName !== 'select' || root.multiple || root.size > 1) {
    return outcome('N/A', 'The operation is not a native single-select trigger', expected, { element: identity(root) });
  }
  const arrow = nativeArrow(root, options);
  const style = getComputedStyle(root);
  const observed = { ...boxes(root, options), appearance: style.appearance, direction: style.direction,
    value: root.value, optionText: root.selectedOptions[0]?.label ?? null, view: view() };
  if (!arrow || style.appearance !== 'none') {
    return outcome('UNSUPPORTED', 'User-agent decoration geometry is not exposed as an inspectable author-controlled rectangle', expected, observed);
  }
  const decoration = visibilityElement(arrow);
  observed.arrow = { identity: identity(arrow), ...decoration };
  if (!decoration.visible) {
    return outcome('FAIL', 'The declared author-drawn arrow has no visible rectangle', expected, observed);
  }
  const text = observed.optionText;
  const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  if (!text) return outcome('NOT_TESTED', 'The current option has no text to measure', expected, observed);
  if (style.writingMode !== 'horizontal-tb' || style.textIndent !== '0px' || style.textTransform !== 'none' ||
      !['normal', '100%'].includes(style.fontStretch) || style.fontVariationSettings !== 'normal' ||
      style.fontFeatureSettings !== 'normal' || !['left', 'right', 'start', 'end'].includes(style.textAlign) ||
      decoration.unsupported.length || observed.visual.visibility.unsupported.length) {
    return outcome('UNSUPPORTED', 'Native select typography or geometry is outside the text budget model', expected, observed);
  }
  const measurement = document.createElement('canvas').getContext('2d');
  if (!measurement) return outcome('UNSUPPORTED', 'Canvas text metrics are unavailable', expected, observed);
  measurement.font = font;
  measurement.direction = style.direction;
  for (const property of ['letterSpacing', 'wordSpacing']) {
    if (['normal', '0px'].includes(style[property])) continue;
    if (!(property in measurement)) return outcome('UNSUPPORTED', `Canvas cannot measure ${property}`, expected, observed);
    measurement[property] = style[property];
  }
  const metrics = measurement.measureText(text);
  const bounds = observed.content.box;
  const rtl = style.direction === 'rtl';
  const rightAligned = style.textAlign === 'right' || (style.textAlign === 'start' && rtl) ||
    (style.textAlign === 'end' && !rtl);
  if (rightAligned !== rtl) return outcome('UNSUPPORTED', 'This model requires text aligned to inline start', expected, observed);
  const arrowBox = decoration.rect;
  const gap = rtl ? bounds.right - metrics.width - arrowBox.right : arrowBox.left - bounds.left - metrics.width;
  const reservedGap = rtl ? bounds.left - arrowBox.right : arrowBox.left - bounds.right;
  observed.textBudget = { font: measurement.font, advanceCssPx: metrics.width, usableCssPx: bounds.width,
    inkLeft: metrics.actualBoundingBoxLeft, inkRight: metrics.actualBoundingBoxRight, gap, reservedGap,
    boundary: 'Canvas advance model for closed current option; user-agent text paint and system picker are outside this observation' };
  const pass = contains(observed.operation.layout, arrowBox) && metrics.width <= bounds.width + allowance &&
    gap >= expected.minimumGap - allowance && reservedGap >= expected.minimumGap - allowance;
  return outcome(pass ? 'PASS' : 'FAIL', pass ? 'Current option advance and the declared arrow reserve fit the supported geometry model' :
    'The author-drawn arrow lacks reserved separation or the current option exceeds the text budget', expected, observed);
}

function hitBox(root, options) {
  const declared = options.hit ? one(options.hit) : root;
  const whole = inset(box(declared), options.inset ?? 0);
  const region = options.region ?? 'full';
  if (region === 'full') return whole;
  const arrow = one(options.arrow);
  const b = box(arrow);
  if (region === 'arrow') return b;
  const rtl = getComputedStyle(root).direction === 'rtl';
  return rtl ? rect(Math.max(whole.left, b.right), whole.top, whole.right, whole.bottom) :
    rect(whole.left, whole.top, Math.min(whole.right, b.left), whole.bottom);
}

function hitAt(root, x, y) {
  const inViewport = x >= 0 && y >= 0 && x < document.documentElement.clientWidth && y < document.documentElement.clientHeight;
  const element = inViewport ? document.elementFromPoint(x, y) : null;
  const action = owner(element, root);
  const forwarding = mayForward(action, root);
  return { x, y, status: !inViewport ? 'unobserved' : action === root ? 'owned' : forwarding ? 'forwarding' : 'different',
    reason: inViewport ? null : 'outside current layout viewport', expected: identity(root),
    elementFromPoint: identity(element), owner: identity(action),
    elementsFromPoint: inViewport ? document.elementsFromPoint(x, y).map(identity) : [] };
}

const maximumStep = 3;
const maximumSamples = 12000;

function hitGrid(root, bounds, shape = 'rectangle') {
  if (!(bounds.width > 0 && bounds.height > 0)) return null;
  const axis = (start, end) => {
    const edge = Math.min(0.25, (end - start) / 4);
    const count = Math.ceil((end - start - 2 * edge) / maximumStep);
    return [...new Set([start + (end - start) / 2,
      ...Array.from({ length: count + 1 }, (_, step) => start + edge + (end - start - 2 * edge) * step / count),
    ])].sort((a, b) => a - b);
  };
  if ((Math.ceil(bounds.width / maximumStep) + 2) * (Math.ceil(bounds.height / maximumStep) + 2) > maximumSamples) return null;
  const xs = axis(bounds.left, bounds.right);
  const ys = axis(bounds.top, bounds.bottom);
  if (shape === 'rectangle') return ys.flatMap(y => xs.map(x => hitAt(root, x, y)));
  const cx = bounds.left + bounds.width / 2;
  const cy = bounds.top + bounds.height / 2;
  const rx = bounds.width / 2 - Math.min(0.75, bounds.width / 4);
  const ry = bounds.height / 2 - Math.min(0.75, bounds.height / 4);
  const interior = ys.flatMap(y => xs.filter(x => Math.hypot((x - cx) / rx, (y - cy) / ry) <= 1)
    .map(x => hitAt(root, x, y)));
  // Sample an inset contour independently of the Cartesian lattice, including
  // all four cardinal edges. A conservative step bound uses the longer radius.
  const count = 4 * Math.ceil(Math.PI * Math.max(rx, ry) / (2 * maximumStep));
  if (count + interior.length > maximumSamples) return null;
  const contour = Array.from({ length: count }, (_, index) => {
    const theta = 2 * Math.PI * index / count;
    return hitAt(root, cx + Math.cos(theta) * rx, cy + Math.sin(theta) * ry);
  });
  return [...interior, ...contour];
}

function hitStatus(root, options) {
  const shape = options.shape ?? 'rectangle';
  const expected = { ownership: identity(root), region: options.region ?? 'full', shape, maximumStepCssPx: maximumStep,
    proof: 'finite lattice, center and shape-specific edge-inset probes; interstitial paint and untested actions remain unobserved' };
  if (inactive(root)) return outcome('N/A', 'The operation is declared inactive; disabled behavior belongs to the state rule', expected, { view: view() });
  const bounds = hitBox(root, options);
  const samples = hitGrid(root, bounds, shape);
  const observed = { bounds, samples, view: view() };
  if (!samples) return outcome('UNSUPPORTED', 'Invalid or too large declared region for the fixed sampling resolution', expected, observed);
  const failures = samples.filter(sample => sample.status === 'different').length;
  const missing = samples.filter(sample => sample.status === 'unobserved' || sample.status === 'forwarding').length;
  if (failures) return outcome('FAIL', 'At least one sampled point resolves to a different operation', expected, { ...observed, failures, missing });
  if (missing) return outcome('NOT_TESTED', 'One or more points are outside the viewport or require trusted label forwarding evidence', expected, { ...observed, failures, missing });
  return outcome('PASS', 'The expected operation owned all declared sampled points', expected, observed);
}

function simpleRectangle(element) {
  const style = getComputedStyle(element);
  const radii = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomLeftRadius, style.borderBottomRightRadius];
  return radii.every(radius => radius.split(/\s+/).every(value => parseFloat(value) === 0)) &&
    element.getClientRects().length === 1;
}

function hitSize(root, options) {
  const minimum = options.level === 'enhanced' || options.level === 'touch' ? 44 : 24;
  const level = options.level ?? 'minimum';
  const expected = { cssSquare: minimum, level, spacing: minimum === 24 ?
    '24px center separation between undersized rectangles and 12px point-to-other-rectangle distance' : 'no spacing substitute' };
  if (inactive(root)) return outcome('N/A', 'An inactive control has no current operable target', expected, {});
  const bounds = hitBox(root, options);
  const observed = { bounds, visual: box(options.visual ? one(options.visual) : root), view: view(),
    nonAutomatedExceptions: ['equivalent', 'inline', 'user-agent control', 'essential'] };
  if (level === 'touch' && !observed.view.media['(any-pointer: coarse)']) {
    return outcome('N/A', 'The current environment does not report a coarse pointer', expected, observed);
  }
  const style = getComputedStyle(root);
  const rounded = /^\d+(?:\.\d+)?px$/.test(style.borderRadius) && root.getClientRects().length === 1 &&
    (!style.cornerShape || ['round', 'superellipse(1)'].includes(style.cornerShape)) &&
    (root.currentCSSZoom ?? 1) === 1;
  if ((!simpleRectangle(root) && !rounded) || options.hit || options.inset || options.arrow || visibilityElement(root).unsupported.length) {
    return outcome('UNSUPPORTED', 'Size requires one rectangle or uniform circular corners in CSS pixels', expected, observed);
  }
  // CSS scales overlapping radii. By symmetry the centered square has the most clearance.
  const { width, height } = bounds;
  const radius = rounded ? Math.min(parseFloat(style.borderRadius), width / 2, height / 2) : 0;
  observed.radius = radius;
  const corner = Math.hypot(Math.max(0, radius - (width - minimum) / 2), Math.max(0, radius - (height - minimum) / 2));
  if (width >= minimum && height >= minimum && corner <= radius) {
    const cx = (bounds.left + bounds.right) / 2;
    const cy = (bounds.top + bounds.bottom) / 2;
    observed.square = rect(cx - minimum / 2, cy - minimum / 2, cx + minimum / 2, cy + minimum / 2);
    observed.samples = hitGrid(root, observed.square);
    if (!observed.samples) return outcome('UNSUPPORTED', 'Cannot sample the candidate square', expected, observed);
    if (observed.samples.some(sample => sample.status === 'unobserved')) {
      return outcome('NOT_TESTED', 'The candidate square is partly outside the measured viewport', expected, observed);
    }
    if (observed.samples.some(sample => sample.status !== 'owned')) {
      return outcome('NOT_TESTED', 'The central square was interrupted; the algorithm did not prove a qualifying alternate square', expected, observed);
    }
    return outcome('PASS', 'The candidate square fits the declared shape and all square probes are owned', expected, observed);
  }
  if (minimum !== 24) {
    return outcome('FAIL', 'The declared target cannot contain the applicable square', expected, observed);
  }
  if (radius) return outcome('UNSUPPORTED', 'The square does not fit and spacing is only measured for rectangles', expected, observed);
  if (!options.spacingScope) return outcome('NOT_TESTED', 'An undersized target needs an explicit neighbor inventory scope', expected, observed);
  const scope = one(options.spacingScope);
  if (!scope.contains(root)) return outcome('ERROR', 'Spacing inventory scope does not contain the measured operation', expected, observed);
  const cx = (bounds.left + bounds.right) / 2;
  const cy = (bounds.top + bounds.bottom) / 2;
  observed.samples = hitGrid(root, bounds);
  if (!observed.samples?.every(sample => sample.status === 'owned')) {
    return outcome('NOT_TESTED', 'The target rectangle was not continuously available at the measured lattice', expected, observed);
  }
  observed.inventoryScope = options.spacingScope;
  observed.neighbors = [...document.querySelectorAll(options.neighborSelector ? `${actions},${options.neighborSelector}` : actions)]
    .filter(node => node !== root && !disabled(node) && !(node.localName === 'label' && node.control === root))
    .map(element => ({ element, bounds: box(element) }))
    .filter(({ bounds: b }) => b.width > 0 && b.height > 0 &&
      cx >= b.left - 24 && cx <= b.right + 24 && cy >= b.top - 24 && cy <= b.bottom + 24)
    .flatMap(({ element, bounds: b }) => {
      const style = getComputedStyle(element);
      const samples = hitGrid(element, b);
      // A child can restore pointer events. Opacity alone never removes a hit target.
      if ((style.visibility !== 'visible' || style.pointerEvents === 'none') &&
          samples?.every(sample => sample.status === 'different')) return [];
      return [{
        element: identity(element), bounds: b, insideInventory: scope.contains(element),
        rectangle: simpleRectangle(element) && !visibilityElement(element).unsupported.length &&
          samples?.every(sample => sample.status === 'owned') === true,
        axisDistance: Math.hypot(Math.max(b.left - cx, 0, cx - b.right), Math.max(b.top - cy, 0, cy - b.bottom)),
        centerDistance: Math.hypot(cx - (b.left + b.right) / 2, cy - (b.top + b.bottom) / 2),
        undersized: b.width < 24 || b.height < 24,
      }];
    });
  const possibleConflicts = observed.neighbors.filter(candidate => candidate.axisDistance < 12 ||
    (candidate.undersized || !candidate.rectangle) && candidate.centerDistance < 24);
  if (possibleConflicts.some(candidate => candidate.rectangle && candidate.insideInventory)) {
    return outcome('FAIL', 'An adjacent rectangular inventory target intersects the spacing requirement', expected, observed);
  }
  if (possibleConflicts.length || observed.neighbors.some(candidate => !candidate.insideInventory)) {
    return outcome('NOT_TESTED', 'A nearby target has uncertain ownership, shape, or inventory coverage', expected, observed);
  }
  return outcome('PASS', 'The undersized sampled rectangle meets the measured spacing-inventory boundary', expected, observed);
}

function readProperty(element, property) {
  if (property === 'textContent') return element.textContent.trim();
  if (['checked', 'value', 'selectedIndex', 'readOnly', 'disabled'].includes(property)) return element[property] ?? null;
  return element.getAttribute(property);
}

function point(root, options) {
  const b = hitBox(root, options);
  const x = b.left + (options.point?.x ?? 0.5) * b.width;
  const y = b.top + (options.point?.y ?? 0.5) * b.height;
  return { ...hitAt(root, x, y), bounds: b };
}

let probeKey = '__tsControlInputProbe';

function beginProbe(root, options) {
  if (window[probeKey]) throw new Error('An input probe is still active');
  const hits = [];
  const types = ['pointerdown', 'pointerup', 'touchstart', 'click', 'keydown', 'focusin', 'input', 'change'];
  const listener = event => {
    const currentPoint = 'clientX' in event ? { x: event.clientX, y: event.clientY } :
      event.changedTouches?.length ? { x: event.changedTouches[0].clientX, y: event.changedTouches[0].clientY } : null;
    const action = owner(event.target, root);
    hits.push({ event, type: event.type, trusted: event.isTrusted, time: event.timeStamp, point: currentPoint,
      key: event.key ?? null, altKey: event.altKey ?? false, pointerType: event.pointerType ?? null, target: identity(event.target),
      owner: identity(action), owned: action === root, forwarding: mayForward(action, root),
      path: event.composedPath().filter(node => node instanceof Element).map(identity), active: identity(document.activeElement),
      scroll: { x: scrollX, y: scrollY }, operationBox: box(root),
      stack: currentPoint ? hitAt(root, currentPoint.x, currentPoint.y) : null,
    });
  };
  for (const type of types) document.addEventListener(type, listener, true);
  window[probeKey] = { hits, listener, types };
  return probeSnapshot(root, options);
}

function focusStyle(root) {
  const style = getComputedStyle(root);
  return { active: document.activeElement === root, focusVisible: root.matches(':focus-visible'), element: identity(root),
    outline: { style: style.outlineStyle, color: style.outlineColor, width: parseFloat(style.outlineWidth),
      offset: parseFloat(style.outlineOffset) }, visual: visibilityElement(root), box: box(root), boxShadow: style.boxShadow };
}

function probeSnapshot(root, options) {
  const result = { active: identity(document.activeElement), focused: document.activeElement === root, view: view(),
    operation: identity(root), focus: focusStyle(root), inactive: inactive(root),
    select: root.localName === 'select' ? { value: root.value, selectedIndex: root.selectedIndex,
      options: [...root.options].map(option => ({ value: option.value, label: option.label, disabled: option.matches(':disabled') })) } : null,
    outcome: options.outcome ? readProperty(one(options.outcome.selector), options.outcome.property) : null,
    point: typeof options.input === 'string' ? point(root, options) : null };
  return result;
}

function endProbe(root, options) {
  const probe = window[probeKey];
  if (!probe) return { snapshot: null, events: [] };
  for (const type of probe.types) document.removeEventListener(type, probe.listener, true);
  delete window[probeKey];
  return { snapshot: probeSnapshot(root, options),
    events: probe.hits.map(({ event, ...sample }) => ({ ...sample, defaultPrevented: event.defaultPrevented })) };
}

function focusPlan(root) {
  const bounds = box(root);
  const host = view().viewport;
  const pad = 17;
  const left = Math.max(0, Math.floor(bounds.left) - pad);
  const right = Math.min(host.width, Math.ceil(bounds.right) + pad);
  const top = Math.max(0, Math.floor(bounds.top) - pad);
  const bottom = Math.min(host.height, Math.ceil(bounds.bottom) + pad);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

async function focusPixels(root, { before, after, hidden, clip, bounds, outline }) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !window.createImageBitmap) return null;
  const decode = async png => {
    const blob = new Blob([Uint8Array.from(atob(png), ch => ch.charCodeAt(0))], { type: 'image/png' });
    const bitmap = await createImageBitmap(blob);
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  };
  const b = await decode(before);
  const a = await decode(after);
  if (a.width !== b.width || a.height !== b.height) return null;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = outline.color;
  ctx.fillRect(0, 0, 1, 1);
  const rgba = [...ctx.getImageData(0, 0, 1, 1).data];
  const distance = outline.offset + outline.width / 2;
  const ratios = [0.25, 0.5, 0.75];
  const plan = ratios.flatMap(fraction => {
    const cx = bounds.left + bounds.width * fraction;
    const cy = bounds.top + bounds.height * fraction;
    return [
      { side: 'top', x: cx, y: bounds.top - distance },
      { side: 'bottom', x: cx, y: bounds.bottom + distance },
      { side: 'left', x: bounds.left - distance, y: cy },
      { side: 'right', x: bounds.right + distance, y: cy },
    ];
  });
  const pointPixels = point => {
    const x = Math.floor(point.x - clip.x);
    const y = Math.floor(point.y - clip.y);
    if (x < 0 || y < 0 || x >= a.width || y >= a.height) return { ...point, status: 'unobserved' };
    const position = (y * a.width + x) * 4;
    const before = [...b.data.slice(position, position + 4)];
    const after = [...a.data.slice(position, position + 4)];
    const alpha = rgba[3] / 255;
    const expected = [...rgba.slice(0, 3).map((value, index) => Math.round(value * alpha + before[index] * (1 - alpha))), 255];
    return { ...point, before, after, expected,
      status: expected.every((value, index) => Math.abs(value - after[index]) <= 2) &&
        after.some((value, index) => Math.abs(value - before[index]) > 2) ? 'visible-outline-ink' : 'no-outline-ink' };
  };
  const pixels = { colorspace: 'canvas sRGB', expectedInk: rgba, plan: plan.map(pointPixels) };
  if (hidden) {
    const h = await decode(hidden);
    if (h.width !== a.width || h.height !== a.height) return null;
    let comparedPixels = 0;
    let contributingPixels = 0;
    for (let y = Math.ceil(bounds.top - clip.y); y < Math.floor(bounds.bottom - clip.y); y++) {
      for (let x = Math.ceil(bounds.left - clip.x); x < Math.floor(bounds.right - clip.x); x++) {
        const offset = (y * a.width + x) * 4;
        comparedPixels++;
        if ([0, 1, 2].some(channel => Math.abs(a.data[offset + channel] - h.data[offset + channel]) > 2)) contributingPixels++;
      }
    }
    pixels.component = { comparedPixels, contributingPixels,
      method: 'Focused screenshot versus paint-only opacity-zero diagnostic; no programmatic focus or input' };
  }
  return pixels;
}

function focusClearance(root, { neighbors }) {
  const focused = focusStyle(root);
  const expected = { criterion: 'Tight Surface 2px outline and 3px offset; adjacent gap strictly greater than actual outward reach',
    referenceReach: 5 };
  const observed = { focused, neighbors: [], view: view() };
  if (!focused.active || !focused.focusVisible) {
    return outcome('FAIL', 'The declared operation is not the active keyboard focus-visible element', expected, observed);
  }
  if (!neighbors?.length) return outcome('NOT_TESTED', 'No adjoining surfaces were declared for clearance measurement', expected, observed);
  if (focused.outline.style !== 'solid' || !(focused.outline.width > 0) || focused.visual.unsupported.length) {
    return outcome('UNSUPPORTED', 'Clearance cannot be calculated for the current unmodeled focus indicator', expected, observed);
  }
  const b = focused.box;
  const outward = Math.max(0, focused.outline.width + focused.outline.offset);
  observed.outwardReach = outward;
  observed.neighbors = neighbors.map(selector => {
    const element = one(selector);
    const n = box(element);
    const dx = Math.max(n.left - b.right, b.left - n.right, 0);
    const dy = Math.max(n.top - b.bottom, b.top - n.bottom, 0);
    return { element: identity(element), box: n, visibility: visibilityElement(element), axisGap: Math.max(dx, dy),
      overlapsIndicatorBounds: overlaps(n, inset(b, -outward)) };
  });
  if (observed.neighbors.some(neighbor => !neighbor.visibility.visible || neighbor.visibility.unsupported.length)) {
    return outcome('NOT_TESTED', 'At least one declared adjacent surface lacks visible supported geometry', expected, observed);
  }
  const pass = observed.neighbors.every(neighbor => neighbor.axisGap > outward);
  return outcome(pass ? 'PASS' : 'FAIL', pass ? 'The observed outline bounds have strict clearance to each measured surface' :
    'An observed outline reaches an adjacent surface or its bounds', expected, observed);
}

function measurement(action, root, options) {
  switch (action) {
    case 'geometry': return geometry(root, options);
    case 'content': return contentGeometry(root, options);
    case 'selectGeometry': return selectGeometry(root, options);
    case 'hit': return hitStatus(root, options);
    case 'hitSize': return hitSize(root, options);
    case 'beginProbe': return beginProbe(root, options);
    case 'endProbe': return endProbe(root, options);
    case 'snapshot': return probeSnapshot(root, options);
    case 'focusPlan': return focusPlan(root);
    case 'focusPixels': return focusPixels(root, options);
    case 'hidePaint': {
      const previous = { value: root.style.getPropertyValue('opacity'), priority: root.style.getPropertyPriority('opacity'),
        hadStyle: root.hasAttribute('style') };
      root.style.setProperty('opacity', '0', 'important');
      return { ...previous, computed: getComputedStyle(root).opacity };
    }
    case 'restorePaint': {
      if (options.value) root.style.setProperty('opacity', options.value, options.priority);
      else root.style.removeProperty('opacity');
      if (!options.hadStyle && !root.getAttribute('style')) root.removeAttribute('style');
      return null;
    }
    case 'focusClearance': return focusClearance(root, options);
    default: throw new Error(`Unknown measurement action: ${action}`);
  }
}
