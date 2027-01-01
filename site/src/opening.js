// The parser may yield after this script. Start on the heading's first paint.
(() => {
  try {
    if (sessionStorage.getItem('ts-title')) return;
    sessionStorage.setItem('ts-title', '1');
  } catch { return; }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (location.hash || document.hidden || reduce.matches || !Element.prototype.animate ||
      !CSS.supports('clip-path', 'inset(0)') || performance.getEntriesByType('navigation')[0]?.type !== 'navigate') return;

  const events = new AbortController();
  const { signal } = events;
  const mark = document.querySelector('.nav .brand-mark').cloneNode(true);
  const ruler = document.createElement('b');
  ruler.className = 'title-rule';
  ruler.setAttribute('aria-hidden', 'true');
  const motions = [];
  function finish() {
    events.abort();
    cancelAnimationFrame(frame);
    for (const motion of motions) motion.cancel();
    mark.remove();
    ruler.remove();
  }
  // A mobile viewport can emit resize during initialization without changing size.
  const { innerWidth: width, innerHeight: height } = window;
  window.addEventListener('resize', () => {
    if (innerWidth !== width || innerHeight !== height) finish();
  }, { signal });
  for (const type of ['pointerdown', 'keydown', 'click', 'wheel', 'scroll', 'pagehide']) {
    window.addEventListener(type, finish, { capture: true, passive: true, signal });
  }
  document.addEventListener('visibilitychange', finish, { signal });
  reduce.addEventListener('change', finish, { signal });

  let frame = requestAnimationFrame(start);
  function start() {
    const title = document.querySelector('.cover h1');
    if (!title && document.readyState === 'loading') {
      frame = requestAnimationFrame(start);
      return;
    }
    if (!title?.querySelector('i')) return finish();
    const rect = title.getBoundingClientRect();
    const css = getComputedStyle(title);
    const duration = parseFloat(css.getPropertyValue('--dur')) * 1000;
    const tick = parseFloat(css.getPropertyValue('--tick'));
    const easing = css.getPropertyValue('--ease').trim();
    if (!duration || rect.top >= innerHeight || rect.bottom <= 0) return finish();

    // Measure the shaped text, including the final dot and the serif beyond the last advance.
    const range = document.createRange();
    let delay = tick;
    for (const word of title.querySelectorAll('span')) {
      const box = word.getBoundingClientRect();
      const stops = [box.left];
      range.setStart(word.firstChild, 0);
      for (let i = 1; i <= word.firstChild.length; i++) {
        range.setEnd(word.firstChild, i);
        stops.push(range.getBoundingClientRect().right);
      }
      if (word.lastElementChild) stops.push(box.right);
      stops[stops.length - 1] -= parseFloat(css.letterSpacing);
      motions.push(word.animate(stops.map(x => ({
        clipPath: `inset(-50% ${box.right - x}px -50% 0)`, easing,
      })), { duration, delay, fill: 'backwards' }));
      motions.push(ruler.animate(stops.map((x, i) => ({
        transform: `translate(${x - rect.left}px, ${box.top - rect.top}px)`, opacity: i % 2 ? .8 : 1, easing,
      })), { duration, delay, fill: 'forwards' }));
      delay += duration;
    }

    document.querySelector('.edition').append(mark);
    title.append(ruler);
    motions.push(mark.animate([{ opacity: 'var(--enter-opacity)' }, { opacity: 1 }], { duration, easing }));
    motions.push(mark.animate([{ opacity: 1 }, { opacity: 0 }], { duration, delay: delay + tick, easing }));
    const close = ruler.animate([{ clipPath: 'inset(0 -1em)' }, { clipPath: 'inset(50% -1em)' }],
      { duration, delay: delay + tick, easing });
    motions.push(close);
    close.onfinish = finish;
  }
})();
