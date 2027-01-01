export const groups = [
  { id: 'export', label: 'Export', actions: ['Markdown', 'PDF', 'Plain text'] },
  { id: 'share', label: 'Share', actions: ['Review link', 'Read-only link', 'Team link'] },
];

const hoverDelay = 100;
const leaveDelay = 140;
const crossingLimit = 420;

function aimsAtPanel(point, start, destination) {
  const direction = Math.sign(destination.left + destination.width / 2 - start.x);
  const distance = (point.x - start.x) * direction;
  const edgeA = (destination.left - start.x) * direction;
  const edgeB = (destination.right - start.x) * direction;
  const near = Math.max(distance, Math.min(edgeA, edgeB));
  const far = Math.max(edgeA, edgeB);
  if (distance <= 0 || near > far) return false;
  const slope = (point.y - start.y) / distance;
  const atNear = start.y + near * slope;
  const atFar = start.y + far * slope;
  // A diagonal can reach the target through either corner after integer input rounding.
  return Math.min(atNear, atFar) <= destination.bottom + 2 && Math.max(atNear, atFar) >= destination.top - 2;
}

export function bindMenuHover(changeBranch) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let timer;
  let pending;
  let origin;
  let point;
  let hoverBranch;

  function cancel() {
    clearTimeout(timer);
    pending = undefined;
  }
  function reset() {
    cancel();
    origin = point = hoverBranch = undefined;
  }
  function schedule(key, delay, action) {
    if (pending === key) return;
    cancel();
    pending = key;
    timer = setTimeout(() => {
      pending = undefined;
      action();
    }, delay);
  }
  function activeBranch() {
    return document.querySelector('[data-root-popup][data-open] [data-branch][data-active]')?.dataset.branch;
  }
  function keyboardOwns(branch) {
    const focused = document.activeElement;
    return branch && focused?.matches(':focus-visible') &&
      (focused.dataset.branch === branch || focused.closest('[data-submenu]')?.dataset.submenu === branch);
  }
  function openHover(branch) {
    if (keyboardOwns(activeBranch())) return;
    hoverBranch = branch;
    origin = { ...point, branch, inPopup: false };
    changeBranch(branch);
  }
  function closeHover(delay) {
    const previous = activeBranch();
    if (!previous || delay !== crossingLimit && hoverBranch !== previous) return cancel();
    schedule(`close-${delay}`, delay, () => {
      if (activeBranch() !== previous || keyboardOwns(previous)) return;
      if (delay === crossingLimit && point) {
        const hit = document.elementFromPoint(point.x, point.y);
        if (hit?.closest(`[data-branch="${previous}"], [data-submenu="${previous}"]`)) return;
        const sibling = hit?.closest('[data-root-popup][data-open] [data-branch]');
        if (sibling) return openHover(sibling.dataset.branch);
      }
      if (hoverBranch !== previous) return;
      changeBranch(null);
      reset();
    });
  }

  document.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    const menu = document.querySelector('[data-root-popup][data-open]');
    if (!menu) return reset();
    const trigger = menu.querySelector('[data-branch][data-active]');
    const branch = trigger?.dataset.branch;
    const popup = branch && document.querySelector(`[data-submenu="${branch}"][data-open]`);
    point = { x: event.clientX, y: event.clientY };
    const hovered = event.target.closest('[data-branch]')?.dataset.branch;
    if (popup && (trigger.contains(event.target) || popup.contains(event.target))) {
      origin = { ...point, branch, inPopup: popup.contains(event.target) };
      return cancel();
    }
    if (popup && origin?.branch === branch) {
      const destination = (origin.inPopup ? trigger : popup).getBoundingClientRect();
      if (aimsAtPanel(point, origin, destination)) return closeHover(crossingLimit);
    }
    origin = undefined;
    if (hovered && hovered !== branch && menu.contains(event.target)) {
      schedule(hovered, hoverDelay, () => openHover(hovered));
    } else {
      closeHover(leaveDelay);
    }
  }, options);

  document.addEventListener('pointerout', event => {
    if (event.pointerType === 'mouse' && !event.relatedTarget) {
      point = undefined;
      closeHover(leaveDelay);
    }
  }, options);
  document.addEventListener('pointerdown', reset, options);
  document.addEventListener('keydown', reset, options);
  return { reset, destroy() { reset(); listeners.abort(); } };
}

export function selectAction(action) {
  document.getElementById('menu-result').textContent = `${action} selected.`;
}
