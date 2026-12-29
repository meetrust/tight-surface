import './panel.css';

export function bindPanel(embedded) {
  const wrapper = document.getElementById('reading-scroll');
  const scroller = embedded ? wrapper : document.scrollingElement;
  const panel = document.getElementById('reader-panel');
  const triggers = [...document.querySelectorAll('[aria-controls="reader-panel"]')];
  const successor = document.getElementById('panel-successor');
  const closeButton = document.getElementById('panel-close');
  const narrow = matchMedia('(max-width: 1024px)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let opener;
  let entrance;
  let ghost;

  if (embedded) {
    wrapper.dataset.container = '';
    wrapper.tabIndex = 0;
    wrapper.setAttribute('role', 'group');
    wrapper.setAttribute('aria-describedby', 'reader-top');
  }

  function available(element) {
    return element instanceof HTMLElement && element.checkVisibility({ visibilityProperty: true }) &&
      !element.closest('[inert], [hidden]') && !element.matches(':disabled, [aria-disabled="true"]');
  }

  function removeGhost() {
    ghost?.remove();
    ghost = undefined;
  }

  function endEntrance() {
    entrance = undefined;
    panel.removeAttribute('data-panel-enter');
  }

  function enter(from) {
    if (reduce.matches) return;
    panel.style.setProperty('--panel-from', from);
    panel.dataset.panelEnter = '';
    const animation = entrance = panel.getAnimations()[0];
    if (!animation) return endEntrance();
    const settle = () => { if (entrance === animation) endEntrance(); };
    animation.finished.then(settle, settle);
  }

  function show() {
    scroller.toggleAttribute('data-panel-locked', narrow.matches);
    if (narrow.matches) {
      panel.setAttribute('aria-modal', 'true');
      panel.showModal();
    } else {
      panel.show();
    }
  }

  function hide() {
    scroller.removeAttribute('data-panel-locked');
    panel.removeAttribute('aria-modal');
    panel.close();
    endEntrance();
  }

  function open(trigger) {
    if (panel.open) return close(available(trigger) ? trigger : undefined);
    const previous = ghost?.getBoundingClientRect();
    removeGhost();
    opener = trigger;
    for (const button of triggers) button.setAttribute('aria-expanded', 'true');
    show();
    if (document.activeElement !== closeButton) closeButton.focus({ preventScroll: true });
    const rest = panel.getBoundingClientRect();
    enter(previous ? Math.max(0, previous.left - rest.left) + 'px' : 'var(--enter-shift)');
  }

  function exitVisual() {
    const rect = panel.getBoundingClientRect();
    const style = getComputedStyle(panel);
    const shift = style.transform === 'none' ? 0 : new DOMMatrixReadOnly(style.transform).m41;
    const copy = document.createElement('div');
    copy.className = panel.className;
    copy.dataset.panelExit = '';
    copy.inert = true;
    copy.setAttribute('aria-hidden', 'true');
    copy.append(...panel.cloneNode(true).children);
    for (const element of copy.querySelectorAll('[id], [autofocus]')) {
      element.removeAttribute('id');
      element.removeAttribute('autofocus');
    }
    Object.assign(copy.style, { left: rect.left - shift + 'px', top: rect.top + 'px',
      inlineSize: rect.width + 'px', blockSize: rect.height + 'px', boxShadow: style.boxShadow });
    copy.style.setProperty('--panel-from', shift + 'px');
    return copy;
  }

  function close(destination, { animate = true, keyboard = false } = {}) {
    if (!panel.open) return;
    const active = document.activeElement;
    const external = active !== document.body && !panel.contains(active) && available(active) ? active : null;
    const restingScroll = panel.scrollTop;
    const copy = animate && !reduce.matches ? exitVisual() : null;
    for (const trigger of triggers) trigger.setAttribute('aria-expanded', 'false');
    hide();
    const hit = available(opener) && opener.getBoundingClientRect();
    const openerHit = hit && opener.contains(document.elementFromPoint(hit.x + hit.width / 2, hit.y + hit.height / 2));
    const restore = destination ?? external ?? (openerHit ? opener : successor);
    const focusVisible = keyboard && !external;
    // The native close can already have focused the trigger using its pointer state.
    if (focusVisible && document.activeElement === restore && !restore.matches(':focus-visible')) restore.blur();
    if (document.activeElement !== restore) restore.focus({ preventScroll: true, focusVisible: focusVisible || undefined });
    opener = undefined;
    if (!copy) return;
    document.body.append(copy);
    copy.scrollTop = restingScroll;
    if (!copy.getAnimations().length) return copy.remove();
    ghost = copy;
    copy.addEventListener('animationend', () => { if (ghost === copy) removeGhost(); }, { once: true });
  }

  for (const trigger of triggers) {
    trigger.hidden = false;
    trigger.addEventListener('click', () => open(trigger), options);
  }
  closeButton.addEventListener('click', () => close(), options);
  document.getElementById('panel-retire').addEventListener('click', () => {
    opener.hidden = true;
    close();
  }, options);

  document.addEventListener('click', event => {
    const anchor = event.target.closest('a[href^="#"]');
    if (!anchor || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const target = document.getElementById(anchor.hash.slice(1));
    if (target) close(target, { animate: false });
  }, options);
  document.addEventListener('keydown', event => {
    if (!panel.open || event.defaultPrevented) return;
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      return close(undefined, { keyboard: true });
    }
    if (event.key === 'Tab' && panel.matches(':modal')) {
      // Keep native traversal inside the current dialog at the browser-chrome boundary.
      const controls = [...panel.querySelectorAll('button, textarea, a[href]')].filter(available);
      const edge = event.shiftKey ? controls.at(0) : controls.at(-1);
      if (document.activeElement !== edge) return;
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls.at(0)).focus();
    }
  }, options);
  panel.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  }, options);
  narrow.addEventListener('change', () => {
    removeGhost();
    if (!panel.open) return;
    const active = panel.contains(document.activeElement) ? document.activeElement : closeButton;
    hide();
    show();
    if (document.activeElement !== active) active.focus({ preventScroll: true });
  }, options);
  reduce.addEventListener('change', () => {
    if (!reduce.matches) return;
    endEntrance();
    removeGhost();
  }, options);

  return () => {
    listeners.abort();
    close(undefined, { animate: false });
    removeGhost();
    for (const trigger of triggers) trigger.hidden = true;
  };
}
