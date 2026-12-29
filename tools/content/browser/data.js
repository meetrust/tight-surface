function readDisplay(root, mapping) {
  const matches = mapping.selector === ':scope' ? [root] : [...root.querySelectorAll(mapping.selector)];
  const result = {
    matches: matches.length,
    mapping_kind: mapping.attribute ? 'machine-readable' : 'user-visible',
    visible: mapping.attribute ? null : false,
    raw: null,
  };
  if (matches.length !== 1) return result;
  const [element] = matches;
  if (mapping.attribute) {
    return { ...result, attribute: mapping.attribute, raw: element.getAttribute(mapping.attribute) };
  }
  const dom_text = element.textContent;
  if (typeof Range === 'undefined' || typeof Range.prototype.getClientRects !== 'function') {
    return { ...result, dom_text, visibility: { unsupported: ['Range rectangles unavailable'] } };
  }
  const { fragments, hidden, unsupported, missing, complete, visibleText, obstructions } = visibilityText(element, {
    constraints: visibilityDocumentConstraints(element), includeVisibleText: true, probeObstruction: true,
  });
  const visible = complete && !unsupported.length;
  return {
    ...result, visible, dom_text,
    raw: visible ? element.innerText ?? null : null,
    visibility: { fragments, hidden, unsupported, missing, complete, visibleText, obstructions },
  };
}

function displayValue(raw, type) {
  if (raw === null) return null;
  if (type === 'string') return raw.trim();
  const value = raw.trim();
  return /^-?(?:0|[1-9]\d*)$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}

function validateMapping(mapping) {
  if (typeof mapping?.selector !== 'string' || !mapping.selector.trim() ||
      (mapping.attribute !== undefined && (typeof mapping.attribute !== 'string' || !mapping.attribute.trim()))) {
    throw new Error('Displayed value needs a selector and optional attribute');
  }
}

function measure(id, root, options) {
  const { snapshot, count, rows } = options;
  if (id !== 'CC-DATA-01' || !snapshot || (!count && !rows)) throw new Error('Expected a verified data source and count or rows mapping');
  if (count) validateMapping(count);
  if (rows) {
    validateMapping(rows);
    if (typeof rows.id_attribute !== 'string' || !rows.id_attribute.trim() || !Array.isArray(rows.fields)) {
      throw new Error('Rows require a stable ID attribute and fields array');
    }
    const keys = new Set();
    for (const field of rows.fields) {
      validateMapping(field);
      if (typeof field.key !== 'string' || !field.key.trim() || keys.has(field.key) || !['string', 'integer'].includes(field.type)) {
        throw new Error('Field keys must be unique and field types must be string or integer');
      }
      keys.add(field.key);
    }
  }
  if (snapshot.kind === 'external') {
    return { status: 'NOT_TESTED', expected: { source: snapshot, count, rows }, observed: { fetched: false }, reason: 'Declared external source is outside the local snapshot evaluator' };
  }
  const expected = { source: { id: snapshot.id, path: snapshot.path, sha256: snapshot.sha256 }, basis: snapshot.basis };
  const observed = {};
  const differences = [];
  const gaps = [];
  const unsupported = [];
  const compare = (actual, expectedValue, label) => {
    const limitation = [...(actual.visibility?.unsupported ?? [])];
    if (actual.visibility?.obstructions?.length) limitation.push('possible obstruction detected');
    if (limitation.length) unsupported.push(`${label}: ${limitation.join(', ')}`);
    else if (actual.raw === null) gaps.push(`${label} unavailable in the declared scope`);
    else if (actual.value !== expectedValue) differences.push(`${label} differs from the declared source`);
  };
  if (count) {
    expected.count = snapshot.entities.length;
    observed.count = readDisplay(root, count);
    observed.count.value = displayValue(observed.count.raw, 'integer');
    compare(observed.count, expected.count, `${observed.count.mapping_kind} count`);
  }
  if (rows) {
    expected.entities = snapshot.entities.map(entity => ({
      id: entity.id,
      fields: Object.fromEntries(rows.fields.map(field => {
        const value = entity[field.key];
        if ((field.type === 'string' && typeof value !== 'string') ||
            (field.type === 'integer' && !Number.isSafeInteger(value))) {
          throw new Error(`Source entity ${entity.id} lacks typed field ${field.key}`);
        }
        return [field.key, value];
      })),
    }));
    const expectedById = new Map(expected.entities.map(entity => [entity.id, entity.fields]));
    const observedIds = new Set();
    const uncertainIds = new Set();
    const machineRows = rows.fields.length > 0 && rows.fields.every(field => field.attribute);
    const rowKind = machineRows ? 'machine-readable' : 'displayed';
    const rowElements = rows.selector === ':scope' ? [root] : [...root.querySelectorAll(rows.selector)];
    observed.rows = rowElements.map(element => {
      const entityId = element.getAttribute(rows.id_attribute);
      const fields = Object.fromEntries(rows.fields.map(field => {
        const display = readDisplay(element, field);
        return [field.key, { ...display, value: displayValue(display.raw, field.type) }];
      }));
      const visibility = machineRows ? null : visibilityElement(element, { constraints: visibilityDocumentConstraints(element) });
      const visibleField = Object.values(fields).some(field => field.visible);
      const visible = visibility ? Boolean(visibleField || (!visibility.unsupported.length && visibility.visible)) : null;
      if (visibility?.unsupported.length && !visibleField) {
        uncertainIds.add(entityId);
        unsupported.push(`displayed entity ${entityId}: ${visibility.unsupported.join(', ')}`);
      }
      if (machineRows || visible) {
        if (!expectedById.has(entityId)) differences.push(`unexpected ${rowKind} entity ${entityId}`);
        if (observedIds.has(entityId)) differences.push(`repeated ${rowKind} entity ${entityId}`);
        observedIds.add(entityId);
      }
      const declared = expectedById.get(entityId);
      if (declared) for (const [key, actual] of Object.entries(fields)) {
        if (visible || actual.mapping_kind === 'machine-readable') {
          compare(actual, declared[key], `${actual.mapping_kind} field ${entityId}.${key}`);
        }
      }
      return { id: entityId, entity_scope: rowKind, visible, visibility, fields };
    });
    for (const id of expectedById.keys()) {
      if (!observedIds.has(id) && !uncertainIds.has(id)) differences.push(`missing ${rowKind} entity ${id}`);
    }
  }
  observed.differences = differences;
  observed.evidence_gaps = gaps;
  observed.unsupported_measurements = unsupported;
  if (differences.length) return { status: 'FAIL', expected, observed, reason: differences.join('; ') };
  if (unsupported.length) return { status: 'UNSUPPORTED', expected, observed, reason: unsupported.join('; ') };
  if (gaps.length) return { status: 'NOT_TESTED', expected, observed, reason: gaps.join('; ') };
  return { status: 'PASS', expected, observed, reason: 'Declared visual values and machine-readable mappings agree with the source in their respective scopes' };
}
