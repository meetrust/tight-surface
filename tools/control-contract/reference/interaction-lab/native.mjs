import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { bindMenuHover, groups, selectAction } from './menu-hover.mjs';
import { bindDisclosure } from './disclosure.mjs';

export function mountMenu(slot, edge = slot.dataset.edge) {
  slot.innerHTML = `
    <button class="ref-button" id="file-actions" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="file-menu">File actions</button>
    <div class="lab-popup lab-positioner" id="file-menu" role="menu" tabindex="-1" aria-labelledby="file-actions" data-root-popup hidden>
      ${groups.map(({ id, label }) => `
        <button type="button" role="menuitem" tabindex="-1" data-branch="${id}" id="branch-${id}" aria-haspopup="menu"
          aria-expanded="false" aria-controls="menu-${id}">
          ${label}
          <svg width="16" height="16" class="ref-glyph" aria-hidden="true" focusable="false"><use href="#i-chevron-right"/></svg>
        </button>`).join('')}
      <button type="button" role="menuitem" tabindex="-1" data-close-menu>Close menu</button>
    </div>
    ${groups.map(({ id, actions }) => `
      <div class="lab-popup lab-positioner" id="menu-${id}" role="menu" tabindex="-1" aria-labelledby="branch-${id}"
        data-submenu="${id}" data-sub-positioner hidden>
        ${actions.map(action => `<button type="button" role="menuitem" tabindex="-1" data-action>${action}</button>`).join('')}
      </div>`).join('')}`;
  const trigger = slot.querySelector('#file-actions');
  const menu = slot.querySelector('[data-root-popup]');
  const items = popup => [...popup.querySelectorAll('[role=menuitem]')];
  const listeners = new AbortController();
  const listenerOptions = { signal: listeners.signal };
  let branch = null;
  let stopRoot;
  let stopChild;
  const hover = bindMenuHover(next => setBranch(next));

  function place(popup, anchor, placement, focus = null) {
    const focusOwner = document.activeElement;
    popup.style.position = 'fixed';
    popup.style.visibility = 'hidden';
    popup.hidden = false;
    let active = true;
    const cleanup = autoUpdate(anchor, popup, async () => {
      const { x, y, placement: actual } = await computePosition(anchor, popup, {
        strategy: 'fixed', placement, middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8, crossAxis: true })],
      });
      if (!active) return;
      Object.assign(popup.style, { left: `${x}px`, top: `${y}px`, visibility: '' });
      popup.dataset.side = actual.split('-')[0];
      popup.dataset.open = '';
      if (focus && (document.activeElement === focusOwner || document.activeElement === anchor || document.activeElement === document.body)) {
        focus.focus({ preventScroll: true });
      }
      focus = null;
    });
    return () => {
      active = false;
      cleanup();
      popup.hidden = true;
      delete popup.dataset.open;
    };
  }
  function setBranch(next, focus = false) {
    if (branch === next || menu.hidden && next) return;
    if (branch) {
      const old = slot.querySelector(`[data-branch="${branch}"]`);
      const oldPanel = slot.querySelector(`[data-submenu="${branch}"]`);
      if (oldPanel.contains(document.activeElement)) {
        const owner = next ? slot.querySelector(`[data-branch="${next}"]`) : old;
        owner.focus({ preventScroll: true });
      }
      old.setAttribute('aria-expanded', 'false');
      delete old.dataset.active;
      stopChild();
    }
    branch = next;
    if (next) {
      const anchor = slot.querySelector(`[data-branch="${next}"]`);
      const panel = slot.querySelector(`[data-submenu="${next}"]`);
      anchor.setAttribute('aria-expanded', 'true');
      anchor.dataset.active = '';
      stopChild = place(panel, anchor, 'right-start', focus ? items(panel)[0] : null);
    }
  }
  function close(focus = null) {
    if (menu.hidden) return;
    hover.reset();
    focus?.focus({ preventScroll: true });
    setBranch(null);
    trigger.setAttribute('aria-expanded', 'false');
    stopRoot();
  }
  function open(fromKeyboard, last = false) {
    trigger.setAttribute('aria-expanded', 'true');
    const placement = edge === 'end' ? 'bottom-end' : 'bottom-start';
    stopRoot = place(menu, trigger, placement, fromKeyboard ? items(menu).at(last ? -1 : 0) : menu);
  }
  slot.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (target === trigger) {
      if (menu.hidden) open(event.detail === 0);
      else close(trigger);
    } else if (target?.dataset.branch) {
      if (branch === target.dataset.branch) {
        if (event.detail === 0) items(slot.querySelector(`[data-submenu="${branch}"]`))[0].focus();
        else setBranch(null);
      } else {
        setBranch(target.dataset.branch, true);
      }
    } else if (target?.hasAttribute('data-close-menu') || target?.hasAttribute('data-action')) {
      if (target.hasAttribute('data-action')) selectAction(target.textContent);
      close(trigger);
    }
  }, listenerOptions);
  slot.addEventListener('keydown', event => {
    const { key, target } = event;
    if (target === trigger && menu.hidden && (key === 'ArrowDown' || key === 'ArrowUp')) {
      event.preventDefault();
      return open(true, key === 'ArrowUp');
    }
    if (menu.hidden) return;
    const child = target.closest('[data-submenu]');
    if (key === 'Escape' || key === 'ArrowLeft' && child) {
      event.preventDefault();
      if (child) setBranch(null);
      else close(trigger);
      return;
    }
    if (key === 'ArrowRight' && target.dataset.branch) {
      event.preventDefault();
      if (branch === target.dataset.branch) items(slot.querySelector(`[data-submenu="${branch}"]`))[0].focus();
      else setBranch(target.dataset.branch, true);
      return;
    }
    if (key === 'Tab' && event.shiftKey) {
      close(trigger);
      return;
    }
    const options = items(child ?? menu);
    const index = options.indexOf(target);
    let next;
    if (key === 'Home') next = options[0];
    if (key === 'End') next = options.at(-1);
    if (key === 'ArrowDown') next = options[(index + 1) % options.length];
    if (key === 'ArrowUp') next = options[index <= 0 ? options.length - 1 : index - 1];
    if (key.length === 1 && key.trim()) {
      next = [...options.slice(index + 1), ...options.slice(0, index + 1)]
        .find(item => item.textContent.trim().toLowerCase().startsWith(key.toLowerCase()));
    }
    if (next) {
      event.preventDefault();
      if (!child && branch !== next.dataset.branch) setBranch(null);
      next.focus({ preventScroll: true });
    }
  }, listenerOptions);
  document.addEventListener('focusin', event => {
    if (!slot.contains(event.target)) close();
  }, listenerOptions);
  document.addEventListener('click', event => {
    if (!slot.contains(event.target)) {
      const target = event.target.closest('button:not(:disabled), a[href], input:not(:disabled)');
      close(target ?? trigger);
    }
  }, listenerOptions);
  return () => {
    listeners.abort();
    hover.destroy();
    if (branch) stopChild();
    if (!menu.hidden) stopRoot();
    slot.replaceChildren();
  };
}

export function mountLab(disabled) {
  mountMenu(document.getElementById('menu-slot'));
  const slot = document.getElementById('disclosure-slot');
  slot.innerHTML = `
    <div class="notes-row" id="notes">
      <button type="button" class="ref-button" data-notes-open aria-expanded="false" aria-controls="notes-preview">Open notes</button>
      <button type="button" class="ref-button" aria-expanded="false" aria-controls="notes-secondary">Toggle pin button</button>
      <div class="notes-secondary" id="notes-secondary" inert>
        <button type="button" class="ref-button" aria-pressed="false" ${disabled ? 'disabled' : ''}>Pin notes</button>
      </div>
    </div>`;
  bindDisclosure(slot.firstElementChild);
}
