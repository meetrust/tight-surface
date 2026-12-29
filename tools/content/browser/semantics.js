const fieldSelector = [
  'input:not([type="hidden" i], [type="submit" i], [type="button" i], [type="reset" i], [type="image" i])',
  "select", "textarea", '[role="textbox"]', '[role="combobox"]', '[role="searchbox"]', '[role="spinbutton"]',
].join(", ");
const normalizeText = (text) => text.replace(/\s+/gu, " ").trim();

function describe(element) {
  return { tag: element.localName, id: element.id || null, role: element.getAttribute("role") };
}

function elementsWithin(root, selector) {
  return [...(root.matches(selector) ? [root] : []), ...root.querySelectorAll(selector)];
}

function ancestors(element) {
  const lineage = [];
  for (let cursor = element; cursor; cursor = cursor.parentElement) {
    lineage.push([cursor, getComputedStyle(cursor)]);
  }
  return lineage;
}

function closedDetailsContent(element, lineage) {
  return lineage.some(([ancestor]) => ancestor !== element && ancestor.matches("details:not([open])") &&
    !ancestor.querySelector(":scope > summary")?.contains(element));
}

const transparentFilter = /(?:^|\s)opacity\(0(?:\.0+)?%?\)$/u;

function rendered(element, lineage) {
  return !["hidden", "collapse"].includes(lineage[0][1].visibility) &&
    !lineage.some(([, style]) => style.display === "none" || style.contentVisibility === "hidden" ||
      Number(style.opacity) === 0 || transparentFilter.test(style.filter)) &&
    !closedDetailsContent(element, lineage) &&
    (element.getClientRects().length > 0 || lineage[0][1].display === "contents");
}

function idIndex() {
  const ids = new Map();
  for (const element of document.querySelectorAll("[id]")) {
    if (!ids.has(element.id)) ids.set(element.id, []);
    ids.get(element.id).push(element);
  }
  return ids;
}

function labelReferences(element, ids) {
  const references = (element.getAttribute("aria-labelledby") || "").split(/\s+/u).filter(Boolean);
  return [...new Set(references)].map((id) => {
    const matches = ids.get(id) || [];
    return { id, count: matches.length, target: matches.length === 1 ? matches[0] : null };
  });
}

const labelTextExcluded = (owner) => Boolean(owner.closest(
  "input, select, textarea, button, script, style, noscript, template, title, head",
));

function labelText(element) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const source = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!labelTextExcluded(node.parentElement)) source.push(node.data);
  }
  const { fragments, hidden, missing, segments, obstructions, unsupported, complete, visibleText } = visibilityText(element, {
    exclude: labelTextExcluded,
    constraints: visibilityDocumentConstraints(element),
    includeVisibleText: true,
    probeObstruction: true,
  });
  return { domText: normalizeText(source.join("")), visibleText, complete, segments, fragments, hidden, missing, obstructions, unsupported };
}

function labelEvidenceStatus(evidence) {
  if (evidence.complete) return "PASS";
  if (evidence.hidden.length) return "FAIL";
  if (evidence.unsupported.length) return "UNSUPPORTED";
  if (evidence.fragments.some((fragment) => !fragment.complete)) return "FAIL";
  if (evidence.missing.length || evidence.obstructions.length) return "NOT_TESTED";
  return "FAIL";
}

function requiredLabelStatus(statuses) {
  return ["FAIL", "UNSUPPORTED", "NOT_TESTED"].find((status) => statuses.includes(status)) ?? "PASS";
}

