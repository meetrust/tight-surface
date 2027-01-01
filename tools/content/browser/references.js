function describe(element) {
  return { tag: element.localName, id: element.id || null, name: element.getAttribute("name") };
}

function elementsWithin(root, selector) {
  return [...(root.matches(selector) ? [root] : []), ...root.querySelectorAll(selector)];
}

function collectBy(selector, attribute) {
  const values = new Map();
  for (const element of document.querySelectorAll(selector)) {
    const value = element.getAttribute(attribute);
    if (!value) continue;
    if (!values.has(value)) values.set(value, []);
    values.get(value).push(element);
  }
  return values;
}

function decodeFragment(fragment) {
  // WHATWG URL percent-decoding leaves malformed escapes literal. UTF-8 invalid bytes are replaced.
  const source = new TextEncoder().encode(fragment);
  const bytes = [];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === 37 && source.length - index >= 3) {
      const pair = String.fromCharCode(source[index + 1], source[index + 2]);
      if (/^[0-9a-f]{2}$/iu.test(pair)) {
        bytes.push(parseInt(pair, 16));
        index += 2;
        continue;
      }
    }
    bytes.push(source[index]);
  }
  // With ignoreBOM=true the JavaScript decoder preserves a leading U+FEFF.
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(Uint8Array.from(bytes));
}

function targetState(element) {
  const style = getComputedStyle(element);
  const hiddenAncestor = element.closest("[hidden]");
  let suppressedByAncestor = false;
  for (let parent = element; parent; parent = parent.parentElement) {
    const ancestor = getComputedStyle(parent);
    const closedDetails = parent !== element && parent.matches("details:not([open])") &&
      !parent.querySelector(":scope > summary")?.contains(element);
    if (ancestor.display === "none" || ancestor.contentVisibility === "hidden" ||
        Number(ancestor.opacity) === 0 || closedDetails) {
      suppressedByAncestor = true;
      break;
    }
  }
  const rectCount = element.getClientRects().length;
  return {
    ...describe(element),
    rectCount,
    hiddenAttribute: hiddenAncestor?.getAttribute("hidden") ?? null,
    ariaHidden: Boolean(element.closest('[aria-hidden="true"]')),
    visualState: ["hidden", "collapse"].includes(style.visibility) || suppressedByAncestor ? "hidden" :
      rectCount ? "rendered" : "no-box",
  };
}

function pendingDeclarations(options) {
  if (Object.keys(options).some((key) => key !== "pendingTargets")) {
    throw new Error("CC-REF-01 only accepts pendingTargets");
  }
  const entries = options.pendingTargets ?? [];
  if (!Array.isArray(entries)) throw new Error("pendingTargets must be an array");
  const pending = new Map();
  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        Object.keys(entry).some((key) => !["id", "state", "reason", "evidence", "trigger"].includes(key))) {
      throw new Error("Each pending target must declare id, state, reason, evidence and an optional trigger");
    }
    for (const key of ["id", "state", "reason", "evidence", ...("trigger" in entry ? ["trigger"] : [])]) {
      if (typeof entry[key] !== "string" || !entry[key].trim()) {
        throw new Error("Pending target requires nonempty " + key);
      }
    }
    if (pending.has(entry.id)) throw new Error("Duplicate pending target declaration: " + entry.id);
    pending.set(entry.id, entry);
  }
  return pending;
}

function matchingTarget(fragment, decoded, ids, names) {
  // HTML tries the serialized fragment before decoding and gives IDs precedence within each lookup.
  for (const [encoding, value] of [["serialized", fragment], ["decoded", decoded]]) {
    const id = ids.get(value);
    if (id?.length) return { encoding, match: "id", count: id.length, target: targetState(id[0]) };
    const name = names.get(value);
    if (name?.length) return { encoding, match: "legacy-anchor-name", count: name.length, target: targetState(name[0]) };
  }
  return null;
}

