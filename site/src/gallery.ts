const gallery = document.querySelector<HTMLElement>('#gallery')!;
const filters = [...gallery.querySelectorAll<HTMLButtonElement>('[data-filter]')];
const tiles = [...gallery.querySelectorAll<HTMLElement>('[data-kind]')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const css = getComputedStyle(document.documentElement);
const timing = { duration: parseFloat(css.getPropertyValue('--dur')) * 1000, easing: css.getPropertyValue('--ease') };
let current = filters[0];
let revision = 0;

const plates = [...document.querySelectorAll<HTMLAnchorElement>('.plates a')];
const panels = plates.map(link => document.getElementById(link.hash.slice(1))!);
const compact = matchMedia('(max-width: 760px)');

function openPlate(hash: string) {
  const active = plates.find(link => link.hash === hash);
  if (!active) return;
  plates.forEach((link, index) => {
    if (link === active) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
    panels[index].hidden = link !== active;
  });
}

openPlate(plates.some(link => link.hash === location.hash) ? location.hash : plates[0].hash);
window.addEventListener('hashchange', () => {
  openPlate(location.hash);
  const saved = filters.find(f => f.dataset.filter === history.state?.gallery?.kind);
  if (saved && saved !== current) show(saved);
  // A fragment change within this page can point into a filtered-out example.
  const target = gallery.querySelector<HTMLElement>(':target');
  if (target?.closest('[data-kind][inert]')) {
    show(filters[0]);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: 'instant' });
  }
});
for (const link of plates) link.onfocus = () => {
  if (link.matches(':focus-visible')) link.scrollIntoView({ block: 'nearest', behavior: 'instant' });
};
compact.addEventListener('change', () => {
  if (!compact.matches && document.activeElement?.matches('.switch-plate')) {
    plates.find(link => link.hasAttribute('aria-current'))?.focus({ preventScroll: true });
  }
});
window.addEventListener('resize', () => {
  const active = document.activeElement;
  if (!active?.matches('.atlas :focus-visible')) return;
  const block = active.matches('.showcase, .plates') ? 'start' : 'nearest';
  active.scrollIntoView({ block, behavior: 'instant' });
});
document.querySelector('.cover a[href="#compare"]')!.addEventListener('click', event => {
  if (event instanceof MouseEvent && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) openPlate('#compare');
});
for (const link of plates) link.onclick = event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  openPlate(link.hash);
  if (compact.matches) {
    const panel = document.getElementById(link.hash.slice(1))!;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ behavior: 'instant' });
  } else {
    link.focus({ preventScroll: true });
    const atlas = link.parentElement!;
    const box = atlas.getBoundingClientRect();
    if (box.top < galleryTop() || box.bottom > innerHeight / 2) {
      (box.height > innerHeight / 2 ? link : atlas).scrollIntoView();
    }
  }
  history.replaceState({ ...history.state, gallery: { kind: current.dataset.filter } }, '', link.hash);
};

