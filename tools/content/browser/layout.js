const layoutEpsilon = 1;
const layoutNonempty = (value) => typeof value === "string" && value.trim().length > 0;
const layoutCropped = (rect, visible) => visibilityCropped(rect, visible, layoutEpsilon);

function layoutPick(root, selector) {
  if (!layoutNonempty(selector)) throw new Error("A nonempty CSS selector is required");
  const matches = root.querySelectorAll(selector);
  if (matches.length !== 1) throw new Error(`Selector ${selector} matched ${matches.length} descendants; expected one`);
  return matches[0];
}

function layoutKnownOptions(options, keys) {
  for (const key of Object.keys(options)) {
    if (!keys.includes(key)) throw new Error(`Unknown option: ${key}`);
  }
}

function layoutIntent(options) {
  if (!layoutNonempty(options.reason) || !layoutNonempty(options.evidence)) {
    throw new Error("The scoped presentation strategy requires reason and evidence");
  }
  return { reason: options.reason, evidence: options.evidence, review: "caller-declared; independent review pending" };
}

function layoutTextEvidence({ fragments, hidden, unsupported, missing, omitted, obstructions, complete }) {
  return { fragments, hidden, unsupported, missing, omitted, obstructions, complete };
}

function layoutAuxiliary(target, declarations = []) {
  if (!Array.isArray(declarations)) throw new Error("auxiliary must be a list of scoped text exclusions");
  return declarations.map((item) => {
    layoutKnownOptions(item, ["selector", "reason", "evidence"]);
    const element = layoutPick(target, item.selector);
    return { element, selector: item.selector, ...layoutIntent(item) };
  });
}

function layoutGeneratedText(target) {
  return ["::before", "::after"].some((pseudo) => {
    const style = getComputedStyle(target, pseudo);
    return style.display !== "none" && /^".+"$/.test(style.content);
  });
}

function layoutViewport(x = true, y = false) {
  return {
    element: "layout-viewport", kind: "viewport", x, y,
    rect: { left: 0, top: 0, right: document.documentElement.clientWidth, bottom: document.documentElement.clientHeight },
  };
}

function layoutNearestScroller(target) {
  for (let ancestor = target; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    if (visibilityScrollable.has(style.overflowX) || visibilityScrollable.has(style.overflowY)) return ancestor;
  }
  return null;
}

function layoutGroupLine(lines, rect) {
  const match = lines.find((line) => Math.min(line.bottom, rect.bottom) - Math.max(line.top, rect.top) >
    Math.min(line.bottom - line.top, rect.bottom - rect.top) / 2);
  if (match) return match;
  const line = { top: rect.top, bottom: rect.bottom, graphemes: 0 };
  lines.push(line);
  return line;
}

function layoutWrapPolicy(nodes, options) {
  const unbroken = (options.unbroken ?? []).map((token) => ({ token, matches: [] }));
  const lines = [];
  for (const node of nodes) {
    for (const entry of unbroken) {
      for (let start = node.data.indexOf(entry.token); start !== -1; start = node.data.indexOf(entry.token, start + entry.token.length)) {
        const matchLines = [];
        for (const rect of visibilityRange(node, start, start + entry.token.length)) layoutGroupLine(matchLines, rect);
        entry.matches.push({ lineCount: matchLines.length, lines: matchLines });
      }
    }
    if (options.minLastLineGraphemes !== undefined) {
      const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
      for (const { index, segment } of segmenter.segment(node.data)) {
        if (!segment.trim()) continue;
        const [rect] = visibilityRange(node, index, index + segment.length);
        if (rect) layoutGroupLine(lines, rect).graphemes += 1;
      }
    }
  }
  lines.sort((first, second) => first.top - second.top);
  return { unbroken, lines };
}

function layoutResult(status, expected, observed, reason) {
  return { status, expected, observed, reason };
}