function fragments(root, options) {
  const pending = pendingDeclarations(options);
  const actual = new URL(document.URL);
  actual.hash = "";
  const ids = collectBy("[id]", "id");
  const names = collectBy("a[name]", "name");
  const entries = [];
  const skipped = [];
  const boundTargets = new Set();
  for (const link of elementsWithin(root, "a[href], area[href]")) {
    const href = link.getAttribute("href");
    const source = { ...describe(link), href };
    let url;
    try {
      url = new URL(href, document.baseURI);
    } catch {
      skipped.push({ ...source, reason: "URL could not be parsed" });
      continue;
    }
    const hashIndex = url.href.indexOf("#");
    const raw = hashIndex === -1 ? null : url.href.slice(hashIndex + 1);
    url.hash = "";
    if (url.href !== actual.href || raw === null) {
      skipped.push({ ...source, reason: "outside same-document fragment scope" });
      continue;
    }
    if (raw === "") {
      skipped.push({ ...source, reason: "empty fragment has no element target; placeholder policy is separate" });
      continue;
    }
    const directiveIndex = raw.indexOf(":~:");
    const fragment = directiveIndex === -1 ? raw : raw.slice(0, directiveIndex);
    const decoded = decodeFragment(fragment);
    const row = { ...source, raw, fragment, decoded, textDirectivePresent: directiveIndex !== -1 };
    if (!fragment) {
      entries.push({ ...row, status: "UNSUPPORTED", resolution: "text-fragment-directive" });
      continue;
    }
    const declarationId = pending.has(fragment) ? fragment : decoded;
    const declaration = pending.get(declarationId);
    if (declaration) boundTargets.add(declarationId);
    const match = matchingTarget(fragment, decoded, ids, names);
    if (match) {
      entries.push({ ...row, ...match, status: "PASS", resolution: "present-in-current-dom" });
    } else if (/^top$/iu.test(decoded)) {
      entries.push({ ...row, status: "PASS", resolution: "implicit-document-top" });
    } else if (declaration) {
      entries.push({ ...row, declaration, status: "NOT_TESTED",
        resolution: declaration.trigger ? "declared-interaction-target" : "insufficient-state-evidence" });
    } else {
      entries.push({ ...row, status: "FAIL", resolution: "missing-from-current-dom" });
    }
  }
  const unused = [...pending.keys()].filter((id) => !boundTargets.has(id));
  if (unused.length) throw new Error("Pending targets have no corresponding in-scope fragment: " + unused.join(", "));
  const status = ["FAIL", "UNSUPPORTED", "NOT_TESTED", "PASS"].find((value) =>
    entries.some((entry) => entry.status === value)) || "N/A";
  return {
    status,
    expected: { target: "each nonempty same-document fragment resolves in the declared state" },
    observed: { document: document.URL, base: document.baseURI, entries, skipped },
    reason: {
      PASS: "Every measured fragment resolves in the current document.",
      FAIL: "At least one same-document fragment lacks a target or state declaration.",
      UNSUPPORTED: "A text-only fragment directive has no DOM element target to measure.",
      NOT_TESTED: "A declared target requires evidence in another state.",
      "N/A": "There are no in-scope fragments with element targets.",
    }[status],
  };
}

function duplicateIds(root) {
  const ids = collectBy("[id]", "id");
  const relevant = [...ids].filter(([, elements]) => elements.some((element) => root.contains(element)));
  const duplicates = relevant.filter(([, elements]) => elements.length > 1)
    .map(([id, elements]) => ({ id, targets: elements.map(targetState) }));
  const status = duplicates.length ? "FAIL" : relevant.length ? "PASS" : "N/A";
  return {
    status,
    expected: { maxInstancesPerNonemptyId: 1 },
    observed: { distinctIdsInScope: relevant.length, idsInScope: relevant.map(([id]) => id), duplicates },
    reason: duplicates.length ? "An ID represented in scope has multiple instances in the document." :
      relevant.length ? "Every nonempty ID represented in scope occurs once in the document." :
      "No nonempty IDs are represented in scope.",
  };
}

function measure(id, root, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new Error(id + " requires an options object");
  }
  if (id === "CC-REF-01") return fragments(root, options);
  if (id === "CC-REF-02") {
    if (Object.keys(options).length) throw new Error(id + " accepts no rule options");
    return duplicateIds(root);
  }
  throw new Error("Unrecognized Reference rule: " + id);
}
