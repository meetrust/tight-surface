const base = new URL('.', import.meta.url).pathname.slice(0, -1);
const params = new URLSearchParams(location.search);
const html = document.documentElement;
const home = document.querySelector('#lab-home');
const from = params.get('from');
const fallback = home.getAttribute('href');
const guide = document.querySelector('.guide');
const loaders = document.querySelectorAll('[name=loader]');
let loader = params.get('loader');

// The reference pages set their own query string during mounting.
function navigation() {
  const local = /^\/(?:(?:start|foundations|components|interaction|patterns|contracts|adoption)\/|examples\/guide\/(?:\?[^#]*)?)?#[\w-]+$/;
  home.href = local.test(from) ? base + from : fallback;
  if (home.pathname === base + '/examples/guide/') {
    const back = new URL(home.href);
    back.searchParams.set('theme', html.dataset.theme);
    home.href = back;
    home.textContent = '返回交互速查';
  } else if (home.hash === '#loaders') {
    home.textContent = '返回四种加载器';
    if (loader) home.search = '?loader=' + encodeURIComponent(loader);
  } else if (home.pathname === base + '/') home.textContent = '返回首页';
  else if (home.pathname !== base + '/interaction/') home.textContent = home.pathname === base + '/patterns/' ? '返回界面模式' : '返回文档';

  for (const link of document.querySelectorAll('.try a[href^="/"]')) {
    const url = new URL(link.href);
    const back = new URL(location.href);
    back.hash = link.closest('article').querySelector('h2').id;
    back.searchParams.set('resume', '1');
    url.searchParams.set('from', back.pathname.slice(base.length) + back.search + back.hash);
    if (url.pathname.startsWith(base + '/examples/')) {
      url.searchParams.set('theme', html.dataset.theme);
      if (params.get('adapter') === 'react') url.searchParams.set('adapter', 'react');
    }
    link.href = url.pathname + url.search + url.hash;
  }
}

if (guide) {
  guide.addEventListener('click', event => {
    const link = event.target.closest('.try a[href^="/"]');
    if (!link) return;
    const saved = {
      term: guide.querySelector('#query').value,
      family: guide.querySelector('#families :checked').value,
      open: !guide.querySelector('#families').hidden,
      checks: guide.querySelector('#checks').getAttribute('aria-selected') === 'true',
      details: link.closest('article').querySelector('details').open,
    };
    try { sessionStorage.setItem('ts-guide' + location.hash, JSON.stringify(saved)); } catch {}
  });
}

function resumeGuide() {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem('ts-guide' + location.hash)); } catch {}
  const title = document.querySelector('article h2:target');
  if (!saved || !title) return;
  guide.querySelector('#query').value = saved.term;
  for (const radio of guide.querySelectorAll('#families input')) {
    if (radio.value === saved.family) radio.checked = true;
  }
  if (saved.open) guide.querySelector('#directory').click();
  if (saved.checks) guide.querySelector('#checks').click();
  title.closest('article').querySelector('details').open = saved.details;
  title.focus();
}

document.addEventListener('DOMContentLoaded', () => {
  if (!params.has('theme')) {
    let light = matchMedia('(prefers-color-scheme: light)').matches;
    try {
      const preference = localStorage.getItem('ts-theme');
      if (preference) light = preference === 'day';
    } catch {}
    html.dataset.theme = light ? 'day' : 'night';
    html.dataset.mode = light ? 'light' : 'dark';
    document.querySelector('#day')?.setAttribute('aria-pressed', String(light));
  }
});

window.addEventListener('pageshow', event => requestAnimationFrame(() => {
  navigation();
  if (event.persisted) return;
  const choice = [...loaders].find(input => input.value === loader);
  if (choice) choice.checked = true;

  // React may attach after pageshow. Restore only once the real controls are ready.
  const target = document.querySelector('.review :target');
  const host = target ? document.querySelector('#workspace') : params.has('resume') && guide;
  if (!host) return;
  function restore() {
    if (guide) return resumeGuide();
    if (!target.getClientRects().length) return;
    if (!target.matches('button, summary')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  }
  if (guide ? guide.hasAttribute('data-guide') : !host.hidden) return restore();
  const ready = new MutationObserver(() => {
    ready.disconnect();
    restore();
  });
  ready.observe(host, { attributeFilter: [guide ? 'data-guide' : 'hidden'] });
  window.addEventListener('pagehide', () => ready.disconnect(), { once: true });
}));

for (const choice of loaders) choice.addEventListener('change', () => {
  loader = choice.value;
  navigation();
});

document.querySelector('#day')?.addEventListener('click', () => {
  // Read the result after the shared press handler accepts or cancels the action.
  requestAnimationFrame(() => {
    params.set('theme', html.dataset.theme);
    history.replaceState(history.state, '', '?' + params + location.hash);
    try { localStorage.setItem('ts-theme', html.dataset.theme); } catch {}
    navigation();
  });
});
