import assert from 'node:assert/strict';

export function legacyMarkup(theme) {
  return `<!doctype html>
<html lang="en" data-theme="${theme}">
<meta charset="utf-8">
<title>Historical foreignObject diagnostic</title>
<style>
  :root { color-scheme: dark; }
  [data-theme="day"] { color-scheme: light; }
  svg { display: block; border: 1px solid CanvasText; background: Canvas; }
  foreignObject div { display: grid; place-items: center; height: 100%; }
  foreignObject span { border: 1px solid CanvasText; padding: 2px 6px; background: Canvas; color: CanvasText; }
  svg[data-focus] > g.dim foreignObject span { color: GrayText; border-color: GrayText; }
</style>
<button id="preview">Preview draft</button>
<svg width="286" height="185" aria-label="Synthetic historical labels">
  <g class="edgeLabel">
    <foreignObject x="26" y="24" width="216" height="45">
      <div xmlns="http://www.w3.org/1999/xhtml"><span class="edgeLabel">Request review</span></div>
    </foreignObject>
  </g>
  <g class="edgeLabel dim">
    <foreignObject x="45" y="75" width="216" height="45">
      <div xmlns="http://www.w3.org/1999/xhtml"><span class="edgeLabel">Approve draft</span></div>
    </foreignObject>
  </g>
  <g class="node dim">
    <foreignObject x="47" y="129" width="216" height="45">
      <div xmlns="http://www.w3.org/1999/xhtml"><span class="node">Publish</span></div>
    </foreignObject>
  </g>
</svg>
<script>
  window.inputs = [];
  for (const [type, focused] of [['pointerenter', true], ['pointerleave', false]]) {
    document.getElementById('preview').addEventListener(type, event => {
      if (event.pointerType !== 'mouse') return;
      inputs.push({type, trusted: event.isTrusted, pointer: event.pointerType, t: performance.now()});
      document.querySelector('svg').toggleAttribute('data-focus', focused);
    });
  }
</script>`;
}

export async function legacyFrames() {
  function sample() {
    const svg = document.querySelector('svg');
    const origin = svg.getBoundingClientRect();
    const html = [...svg.querySelectorAll('foreignObject *')].map(element => {
      const css = getComputedStyle(element);
      let effective = 1;
      for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) effective *= Number(getComputedStyle(ancestor).opacity);
      const rect = element.getBoundingClientRect();
      const parent = element.closest('foreignObject').getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        tag: element.tagName, className: element.className, siblingGroup: element.closest('g').getAttribute('class'),
        namespace: element.namespaceURI, rect: rect.toJSON(), parent: parent.toJSON(), hit: element.contains(hit),
        effective, opacity: css.opacity, transform: css.transform, filter: css.filter, willChange: css.willChange,
        transitionProperty: css.transitionProperty, transitionDuration: css.transitionDuration, transitionDelay: css.transitionDelay,
        color: css.color, background: css.backgroundColor, borderColor: css.borderTopColor,
      };
    });
    return { t: performance.now(), focus: svg.hasAttribute('data-focus'), html,
      originHit: document.elementFromPoint(origin.x + 4, origin.y + 4)?.localName };
  }
  const samples = [];
  for (let i = 0; i < 6; i++) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    samples.push(sample());
  }
  return samples;
}

function unsafe(sample) {
  return sample.html.filter(row => row.opacity !== '1' || row.transform !== 'none' || row.filter !== 'none' ||
    row.willChange !== 'auto' || [row.transitionDuration, row.transitionDelay]
      .some(list => list.split(',').some(value => parseFloat(value) !== 0)));
}
export function verifyLegacyFrames(samples, focused) {
  for (const frame of samples) {
    assert.equal(frame.focus, focused);
    assert.equal(frame.originHit, 'svg', 'No misplaced HTML label at the diagram origin');
    assert.equal(frame.html.length, 6);
    assert.ok(frame.html.every(row => row.namespace === 'http://www.w3.org/1999/xhtml'));
    assert.deepEqual(unsafe(frame), [], 'No unsafe compositing property on foreignObject HTML, including wrappers');
    const spans = frame.html.filter(row => row.tag === 'SPAN');
    assert.equal(spans.length, 3);
    for (const [index, span] of spans.entries()) {
      assert.equal(span.className, span.siblingGroup.split(' ')[0], 'Same class actually occurs in SVG and HTML');
      const { rect, parent } = span;
      assert.ok(span.hit && rect.left >= parent.left && rect.right <= parent.right && rect.top >= parent.top && rect.bottom <= parent.bottom);
      assert.equal(span.effective, 1);
      assert.ok(spans.slice(index + 1).every(other => rect.bottom <= other.rect.top));
    }
  }
}

export async function legacyLabels({ page, evidence, shot }) {
  const historical = await page.context().newPage();
  try {
    await historical.setContent(legacyMarkup(evidence.theme));
    const frames = () => historical.evaluate(legacyFrames);

    evidence.legacy = { initial: await frames(), cycles: [] };
    verifyLegacyFrames(evidence.legacy.initial, false);
    await shot('foreign-object-initial', historical);
    const preview = await historical.locator('#preview').boundingBox();
    for (let i = 0; i < 3; i++) {
      await historical.mouse.move(preview.x + preview.width / 2, preview.y + preview.height / 2);
      const focused = await frames();
      verifyLegacyFrames(focused, true);
      if (i === 0) await shot('foreign-object-focused', historical);
      await historical.mouse.move(2, 2);
      const left = await frames();
      verifyLegacyFrames(left, false);
      evidence.legacy.cycles.push({ focused, left });
    }
    evidence.legacy.inputs = await historical.evaluate(() => window.inputs);
    assert.deepEqual(evidence.legacy.inputs.map(row => row.type), ['pointerenter', 'pointerleave', 'pointerenter', 'pointerleave', 'pointerenter', 'pointerleave']);
    assert.ok(evidence.legacy.inputs.every(row => row.trusted && row.pointer === 'mouse'));

    await historical.addStyleTag({ content: '.edgeLabel { opacity: .15; transform: translateZ(0); filter: brightness(.9); transition: opacity .2s; will-change: opacity; }' });
    await historical.waitForFunction(() => [...document.querySelectorAll('.edgeLabel')].every(element =>
      Math.abs(Number(getComputedStyle(element).opacity) - .15) < .001));
    evidence.legacy.unsafeControl = (await frames())[0];
    assert.equal(unsafe(evidence.legacy.unsafeControl).length, 2);
    const relevant = evidence.legacy.unsafeControl.html.find(row => row.siblingGroup === 'edgeLabel' && row.tag === 'SPAN');
    assert.ok(Math.abs(relevant.effective - .0225) < .0001, 'The same-name negative control compounds ancestor opacity');
    await shot('foreign-object-unsafe-control', historical);
  } finally {
    await historical.close();
  }
}
