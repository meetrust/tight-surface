export function bindPress(root, signal, activate) {
  const options = { signal, capture: true };
  const enabled = button => button && !button.disabled && button.getAttribute('aria-disabled') !== 'true';
  let press;
  function end(cancelled) {
    if (!press) return;
    press.button.removeAttribute('data-pressed');
    press.cancelled ||= cancelled;
    press.held = false;
  }
  function begin(button, id) {
    end(true);
    press = { button, id, held: true, cancelled: !enabled(button) };
    if (!press.cancelled) button.setAttribute('data-pressed', '');
  }
  root.addEventListener('pointerdown', event => {
    const button = event.target.closest('button');
    if (button && event.isPrimary && event.button === 0) begin(button, event.pointerId);
  }, options);
  function track(event) {
    if (!press?.held || press.id !== event.pointerId) return;
    const inside = press.button.contains(document.elementFromPoint(event.clientX, event.clientY));
    if (!inside || event.type === 'pointerup') end(!inside);
  }
  document.addEventListener('pointermove', track, options);
  document.addEventListener('pointerup', track, options);
  document.addEventListener('pointercancel', event => {
    if (press?.id === event.pointerId) end(true);
  }, options);
  root.addEventListener('keydown', event => {
    if (!event.target.matches('button') || !['Enter', ' '].includes(event.key)) return;
    if (event.repeat) event.preventDefault();
    else begin(event.target, event.key);
  }, options);
  root.addEventListener('keyup', event => {
    if (press?.id === event.key) {
      end(false);
      if (event.key === 'Enter') press = undefined;
    }
  }, options);
  root.addEventListener('focusout', event => {
    if (press?.button === event.target && typeof press.id === 'string') {
      end(true);
      press = undefined;
    }
  }, options);
  window.addEventListener('blur', () => end(true), { signal });
  signal.addEventListener('abort', () => end(true), { once: true });
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!enabled(button) || event.defaultPrevented) return;
    const pointer = event.detail > 0 || event.pointerType || event.pointerId > 0;
    if (press?.button === button && press.cancelled &&
        (pointer || typeof press.id === 'string')) return;
    activate(button);
  }, options);
}