function layoutTextGeometry(root, options) {
  layoutKnownOptions(options, ["target", "policy", "reason", "evidence", "maxWidth", "alternative", "unbroken", "minLastLineGraphemes", "auxiliary"]);
  const policy = options.policy ?? "wrap";
  if (!["wrap", "ellipsis", "local-scroll", "responsive-hidden", "disclosure", "state-hidden"].includes(policy)) throw new Error("Unknown text presentation policy");
  if (policy !== "responsive-hidden" && ("maxWidth" in options || "alternative" in options)) {
    throw new Error("maxWidth and alternative apply only to responsive-hidden");
  }
  if (policy === "wrap" && ("reason" in options || "evidence" in options)) {
    throw new Error("A scoped declaration must name its presentation strategy");
  }
  if (["ellipsis", "local-scroll", "state-hidden"].includes(policy) && ("unbroken" in options || "minLastLineGraphemes" in options)) {
    throw new Error("Declared line constraints apply to complete text presentations");
  }
  if (options.unbroken !== undefined &&
      (!Array.isArray(options.unbroken) || !options.unbroken.length || options.unbroken.some((token) => !layoutNonempty(token)))) {
    throw new Error("unbroken must be a nonempty array of literal text tokens");
  }
  if (options.minLastLineGraphemes !== undefined &&
      (!Number.isInteger(options.minLastLineGraphemes) || options.minLastLineGraphemes < 1)) {
    throw new Error("minLastLineGraphemes must be a positive integer");
  }
  if (options.minLastLineGraphemes && typeof Intl.Segmenter !== "function") {
    return layoutResult("UNSUPPORTED", { policy }, { segmenterAvailable: false }, "Grapheme segmentation unavailable");
  }
  const expected = { policy, toleranceCssPx: layoutEpsilon, target: options.target ?? "(scope)", unbroken: options.unbroken,
    minLastLineGraphemes: options.minLastLineGraphemes, intent: policy === "wrap" ? null : layoutIntent(options) };
  const target = options.target === undefined ? root : layoutPick(root, options.target);
  const auxiliary = layoutAuxiliary(target, options.auxiliary);
  if (auxiliary.length) expected.auxiliary = auxiliary.map(({ element, ...declaration }) => declaration);
  const exclude = (owner) => auxiliary.some(({ element }) => element.contains(owner));
  const tolerance = layoutEpsilon;
  const viewport = layoutViewport();
  const hiddenBy = visibilityHidden(target);
  const width = document.documentElement.clientWidth;
  if (policy === "responsive-hidden") {
    if (!Number.isInteger(options.maxWidth) || options.maxWidth < 1) throw new Error("responsive-hidden requires a positive maxWidth");
    const alt = layoutPick(root, options.alternative);
    if (alt === target || alt.contains(target) || target.contains(alt)) throw new Error("The alternative must be a separate presentation");
    Object.assign(expected, { maxWidth: options.maxWidth, alternative: options.alternative });
    if (hiddenBy) {
      const measured = visibilityText(alt, { constraints: [viewport], documentBounds: true, tolerance, probeObstruction: true });
      const observed = { width, hiddenBy, alternative: layoutTextEvidence(measured) };
      if (width > options.maxWidth) return layoutResult("FAIL", expected, observed, "Content is hidden outside its declared breakpoint");
      if (measured.unsupported.length) return layoutResult("UNSUPPORTED", expected, observed, "Alternative uses unsupported clipping geometry");
      const clone = target.cloneNode(true);
      for (const { selector } of auxiliary) clone.querySelector(selector)?.remove();
      const complete = measured.complete;
      const equivalent = clone.textContent.trim().replace(/\s+/g, " ") === alt.textContent.trim().replace(/\s+/g, " ");
      observed.exactTextEquivalent = equivalent;
      return layoutResult(complete && equivalent ? "PASS" : "FAIL", expected, observed,
        complete && equivalent ? "At the declared breakpoint a visible alternative preserves the text" : "Responsive alternative is absent, clipped, or changes the declared text");
    }
  }
  if (policy === "disclosure") {
    const details = target.closest("details");
    const summary = details && [...details.children].find((child) => child.localName === "summary");
    if (!details || !summary || !root.contains(details) || target.contains(summary) || summary.contains(target)) {
      throw new Error("disclosure requires a prose target inside a scoped native details element with summary");
    }
    const label = visibilityText(summary, { constraints: [viewport], documentBounds: true, tolerance, probeObstruction: true });
    const observed = { details: visibilityName(details), open: details.open, hiddenBy, summary: layoutTextEvidence(label) };
    if (label.unsupported.length) return layoutResult("UNSUPPORTED", expected, observed, "Disclosure summary uses unsupported clipping geometry");
    if (!label.complete) {
      return layoutResult("FAIL", expected, observed, "The disclosure lacks a complete visible summary");
    }
    if (!details.open && hiddenBy) {
      return layoutResult("N/A", expected, observed, "The declared title is visible while its native disclosure is closed");
    }
  }
  const style = getComputedStyle(target);
  const scroller = policy === "local-scroll" ? layoutNearestScroller(target) : null;
  if (scroller && !root.contains(scroller)) throw new Error("The declared local scroller must be inside the rule scope");
  const scopeBox = visibilityClientBox(root);
  const scopeConstraint = { element: visibilityName(root), kind: "content-scope", x: true, y: false, rect: scopeBox };
  const raw = visibilityText(target, { constraints: [viewport, scopeConstraint], documentBounds: true, exclude, tolerance, probeObstruction: true });
  const observed = { width, text: layoutTextEvidence(raw), cssTextOverflow: style.textOverflow, cssWhiteSpace: style.whiteSpace,
    cssOverflowX: style.overflowX, cssOverflowY: style.overflowY, scopeBox, hiddenBy };
  if (policy === "state-hidden") {
    if (raw.unsupported.length) return layoutResult("UNSUPPORTED", expected, observed, "Hidden state uses unsupported paint");
    if (raw.fragments.some(({ visible }) => visibilityVisible(visible))) {
      return layoutResult("FAIL", expected, observed, "Content declared absent from this state is visible");
    }
    if (raw.missing.length || (!raw.hidden.length && !raw.fragments.length)) {
      return layoutResult("NOT_TESTED", expected, observed, "There is no complete evidence of the declared hidden state");
    }
    return layoutResult("N/A", expected, observed, "The declared state leaves the selected content hidden");
  }
  if (raw.hidden.length) return layoutResult("FAIL", expected, observed, "Text required by the presentation is hidden");
  if (raw.unsupported.length) return layoutResult("UNSUPPORTED", expected, observed, "Painting uses unsupported clipping geometry");
  if (raw.obstructions.length) return layoutResult("NOT_TESTED", expected, observed, "A distinct painted layer intersects the sampled text");
  if (!raw.fragments.length && layoutGeneratedText(target)) {
    return layoutResult("UNSUPPORTED", expected, observed, "Generated text is outside DOM Range measurement");
  }
  if (raw.missing.length || !raw.fragments.length) {
    return layoutResult("NOT_TESTED", expected, observed, "Required DOM text lacks measurable Range rectangles");
  }
  const clipped = raw.fragments.filter(({ complete }) => !complete);
  observed.clippedCount = clipped.length;
  if (policy === "ellipsis" && clipped.length) {
    const validEllipsis = style.textOverflow === "ellipsis" && ["nowrap", "pre"].includes(style.whiteSpace) &&
      ["hidden", "clip"].includes(style.overflowX);
    if (!validEllipsis) return layoutResult("FAIL", expected, observed, "Clipping lacks the declared CSS ellipsis");
    const usesTargetClip = clipped.every(({ rect, clips, visible }) => {
      const targetClip = clips.find(({ declaredTarget }) => declaredTarget);
      if (!targetClip || !visibilityVisible(visible)) return false;
      const intended = visibilityApplyClips(rect, [targetClip]);
      return !layoutCropped(intended, visible) &&
        Math.max(0, visible.top - rect.top, rect.bottom - visible.bottom) <= layoutEpsilon;
    });
    if (usesTargetClip) return layoutResult("PASS", expected, observed, "A rendered single line is shortened by its declared ellipsis container");
  }
  if (scroller) {
    const client = visibilityClientBox(scroller);
    observed.localScroller = {
      element: visibilityName(scroller), client, scrollWidth: scroller.scrollWidth, scrollHeight: scroller.scrollHeight,
      clientWidth: scroller.clientWidth, clientHeight: scroller.clientHeight,
    };
    if (client.left < -layoutEpsilon || client.right > width + layoutEpsilon) {
      return layoutResult("FAIL", expected, observed, "The local scrollport exceeds the document viewport");
    }
    if (clipped.length) {
      // A child scroller is evaluated by the reachability rule. Clipping inside it still counts.
      const compensated = visibilityText(target, { compensatedScroller: scroller, exclude, tolerance });
      const parentGeometry = visibilityClipRects(scroller.parentElement);
      const clippedPort = layoutCropped(client, visibilityApplyClips(client, parentGeometry.clips));
      observed.localScroller.compensated = layoutTextEvidence(compensated);
      observed.localScroller.clippedPort = clippedPort;
      if (compensated.complete && !clippedPort && !parentGeometry.unsupported) {
        return layoutResult("PASS", expected, observed, "The text extends within a declared local scrollport");
      }
    }
  }
  if (clipped.length) return layoutResult("FAIL", expected, observed, "Text is lost beyond its content scope, viewport, or clipping ancestor");
  const wrapping = layoutWrapPolicy(raw.nodes, options);
  observed.wrapping = wrapping;
  if (wrapping.unbroken.some(({ matches }) => !matches.length || matches.some(({ lineCount }) => lineCount !== 1))) {
    return layoutResult("FAIL", expected, observed, "A declared literal token is missing or splits across rendered lines");
  }
  if (wrapping.lines.length > 1 && wrapping.lines.at(-1).graphemes < options.minLastLineGraphemes) {
    return layoutResult("FAIL", expected, observed, "The final rendered row has fewer graphemes than declared");
  }
  return layoutResult("PASS", expected, observed, "Rendered text fits the measured container or wraps within it");
}

