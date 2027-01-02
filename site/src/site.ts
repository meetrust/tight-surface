import { base } from './nav';

const html = document.documentElement;
const theme = document.querySelector<HTMLButtonElement>('.theme')!;
const drawer = document.querySelector<HTMLDialogElement>('#drawer')!;
const menu = document.querySelector<HTMLButtonElement>('.menu-btn')!;
const back = document.querySelector<HTMLAnchorElement>('.backtop')!;
const nav = document.querySelector<HTMLElement>('.nav-in ol')!;
const toc = document.querySelector<HTMLElement>('.toc');
const narrow = matchMedia('(max-width: 1024px)');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// The navigation module can run before :target is available.
const from = new URLSearchParams(location.search).get('from');
const galleryReturn = /^\/#demo-[\w-]+$/.test(from ?? '');
if (from && (galleryReturn || from.startsWith('/examples/guide/?'))) {
  const link = document.createElement('a');
  link.setAttribute('href', base + from);
  link.textContent = galleryReturn ? '返回示例画廊' : '返回交互速查';
  document.getElementById(location.hash.slice(1))?.after(link);
}

function themeState() {
  theme.setAttribute('aria-pressed', String(html.dataset.theme === 'day'));
  for (const link of document.querySelectorAll<HTMLAnchorElement>(`a[href^="${base}/examples/"], .tiles a[id^="demo-"]`)) {
    const params = new URLSearchParams(link.search);
    const id = link.id.startsWith('demo-') ? link.id : link.closest<HTMLElement>('[data-ir]')?.dataset.ir
      ?? link.closest<HTMLElement>('[data-component]')?.dataset.component
      ?? link.closest('.showcase')?.id ?? link.closest('section')?.querySelector('h2')?.id;
    if (!params.has('resume')) params.set('from', location.pathname.slice(base.length) + '#' + (id || 'top'));
    if (link.pathname.startsWith(base + '/examples/')) params.set('theme', html.dataset.theme!);
    link.setAttribute('href', link.pathname + '?' + params + link.hash);
  }
}
theme.hidden = false;
themeState();
const landscape = document.querySelector<HTMLElement>('.landscape');
let reveal: Animation | undefined;
theme.onclick = () => {
  reveal?.cancel();
  html.dataset.theme = html.dataset.theme === 'day' ? 'night' : 'day';
  themeState();
  if (landscape) {
    // Keep the previous print under the incoming image while the new crop loads.
    landscape.classList.add('switched');
    if (!reduce.matches && landscape.getBoundingClientRect().bottom > 0) {
      const print = landscape.querySelector('picture.' + html.dataset.theme)!;
      const css = getComputedStyle(html);
      reveal = print.animate([
        { clipPath: 'circle(0% at var(--sun))' },
        { clipPath: 'circle(125% at var(--sun))' },
      ], { duration: parseFloat(css.getPropertyValue('--dur')) * 1000, easing: css.getPropertyValue('--ease') });
    }
  }
  try { localStorage.setItem('ts-theme', html.dataset.theme); } catch {}
};

function layout() {
  const active = document.activeElement as HTMLElement;
  const inDrawer = drawer.contains(active);
  if (drawer.open) drawer.close();
  menu.hidden = !narrow.matches;
  if (narrow.matches) {
    drawer.append(toc ?? nav);
    if (toc) nav.hidden = true;
    if (toc?.contains(active) || nav.contains(active)) menu.focus();
  } else {
    nav.hidden = false;
    if (toc) document.querySelector('#rail')!.append(toc);
    else document.querySelector('.controls')!.before(nav);
    if (inDrawer && active instanceof HTMLAnchorElement && active.getClientRects().length) active.focus();
    else if (active === menu || inDrawer) theme.focus();
  }
}
layout();
narrow.addEventListener('change', layout);
menu.onclick = () => {
  menu.focus({ preventScroll: true });
  drawer.showModal();
  menu.setAttribute('aria-expanded', 'true');
};
drawer.onclose = () => menu.setAttribute('aria-expanded', 'false');
function revealDrawerLink() {
  drawer.querySelector('a:focus-visible')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}