// Reflow keeps focus on the filter. Retiring examples stop accepting input immediately.
async function show(filter: HTMLButtonElement, animate = false) {
  const turn = ++revision;
  current = filter;
  const kind = filter.dataset.filter;
  const keep = tiles.filter(tile => kind === 'all' || tile.dataset.kind === kind);
  for (const button of filters) button.setAttribute('aria-pressed', String(button === current));
  gallery.querySelector('#matches')!.textContent = '显示 ' + keep.length + ' / ' + tiles.length + ' 组';
  const canMove = animate && !reduce.matches && !document.hidden;
  const before = new Map(tiles.filter(t => !t.hidden).map(t => [t, t.getBoundingClientRect()]));
  const exits: Promise<Animation>[] = [];
  for (const tile of tiles) {
    const opacity = getComputedStyle(tile).opacity;
    for (const motion of tile.getAnimations()) motion.cancel();
    tile.inert = !keep.includes(tile);
    if (!canMove || tile.hidden) continue;
    if (tile.inert || opacity !== '1') {
      const fade = tile.animate([{ opacity }, { opacity: tile.inert ? 0 : 1 }], { ...timing, fill: 'forwards' });
      if (tile.inert) exits.push(fade.finished);
    }
  }
  if (exits.length) await Promise.allSettled(exits);
  if (turn !== revision) return;
  for (const tile of tiles) {
    tile.hidden = tile.inert;
    for (const motion of tile.getAnimations()) motion.cancel();
  }
  if (!canMove) return;
  const entering: HTMLElement[] = [];
  let moved = false;
  for (const tile of keep) {
    const old = before.get(tile);
    const box = tile.getBoundingClientRect();
    if (box.top > innerHeight || box.bottom < 0) continue;
    if (!old) entering.push(tile);
    else if (old.x !== box.x || old.y !== box.y) {
      moved = true;
      tile.animate([{ transform: `translate(${old.x - box.x}px, ${old.y - box.y}px)` }, { transform: 'none' }], timing);
    }
  }
  const origin = filter.getBoundingClientRect();
  const distance = (tile: HTMLElement) => {
    const r = tile.getBoundingClientRect();
    return Math.hypot(r.x + r.width/2 - origin.x - origin.width/2, r.y + r.height/2 - origin.y - origin.height/2);
  };
  const step = Math.min(parseFloat(css.getPropertyValue('--stagger')), parseFloat(css.getPropertyValue('--stagger-max')) / Math.max(1, entering.length - 1));
  entering.sort((a,b) => distance(a) - distance(b)).forEach((tile, i) => tile.animate([
    { visibility: 'hidden', opacity: 'var(--enter-opacity)', transform: 'translateY(var(--enter-shift))' },
    { visibility: 'visible', opacity: 1, transform: 'none' },
  ], { ...timing, delay: (moved ? timing.duration : 0) + i * step, fill: 'backwards' }));
}

function settle() {
  if (tiles.some(t => t.getAnimations().length)) show(current);
}
for (const filter of filters) filter.onclick = () => {
  if (filter === current) return;
  show(filter, true);
  // A new choice supersedes the last example when returning from another page.
  const url = location.hash.startsWith('#demo-') ? location.pathname + location.search : location.href;
  history.replaceState({ ...history.state, gallery: { kind: filter.dataset.filter } }, '', url);
};
gallery.addEventListener('keydown', e => { if (e.key === 'Tab') settle(); });
reduce.addEventListener('change', settle);
document.addEventListener('visibilitychange', settle);
window.addEventListener('resize', settle);
window.addEventListener('pagehide', settle);
show(current);

// History owns Back. The example's existing local #fragment link also works on a fresh page.
gallery.addEventListener('click', event => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[id^="demo-"]');
  if (!link || event.defaultPrevented) return;
  const saved = { id: link.id, kind: current.dataset.filter,
    plate: plates.find(p => p.hasAttribute('aria-current'))?.hash, top: link.getBoundingClientRect().top };
  history.replaceState({ ...history.state, gallery: saved }, '');
  try { sessionStorage.setItem('ts-gallery', JSON.stringify(saved)); } catch {}
});

window.addEventListener('pageshow', () => {
  let saved = history.state?.gallery;
  if (!saved && location.hash.startsWith('#demo-')) {
    try { saved = JSON.parse(sessionStorage.getItem('ts-gallery')!); } catch {}
    if ('#' + saved?.id !== location.hash) return;
  }
  const link = document.getElementById(saved?.id);
  const filter = filters.find(f => f.dataset.filter === saved?.kind);
  if (!filter) return;
  show(filter);
  if (!link) return;
  openPlate(saved.plate);
  // WebKit can still apply the native fragment scroll during the first frame.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    link.focus({ preventScroll: true });
    const r = link.getBoundingClientRect();
    const top = Math.min(innerHeight - r.height - 8, Math.max(saved.top, galleryTop()));
    scrollBy({ top: r.top - top, behavior: 'instant' });
  }));
});

function galleryTop() {
  return document.querySelector('.nav')!.getBoundingClientRect().bottom + 8;
}