function layoutOverlap(root, options) {
  layoutKnownOptions(options, ["first", "second", "secondKind", "allowed"]);
  const first = layoutPick(root, options.first);
  const second = layoutPick(root, options.second);
  if (first.contains(second) || second.contains(first)) throw new Error("Compared neighbors must have separate rendering scopes");
  const allowance = options.allowed === undefined ? null : layoutIntent(options.allowed);
  if (allowance) layoutKnownOptions(options.allowed, ["reason", "evidence"]);
  const secondKind = options.secondKind ?? "text";
  if (!["text", "box"].includes(secondKind)) throw new Error("secondKind must be text or box");
  const expected = { first: options.first, second: options.second, secondKind, allowance, toleranceCssPx: layoutEpsilon };
  const viewport = layoutViewport();
  const firstText = visibilityText(first, { constraints: [viewport] });
  let secondFragments;
  let secondUnsupported;
  if (secondKind === "text") {
    const secondText = visibilityText(second, { constraints: [viewport] });
    secondFragments = secondText.fragments;
    secondUnsupported = secondText.unsupported;
  } else {
    const { clips, unsupported } = visibilityClipRects(second);
    secondUnsupported = unsupported ? [unsupported] : [];
    const rect = visibilityRect(second.getBoundingClientRect());
    secondFragments = visibilityHidden(second) ? [] : [{ rect, visible: visibilityApplyClips(rect, [...clips, viewport]) }];
  }
  const a = firstText.fragments.filter(({ visible }) => visibilityVisible(visible));
  const b = secondFragments.filter(({ visible }) => visibilityVisible(visible));
  const intersections = [];
  for (const one of a) for (const two of b) {
    const intersection = visibilityIntersect(one.visible, two.visible);
    if (intersection.right - intersection.left > layoutEpsilon &&
        intersection.bottom - intersection.top > layoutEpsilon) intersections.push(intersection);
  }
  const observed = { first: layoutTextEvidence(firstText), second: secondFragments, secondUnsupported, intersections };
  if (firstText.unsupported.length || secondUnsupported.length) {
    return layoutResult("UNSUPPORTED", expected, observed, "One neighbor uses unsupported clipping geometry");
  }
  if (!a.length || !b.length) return layoutResult("NOT_TESTED", expected, observed, "Both neighbors require visible geometry");
  if (intersections.length && !allowance) return layoutResult("FAIL", expected, observed, "Visible neighboring content rectangles intersect");
  return layoutResult("PASS", expected, observed, intersections.length ? "The measured intersection matches a scoped declaration" : "Visible neighboring content rectangles have no intersection");
}

