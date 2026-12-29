const relationships = {
  draft: ['draft', 'request', 'review'],
  review: ['draft', 'request', 'review', 'approve', 'publish'],
  publish: ['review', 'approve', 'publish'],
  request: ['draft', 'request', 'review'],
  approve: ['review', 'approve', 'publish'],
};

export function bindContext(graph) {
  const items = graph.querySelectorAll('.context-map > [data-graph-item]');
  const pins = graph.querySelectorAll('button[data-explore]');
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let preview;
  let pinned;
  let keyboard = true;

  function render() {
    const active = preview?.target.dataset.explore ?? pinned;
    if (active) graph.dataset.active = active;
    else delete graph.dataset.active;
    for (const item of items) {
      item.toggleAttribute('data-unrelated', !!active && !relationships[active].includes(item.dataset.graphItem));
    }
    for (const pin of pins) {
      const pressed = String(pin.dataset.explore === pinned);
      if (pin.getAttribute('aria-pressed') !== pressed) pin.setAttribute('aria-pressed', pressed);
    }
  }

  function explore(target, source) {
    if (preview?.target === target && preview.source === source) return;
    preview = { target, source };
    render();
  }

  function leave(target, source) {
    if (preview?.target !== target || preview.source !== source) return;
    preview = undefined;
    render();
  }

  document.addEventListener('keydown', () => { keyboard = true; }, { ...options, capture: true });
  document.addEventListener('pointerdown', event => {
    keyboard = false;
    if (event.pointerType === 'mouse') return;
    // The ensuing native activation commits touch state once, even if focus leaves first.
    preview = undefined;
    const target = event.target.closest('[data-destination], button[data-explore]');
    if (!graph.contains(target)) render();
  }, { ...options, capture: true });
  graph.addEventListener('pointercancel', render, options);
  for (const target of graph.querySelectorAll('[data-explore]')) {
    const mouse = event => {
      if (event.pointerType === 'mouse' && event.buttons === 0) explore(target, 'mouse');
    };
    // Layout and fragment scrolling can emit pointerenter under a stationary mouse.
    target.addEventListener('pointermove', mouse, options);
    target.addEventListener('pointerleave', event => {
      if (event.pointerType === 'mouse') leave(target, 'mouse');
    }, options);
    target.addEventListener('focus', () => {
      if (keyboard && target.matches(':focus-visible')) explore(target, 'keyboard');
    }, options);
    target.addEventListener('blur', () => leave(target, 'keyboard'), options);
  }

  graph.addEventListener('click', event => {
    const target = event.target.closest('[data-destination], button[data-explore]');
    if (!target || !graph.contains(target)) return;
    preview = undefined;
    if (target.matches('button')) pinned = pinned === target.dataset.explore ? undefined : target.dataset.explore;
    else pinned = undefined;
    render();
  }, options);

  for (const pin of pins) pin.hidden = false;
  return () => {
    listeners.abort();
    preview = pinned = undefined;
    render();
    for (const pin of pins) pin.hidden = true;
  };
}
