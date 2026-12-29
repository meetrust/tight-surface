export function guideMotion(root, signal) {
  const css = getComputedStyle(document.documentElement);
  const token = name => css.getPropertyValue(name).trim();
  const ms = name => parseFloat(token(name)) * (token(name).endsWith('ms') ? 1 : 1000);
  const duration = ms('--dur');
  const timing = { id: 'guide', duration, easing: token('--ease') };
  const shift = token('--enter-shift');
  const from = Number(token('--enter-opacity'));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const enabled = () => duration > 0 && !reduce.matches && !document.hidden && !!root.animate;
  const inView = box => box.bottom > 0 && box.top < innerHeight;
  const rows = root.querySelector('#rows');
  const exits = new Map();

  function stop() {
    for (const animation of root.getAnimations?.({ subtree: true }) ?? []) {
      // Changing the motion preference can start a new lift under a stationary mouse.
      if (animation.id === 'guide' || animation.effect.target.matches('.entry > span')) animation.cancel();
    }
    for (const { copy } of exits.values()) copy.remove();
    exits.clear();
  }

  reduce.addEventListener('change', stop, { signal });
  document.addEventListener('visibilitychange', stop, { signal });
  signal.addEventListener('abort', stop, { once: true });

  function enter(view, direction) {
    if (!enabled() || !inView(view.getBoundingClientRect())) return;
    const x = direction > 0 ? shift : '-' + shift;
    view.animate([{ opacity: from, transform: `translateX(${x})` }, { opacity: 1, transform: 'none' }], timing);
  }

  const total = root.querySelector('#total');
  const roll = root.querySelector('.roll');
  let lastChange = -Infinity;
  function count(value, size, animate) {
    const label = `显示 ${value} / ${size} 项`;
    if (total.textContent === label) return;
    total.textContent = label;
    const now = performance.now();
    const slide = animate && enabled() && now - lastChange >= duration && inView(roll.getBoundingClientRect());
    if (animate) lastChange = now;
    roll.getAnimations?.({ subtree: true }).forEach(a => a.cancel());
    const digits = [...String(value)].reverse();
    while (roll.childElementCount > digits.length) roll.firstChild.remove();
    digits.forEach((digit, index) => {
      let slot = roll.children[roll.childElementCount - 1 - index];
      if (!slot) {
        slot = document.createElement('span');
        slot.className = 'roll-d';
        roll.prepend(slot);
      }
      const old = slot.textContent;
      if (old === digit) return;
      slot.dataset.before = old;
      slot.textContent = digit;
      if (slide && old) slot.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], timing);
    });
  }

  function retire(item, box, opacity, frame) {
    const copy = item.cloneNode(true);
    copy.removeAttribute('id');
    copy.querySelector('a')?.removeAttribute('href');
    copy.inert = true;
    copy.setAttribute('aria-hidden', 'true');
    copy.classList.add('exit');
    copy.style.top = box.top - frame.top + 'px';
    rows.append(copy);
    const fade = copy.animate([{ opacity }, { opacity: 0 }], { ...timing, fill: 'forwards' });
    exits.set(item, { copy, fade });
    fade.onfinish = () => {
      copy.remove();
      if (exits.get(item)?.copy === copy) exits.delete(item);
    };
  }

  function reflow(items, keep, origin) {
    if (!origin || !enabled()) {
      for (const item of items) item.hidden = !keep.has(item);
      return;
    }
    // Read before cancelling so a reversal starts at the painted position and opacity.
    const frame = rows.getBoundingClientRect();
    const before = new Map();
    for (const item of items) {
      const shown = exits.get(item)?.copy ?? item;
      if (!shown.hidden && getComputedStyle(shown).visibility !== 'hidden') {
        before.set(item, { box: shown.getBoundingClientRect(), opacity: Number(getComputedStyle(shown).opacity) });
      }
    }
    rows.getAnimations().forEach(a => a.cancel());
    for (const item of items) {
      const old = before.get(item);
      const exit = exits.get(item);
      if (exit && keep.has(item)) {
        exit.fade.cancel();
        exit.copy.remove();
        exits.delete(item);
      }
      if (!keep.has(item) && !exit && old && inView(old.box)) retire(item, old.box, old.opacity, frame);
      item.getAnimations().forEach(a => a.cancel());
      item.hidden = !keep.has(item);
    }

    let delay = 0;
    for (const { fade } of exits.values()) delay = Math.max(delay, duration - fade.currentTime);
    const entering = [];
    const source = origin.getBoundingClientRect();
    let moved = false;
    for (const item of keep) {
      const box = item.getBoundingClientRect();
      const old = before.get(item);
      if (!old) {
        if (inView(box)) entering.push({ item, distance: Math.hypot(
          box.x + box.width / 2 - source.x - source.width / 2, box.y + box.height / 2 - source.y - source.height / 2) });
        continue;
      }
      if (!inView(box) && !inView(old.box)) continue;
      if (old.opacity < 1) item.animate([{ opacity: old.opacity }, { opacity: 1 }], timing);
      const dy = old.box.y - box.y;
      if (!dy) continue;
      moved = true;
      item.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { ...timing, delay, fill: 'backwards' });
    }
    // Keep the footer below departing rows until the surviving rows move up.
    const height = rows.getBoundingClientRect().height;
    if (frame.height > height && (delay || moved)) {
      rows.animate([{ minHeight: frame.height + 'px' }, { minHeight: height + 'px' }], { ...timing, delay, fill: 'backwards' });
    }
    if (moved) delay += duration;
    entering.sort((a, b) => a.distance - b.distance);
    const gap = Math.min(ms('--stagger'), ms('--stagger-max') / Math.max(1, entering.length - 1));
    entering.forEach(({ item }, i) => {
      item.animate([
        { visibility: 'hidden', opacity: from, transform: `translateY(${shift})` },
        { visibility: 'visible', opacity: 1, transform: 'none' },
      ], { ...timing, delay: delay + i * gap, fill: 'backwards' });
    });
  }
  return { count, enter, reflow, stop };
}
