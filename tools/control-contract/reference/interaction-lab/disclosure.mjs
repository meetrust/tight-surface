export function bindDisclosure(row) {
  const more = row.querySelector('[aria-controls="notes-secondary"]');
  const secondary = document.getElementById(more.getAttribute('aria-controls'));
  const pin = secondary.querySelector('button');
  const status = document.getElementById('notes-status');
  const preview = document.getElementById('notes-preview');
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let hovered = false;
  let keyboard = false;
  let pinned = false;
  let dismissed = false;
  let morePress;
  let secondaryPress;

  function update() {
    const focused = secondary.contains(document.activeElement);
    const open = pinned || !dismissed && (hovered || keyboard || focused || secondaryPress !== undefined);
    if (!open && focused) more.focus({ preventScroll: true });
    secondary.inert = !open;
    more.setAttribute('aria-expanded', String(open));
  }
  function dismiss() {
    pinned = false;
    dismissed = true;
    update();
  }
  function showOnMouse(event) {
    if (event.pointerType !== 'mouse' || hovered) return;
    hovered = true;
    dismissed = false;
    update();
  }
  row.addEventListener('pointerenter', showOnMouse, options);
  row.addEventListener('pointermove', showOnMouse, options);
  row.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    hovered = false;
    update();
  }, options);
  row.addEventListener('focusin', event => {
    if (!row.contains(event.relatedTarget)) dismissed = false;
    keyboard = event.target.matches(':focus-visible');
    update();
  }, options);
  row.addEventListener('focusout', event => {
    if (row.contains(event.relatedTarget)) return;
    keyboard = false;
    queueMicrotask(update);
  }, options);
  document.addEventListener('pointerdown', event => {
    morePress = secondaryPress = undefined;
    if (more.contains(event.target)) {
      morePress = { expanded: !secondary.inert, pointer: event.pointerType };
      return;
    }
    const inside = row.contains(event.target);
    if (!inside) pinned = false;
    if (event.pointerType !== 'mouse') {
      hovered = keyboard = false;
      if (inside && secondary.contains(event.target)) secondaryPress = { id: event.pointerId };
    }
    update();
  }, options);
  document.addEventListener('pointercancel', event => {
    morePress = undefined;
    if (secondaryPress?.id !== event.pointerId) return;
    secondaryPress = undefined;
    update();
  }, options);
  document.addEventListener('pointerup', event => {
    const press = secondaryPress;
    if (press?.id !== event.pointerId) return;
    // Keep the tap target available through click, including when a disabled button receives no click.
    setTimeout(() => {
      if (secondaryPress !== press || listeners.signal.aborted) return;
      secondaryPress = undefined;
      update();
    }, 0);
  }, options);
  row.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !secondary.inert) {
      event.preventDefault();
      dismiss();
    }
  }, options);
  row.querySelector('[data-notes-open]').addEventListener('click', event => {
    preview.hidden = !preview.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!preview.hidden));
  }, options);
  more.addEventListener('click', event => {
    const press = event.detail ? morePress : undefined;
    morePress = undefined;
    const directTouch = press?.pointer === 'touch' || press?.pointer === 'pen';
    if (directTouch) hovered = keyboard = false;
    if (press?.expanded ?? !secondary.inert) {
      if (directTouch && document.activeElement === document.body) more.focus({ preventScroll: true });
      return dismiss();
    }
    pinned = true;
    dismissed = false;
    update();
  }, options);
  pin.addEventListener('click', () => {
    if (secondaryPress) {
      secondaryPress = undefined;
      pinned = true;
      update();
    }
    const next = pin.getAttribute('aria-pressed') === 'false';
    pin.setAttribute('aria-pressed', String(next));
    status.textContent = next ? 'Notes pinned.' : 'Notes ready.';
  }, options);
  return () => listeners.abort();
}