drawer.addEventListener('focusin', revealDrawerLink);
window.addEventListener('resize', () => {
  revealDrawerLink();
  const active = document.activeElement;
  if (active?.matches('.term :is([data-copy], pre):focus-visible')) {
    // Keep a short command and its copy feedback together for the next Tab.
    const term = active.closest('.term')!;
    const target = term.clientHeight <= innerHeight / 2 ? term : active.closest('.term-bar') ?? active;
    target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
});
drawer.addEventListener('click', e => {
  const link = (e.target as Element).closest('a');
  if (link || e.target === drawer) drawer.close();
});

const chapters = Array.from(document.querySelectorAll<HTMLAnchorElement>('.sub a'), link => ({
  link, target: document.getElementById(decodeURIComponent(link.hash.slice(1)))!,
}));
const header = document.querySelector<HTMLElement>('.nav')!;
let current: HTMLAnchorElement | undefined;
function position() {
  header.toggleAttribute('data-scrolled', scrollY > 0);
  back.hidden = scrollY < 900;
  const edge = header.getBoundingClientRect().bottom + 32;
  const end = scrollY + innerHeight >= html.scrollHeight - 1;
  const selected = end && chapters.find(({ link, target }) =>
    link.hash === location.hash && target.getBoundingClientRect().top >= header.offsetHeight);
  const next = selected ? selected.link : chapters.findLast(({target}) => end || target.getBoundingClientRect().top <= edge)?.link;
  if (next === current) return;
  current?.removeAttribute('aria-current');
  next?.setAttribute('aria-current', 'location');
  current = next;
}
position();
window.addEventListener('scroll', position, { passive: true });
window.addEventListener('resize', position);
window.addEventListener('pageshow', event => {
  if (event.persisted) {
    try { html.dataset.theme = localStorage.getItem('ts-theme') || html.dataset.theme; } catch {}
    themeState();
  }
  const target = document.querySelector<HTMLElement>(':target');
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
  if (!event.persisted && target && navigation?.type === 'navigate') {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: 'instant' });
  }
  position();
  html.classList.add('ready');
});
window.addEventListener('hashchange', position);

// Keep native fragment history. Stop an in-flight scroll on user takeover.
let destination: HTMLElement | null = null;
document.addEventListener('click', e => {
  const link = (e.target as Element).closest('a[href^="#"]');
  if (!link || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const target = document.getElementById(decodeURIComponent(link.getAttribute('href')!.slice(1)));
  if (!target) return;
  // Let fragment navigation set focus once so Tab continues from the heading.
  destination = reduce.matches ? null : target;
});
function interrupt() {
  if (!destination) return;
  destination = null;
  // A zero-distance scroll may leave the compositor's fragment animation running.
  const top = scrollY;
  html.scrollTo({ top: top > 0 ? top - 1 : 1, behavior: 'instant' });
  html.scrollTo({ top, behavior: 'instant' });
}
window.addEventListener('wheel', e => {
  if (!e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) interrupt();
}, { passive: true });
window.addEventListener('touchstart', interrupt, { passive: true });
window.addEventListener('keydown', e => {
  if (['Tab','PageUp','PageDown','ArrowUp','ArrowDown','Home','End',' '].includes(e.key)) interrupt();
});
document.addEventListener('scrollend', () => { destination = null; });
reduce.addEventListener('change', () => {
  if (reduce.matches) reveal?.cancel();
  if (reduce.matches) destination?.scrollIntoView({ behavior: 'instant' });
  destination = null;
});
window.addEventListener('pagehide', () => { destination = null; reveal?.cancel(); if (drawer.open) drawer.close(); });

const feedbackMs = parseFloat(getComputedStyle(html).getPropertyValue('--dur-loop')) * 1000;
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  button.hidden = false;
  const code = button.closest('.term')!.querySelector('code')!;
  const result = button.parentElement!.querySelector('[role=status]')!;
  const icon = button.querySelector('use')!;
  const pre = code.parentElement!;
  // Like the Lab table, keep arrow keys local in WebKit when the code overflows.
  pre.onkeydown = e => {
    if (e.target !== pre || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey ||
        e.metaKey || e.shiftKey || pre.scrollWidth <= pre.clientWidth ||
        !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    pre.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * pre.clientWidth / 4, behavior: 'instant' });
  };
  let timer: number;
  let attempt = 0;
  function reset() {
    attempt++;
    clearTimeout(timer);
    button.classList.remove('ok');
    icon.setAttribute('href', '#i-code');
    result.textContent = '';
  }
  code.addEventListener('change', reset);
  window.addEventListener('pagehide', reset);
  button.onclick = async () => {
    clearTimeout(timer);
    const id = ++attempt;
    let ok = false;
    try {
      await navigator.clipboard.writeText(code.textContent!);
      ok = true;
    } catch {
      if (id !== attempt || button.closest('[hidden]')) return;
      const selection = getSelection()!;
      button.focus({ preventScroll: true });
      selection.selectAllChildren(code);
      try { ok = document.execCommand('copy'); } catch {}
      if (ok) selection.removeAllRanges();
    }
    if (id !== attempt) return;
    button.classList.toggle('ok', ok);
    icon.setAttribute('href', ok ? '#i-check' : '#i-x');
    result.textContent = ok ? '已复制' : '复制失败，请手动复制';
    if (ok) timer = window.setTimeout(reset, feedbackMs);
  };
}