function layoutDocument(root, options) {
  layoutKnownOptions(options, []);
  if (root !== document.documentElement) throw new Error("Document overflow requires the html scope");
  if (!document.scrollingElement) return layoutResult("UNSUPPORTED", {}, { scrollingElement: null }, "Cannot identify document scrolling element");
  const width = root.clientWidth;
  const scrollWidth = Math.max(root.scrollWidth, document.scrollingElement.scrollWidth);
  const overshoot = scrollWidth - width;
  const sources = [];
  if (overshoot > layoutEpsilon) {
    const pending = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    for (let element = pending.nextNode(); element && sources.length < 20; element = pending.nextNode()) {
      if (visibilityHidden(element)) continue;
      const rect = visibilityRect(element.getBoundingClientRect());
      const { clips } = visibilityClipRects(element);
      const visible = visibilityApplyClips(rect, clips);
      if (visible.right + window.scrollX > width + layoutEpsilon) sources.push({ element: visibilityName(element), rect, visible });
    }
  }
  const expected = { viewportWidth: width, toleranceCssPx: layoutEpsilon, documentHorizontallyContained: true };
  const observed = {
    clientWidth: width, scrollWidth, overshoot, rootScrollWidth: root.scrollWidth,
    documentScrollLeft: window.scrollX, innerWidth: window.innerWidth, direction: getComputedStyle(root).direction,
    visualViewportWidth: window.visualViewport?.width ?? null, potentialOverflowSources: sources,
  };
  return layoutResult(overshoot > layoutEpsilon ? "FAIL" : "PASS", expected, observed,
    overshoot > layoutEpsilon ? "The document scrolling extent exceeds its viewport" : "Document content stays within the viewport scrolling extent");
}