function fieldLabel(root) {
  const ids = idIndex();
  const measured = [];
  const excluded = [];
  for (const field of elementsWithin(root, fieldSelector)) {
    const key = describe(field);
    const paint = visibilityElement(field, { constraints: visibilityDocumentConstraints(field) });
    const nativeToggle = field.matches('input[type="checkbox" i], input[type="radio" i]');
    const access = {
      ariaHidden: Boolean(field.closest('[aria-hidden="true" i]')),
      inert: Boolean(field.closest("[inert]")),
    };
    const pagination = field.closest('[data-slot="pagination-controls"]') &&
      normalizeText(field.getAttribute("aria-label") || "");
    if (pagination || paint.hiddenBy || !paint.layout || (!nativeToggle && !paint.visible && !paint.unsupported.length)) {
      const reason = pagination ? "documented Kumo pagination page-number naming" :
        paint.hiddenBy || (!paint.layout ? "field has no rendered box" : "field has no visible geometry in this state");
      excluded.push({ ...key, reason, ...access, ...paint });
      continue;
    }

    const labels = new Map();
    for (const label of field.labels || []) {
      if (label.control === field) labels.set(label, [label.htmlFor ? "label[for]" : "wrapping-label"]);
    }
    const references = labelReferences(field, ids);
    for (const { target } of references) {
      if (target && target !== field) labels.set(target, [...(labels.get(target) || []), "aria-labelledby"]);
    }
    const candidates = new Map([...labels].map(([label, associations]) => {
      const evidence = labelText(label);
      return [label, { ...describe(label), associations, ...evidence, status: labelEvidenceStatus(evidence) }];
    }));
    const native = [...candidates.values()].filter((label) => label.associations.some(
      (association) => association === "label[for]" || association === "wrapping-label",
    ));
    const referenced = references.map(({ target }) => candidates.get(target));
    const validReferences = referenced.length > 0 && referenced.every(Boolean);
    const ariaStatus = validReferences ? requiredLabelStatus(referenced.map((label) => label.status)) : "FAIL";
    const sourceStatuses = [...native.map((label) => label.status), ariaStatus];
    const supportedStatus = ["PASS", "UNSUPPORTED", "NOT_TESTED"].find((status) => sourceStatuses.includes(status)) ?? "FAIL";
    const status = paint.unsupported.length ? "UNSUPPORTED" : supportedStatus;
    measured.push({
      ...key,
      ...access,
      ...paint,
      status,
      namingSignals: {
        ariaLabel: field.getAttribute("aria-label"),
        ariaLabelledBy: references.map(({ id, count }) => ({ id, count })),
        title: field.getAttribute("title"),
        placeholder: field.getAttribute("placeholder"),
      },
      association: {
        visibleNative: native.some((label) => label.status === "PASS"),
        visibleAria: ariaStatus === "PASS",
        validReferences,
      },
      candidates: [...candidates.values()],
    });
  }
  const status = measured.length ? requiredLabelStatus(measured.map((field) => field.status)) : "N/A";
  return {
    status,
    expected: { applicableFieldHasAssociatedVisibleText: true, requiredLabelTextComplete: true },
    observed: { measured, excluded },
    reason: {
      PASS: "Every applicable field has an associated label with complete visible text.",
      FAIL: "At least one applicable field lacks an associated label with complete visible text.",
      UNSUPPORTED: "The field or label uses clipping or paint effects outside the supported measurement.",
      NOT_TESTED: "Required label text has missing or potentially obscured Range evidence.",
      "N/A": "The declared region contains no applicable visible fields.",
    }[status],
  };
}

function regionName(region, ids) {
  const referenced = labelReferences(region, ids).map(({ target }) => target?.textContent || "").join(" ");
  return normalizeText(referenced) || normalizeText(region.getAttribute("aria-label") || "");
}

function contentRegions(root) {
  const ids = idIndex();
  const regions = [];
  for (const region of document.querySelectorAll('[role="region"], section:not([role])')) {
    if (region.closest('[aria-hidden="true"], [inert]') || !rendered(region, ancestors(region))) continue;
    const name = regionName(region, ids);
    if (!name && !region.hasAttribute("role")) continue; // An unnamed section does not expose a region landmark.
    const overflowX = getComputedStyle(region).overflowX;
    const scrollable = ["auto", "scroll"].includes(overflowX) && region.scrollWidth > region.clientWidth + 1;
    regions.push({
      ...describe(region), name, overflowX, scrollable,
      clientWidth: region.clientWidth, scrollWidth: region.scrollWidth,
      inScope: root.contains(region),
    });
  }
  const applicable = regions.filter((region) => region.inScope && region.scrollable);
  const duplicates = applicable.filter((region) => region.name && regions.some((peer) =>
    peer !== region && peer.name === region.name));
  const unnamed = applicable.filter((region) => !region.name);
  return {
    status: duplicates.length || unnamed.length ? "FAIL" : applicable.length ? "PASS" : "N/A",
    expected: { scrollingContentRegionName: "nonempty and distinguishable from exposed content region names in this document" },
    observed: { regions, duplicates, unnamed },
    reason: duplicates.length ? "An exposed scrolling content region shares its name with another exposed content region." :
      unnamed.length ? "An exposed scrolling content region has no supported name source." :
      applicable.length ? "Exposed scrolling content regions have distinguishable names." :
      "No exposed horizontally scrolling content region is in scope.",
  };
}

function measure(id, root, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options) || Object.keys(options).length) {
    throw new Error(id + " accepts no rule options");
  }
  switch (id) {
    case "CC-SEM-01": return fieldLabel(root);
    case "CC-SEM-02": return contentRegions(root);
    default: throw new Error("Unrecognized Semantics rule: " + id);
  }
}