function layoutScroll(element, left, top) {
  element.scrollTo({ left, top, behavior: "instant" });
}

function layoutRememberScroll(root) {
  const ancestors = [];
  for (let el = root; el; el = el.parentElement) {
    ancestors.push({ el, left: el.scrollLeft, top: el.scrollTop });
  }
  return ancestors;
}

function layoutReachability(root, options) {
  layoutKnownOptions(options, ["terminal", "expectedText", "axis", "requireOverflow", "occluders", "content", "expectedContent"]);
  const terminal = layoutPick(root, options.terminal);
  const axis = options.axis ?? "x";
  if (!["x", "y"].includes(axis)) throw new Error("Reachability axis must be x or y");
  if (!layoutNonempty(options.expectedText)) throw new Error("An exact expected terminal text is required");
  if (options.requireOverflow !== undefined && typeof options.requireOverflow !== "boolean") throw new Error("requireOverflow must be boolean");
  if (options.occluders !== undefined && (!Array.isArray(options.occluders) || options.occluders.some((item) => !layoutNonempty(item)))) {
    throw new Error("occluders must be a list of document selectors");
  }
  const occluders = (options.occluders ?? []).map((selector) => layoutPick(document, selector));
  if (occluders.some((el) => el.contains(root) || root.contains(el) && el.contains(terminal))) {
    throw new Error("An occluder must be distinct from the covered terminal");
  }
  if (("content" in options) !== ("expectedContent" in options) ||
      ("expectedContent" in options && !layoutNonempty(options.expectedContent))) {
    throw new Error("Whole-content verification requires both content and expectedContent");
  }
  const expected = {
    axis, terminal: options.terminal, text: options.expectedText, requireOverflow: options.requireOverflow ?? false,
    content: options.content, contentText: options.expectedContent, occluders: options.occluders ?? [],
    toleranceCssPx: layoutEpsilon,
  };
  const retained = options.content === undefined ? null : layoutPick(root, options.content);
  const style = getComputedStyle(root);
  const horizontal = axis === "x";
  const extent = horizontal ? root.scrollWidth : root.scrollHeight;
  const size = horizontal ? root.clientWidth : root.clientHeight;
  const maximum = Math.max(0, extent - size);
  const sign = horizontal && style.direction === "rtl" ? -1 : 1;
  const overflow = horizontal ? style.overflowX : style.overflowY;
  const observed = {
    text: terminal.textContent, contentText: retained?.textContent,
    extent, size, maximum, overflow, direction: style.direction, keyboardCandidate: root.tabIndex === 0 && !root.closest("[inert]"),
    samples: [], measurementInput: "programmatic scroll",
    document: { viewportWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth },
  };
  if (observed.text !== options.expectedText || (options.content !== undefined && observed.contentText !== options.expectedContent)) {
    return layoutResult("FAIL", expected, observed, "Retained text differs from the declared content");
  }
  if (visibilityHidden(root) || visibilityHidden(terminal)) return layoutResult("FAIL", expected, observed, "Declared scrollport or terminal is hidden");
  if (observed.document.scrollWidth - observed.document.viewportWidth > layoutEpsilon) {
    return layoutResult("FAIL", expected, observed, "The document has horizontal overflow during the reachability check");
  }
  if (expected.requireOverflow && maximum <= layoutEpsilon) return layoutResult("FAIL", expected, observed, "The required overflow scenario has no scroll range");
  if (maximum > layoutEpsilon && !visibilityScrollable.has(overflow)) {
    return layoutResult("FAIL", expected, observed, "Terminal extent exceeds a scrollport with no user-scrolling overflow policy");
  }
  const previous = layoutRememberScroll(root);
  const [initial] = previous;
  let unsupported = false;
  let uncertain = false;
  try {
    root.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    const setOffset = (offset) => {
      layoutScroll(root, horizontal ? offset : initial.left, horizontal ? initial.top : offset);
    };
    setOffset(0);
    const viewport = layoutViewport(true, true);
    if (retained) {
      // The declared scroller can reveal the content over successive offsets. Its other clips still apply.
      observed.retained = layoutTextEvidence(visibilityText(retained, {
        compensatedScroller: root, tolerance: layoutEpsilon,
      }));
    }
    const portRect = visibilityClientBox(root);
    const terminalRect = terminal.getBoundingClientRect();
    const fitEdge = sign < 0 ? terminalRect.left - portRect.left :
      horizontal ? terminalRect.right - portRect.right : terminalRect.bottom - portRect.bottom;
    const fitAmount = sign * Math.max(0, Math.min(maximum, sign * fitEdge));
    const positions = [...new Set([sign * maximum, fitAmount, fitAmount + (sign * maximum - fitAmount) / 2, 0])];
    for (const position of positions) {
      setOffset(position);
      const offset = horizontal ? root.scrollLeft : root.scrollTop;
      const evidence = visibilityText(terminal, { constraints: [viewport], tolerance: layoutEpsilon });
      if (evidence.unsupported.length) unsupported = true;
      const visible = evidence.complete;
      const hits = visible ? evidence.fragments.flatMap(({ visible }) => visibilityObstructionSamples(visible, terminal)) : [];
      const declaredOccluders = occluders.filter((element) => {
        const { visible: box } = visibilityElement(element, { constraints: [viewport] });
        return box && evidence.fragments.some(({ visible }) => visibilityVisible(visibilityIntersect(box, visible)));
      }).map(visibilityName);
      const obscured = declaredOccluders.length > 0;
      const unexpectedPaint = hits.some(({ coveredBy }) => coveredBy !== null);
      const hitAvailable = hits.length > 0 && hits.every(({ ownerFound }) => ownerFound);
      if (evidence.missing.length || (visible && !obscured && (!hitAvailable || unexpectedPaint))) uncertain = true;
      observed.samples.push({
        requestedOffset: position, actualOffset: offset, port: visibilityClientBox(root),
        text: layoutTextEvidence(evidence), visible, hitAvailable, obscured, declaredOccluders, unexpectedPaint, hits,
      });
    }
  } finally {
    for (const { el, left, top } of previous) {
      if (el.scrollLeft !== left || el.scrollTop !== top) layoutScroll(el, left, top);
    }
    observed.restored = previous.map(({ el, left, top }) => ({
      element: visibilityName(el), left, top, actualLeft: el.scrollLeft, actualTop: el.scrollTop,
    }));
  }
  if (observed.restored.some(({ left, top, actualLeft, actualTop }) => left !== actualLeft || top !== actualTop)) {
    return layoutResult("ERROR", expected, observed, "Could not restore a programmatically measured scroll offset");
  }
  if (unsupported || observed.retained?.unsupported.length) {
    return layoutResult("UNSUPPORTED", expected, observed, "Declared content uses unsupported paint or clipping geometry");
  }
  if (observed.retained?.missing.length) {
    return layoutResult("NOT_TESTED", expected, observed, "The retained content lacks measurable text geometry");
  }
  if (observed.retained && !observed.retained.complete) {
    return layoutResult("FAIL", expected, observed, "Declared content stays hidden or clipped outside the compensated scroll axis");
  }
  observed.observedMaximum = observed.samples.some(({ actualOffset }) => Math.abs(actualOffset - sign * maximum) <= layoutEpsilon);
  if (expected.requireOverflow && !observed.observedMaximum) {
    return layoutResult("NOT_TESTED", expected, observed, "The required scroll range could not be observed at its declared extent");
  }
  if (observed.samples.some(({ visible, hitAvailable, obscured, unexpectedPaint }) => visible && hitAvailable && !obscured && !unexpectedPaint)) {
    return layoutResult("PASS", expected, observed, "The declared terminal is visible and unobscured at a measured scroll offset");
  }
  if (uncertain) return layoutResult("NOT_TESTED", expected, observed, "Terminal has visible geometry with incomplete hit-testing evidence");
  return layoutResult("FAIL", expected, observed, "The declared terminal did not become fully visible at the measured scroll offsets");
}

function measure(id, root, options = {}) {
  switch (id) {
    case "CC-GEO-01": return layoutTextGeometry(root, options);
    case "CC-GEO-02": return layoutOverlap(root, options);
    case "CC-GEO-03": return layoutDocument(root, options);
    case "CC-REACH-01": return layoutReachability(root, options);
    default: throw new Error(`Unknown layout rule: ${id}`);
  }
}
