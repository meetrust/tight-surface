import { bindPress } from '../async/press.mjs';
import { guideMotion } from './motion.mjs';

function buildIndex(root) {
  const list = root.querySelector('#rows ul');
  const pages = new Map();
  for (const article of root.querySelectorAll('article')) {
    const title = article.querySelector('h2');
    const family = article.querySelector('.family').textContent;
    const link = document.createElement('a');
    link.className = 'entry';
    link.href = '#' + title.id;
    const text = document.createElement('span');
    text.append(...title.cloneNode(true).childNodes);
    const group = document.createElement('span');
    group.lang = 'en';
    group.textContent = family;
    text.append(' ', group);
    link.append(text);
    const row = document.createElement('li');
    row.append(link);
    const names = [...title.children].map(node => node.textContent.toLowerCase());
    pages.set(title.id, { article, title, family, names, link, row });
  }
  list.replaceChildren(...Array.from(pages.values(), page => page.row));
  root.querySelector('#size').textContent = pages.size;
  return pages;
}

export function bindGuide(root) {
  if (!window.ResizeObserver) return;
  const controller = new AbortController();
  const { signal } = controller;
  const opts = { signal };
  const motion = guideMotion(root, signal);
  const find = selector => root.querySelector(selector);
  const pages = buildIndex(root);
  const entries = [...pages.values()];
  const query = find('#query');
  const directory = find('#directory');
  const families = find('#families');
  const empty = find('#empty');
  const rows = [...entries.map(page => page.row), empty];
  const catalog = find('#catalog');
  const reading = find('#reading');
  const day = find('#day');
  const html = document.documentElement;
  const seg = find('.seg');
  const thumb = find('.seg-thumb');
  const tabs = [...seg.querySelectorAll('[role=tab]')];
  let current;
  let source = location.hash.slice(1);

  if (!families.querySelector('input')) {
    for (const name of new Set(['', ...entries.map(page => page.family)])) {
      const label = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'family';
      radio.value = name;
      radio.checked = !name;
      const text = document.createElement('span');
      text.textContent = name || '全部';
      label.append(radio, text);
      families.append(label);
    }
  }

  function expand(open) {
    directory.setAttribute('aria-expanded', String(open));
    families.hidden = !open;
  }

  function filter(origin) {
    const term = query.value.toLowerCase();
    const family = families.querySelector(':checked').value;
    const matches = entries.filter(page => (!family || page.family === family) &&
      page.names.some(name => name.includes(term)));
    const keep = new Set(matches.map(page => page.row));
    if (!matches.length) keep.add(empty);
    const focused = document.activeElement.closest('li');
    if (focused && rows.includes(focused) && !keep.has(focused)) query.focus();
    find('#current').textContent = family || '全部体系';
    motion.count(matches.length, pages.size, !!origin);
    if (rows.some(item => item.hidden === keep.has(item))) motion.reflow(rows, keep, origin);
  }

  function place(animate) {
    const selected = seg.querySelector('[aria-selected=true]');
    if (!animate) seg.removeAttribute('data-ready');
    thumb.style.width = selected.offsetWidth + 'px';
    thumb.style.height = selected.offsetHeight + 'px';
    thumb.style.transform = `translate(${selected.offsetLeft}px, ${selected.offsetTop}px)`;
    if (!animate) {
      void thumb.offsetWidth;
      seg.setAttribute('data-ready', '');
    }
  }

  function select(tab, focus) {
    for (const button of tabs) {
      const chosen = button === tab;
      button.tabIndex = chosen ? 0 : -1;
      button.setAttribute('aria-selected', String(chosen));
      const panel = current.article.querySelector('.' + button.id);
      panel.hidden = !chosen;
    }
    place(focus);
    if (focus) tab.focus();
  }

  function showView(initial = false) {
    current = pages.get(location.hash.slice(1));
    motion.stop();
    catalog.hidden = !!current;
    reading.hidden = !current;
    for (const page of entries) page.article.hidden = page !== current;
    if (current) {
      const { article, title } = current;
      article.querySelector('.usage').before(seg);
      for (const button of tabs) {
        const panel = article.querySelector('.' + button.id);
        panel.id = title.id + '-' + button.id;
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', button.id);
        panel.tabIndex = 0;
        button.setAttribute('aria-controls', panel.id);
      }
      select(tabs[0], false);
      title.focus({ preventScroll: true });
      root.scrollIntoView();
      if (!initial) motion.enter(article, 1);
    } else {
      const saved = history.state?.guide;
      if (!initial && saved) {
        query.value = saved.term;
        for (const radio of families.querySelectorAll('input')) radio.checked = radio.value === saved.family;
        expand(saved.open);
      }
      filter();
      if (!initial) {
        const origin = pages.get(saved?.id ?? source);
        (origin && !origin.row.hidden ? origin.link : query).focus();
        motion.enter(find('#results'), -1);
      }
    }
  }

  // Reveal entering links before the browser computes its next Tab stop.
  catalog.addEventListener('keydown', event => {
    if (event.key === 'Tab') motion.stop();
  }, opts);
  query.addEventListener('input', () => filter(query), opts);
  families.addEventListener('change', event => filter(event.target), opts);
  bindPress(root, signal, button => {
    if (button === directory) expand(families.hidden);
    if (button === find('#clear')) {
      query.value = '';
      families.querySelector('input').checked = true;
      filter(button);
      query.focus();
    }
    if (button === day) {
      const light = html.dataset.theme !== 'day';
      html.dataset.theme = light ? 'day' : 'night';
      html.dataset.mode = light ? 'light' : 'dark';
      day.setAttribute('aria-pressed', String(light));
    }
    if (tabs.includes(button)) select(button, true);
  });
  seg.addEventListener('keydown', event => {
    const index = tabs.indexOf(event.target);
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(tabs[(next + tabs.length) % tabs.length], true);
  }, opts);
  const resize = new ResizeObserver(() => place(false));
  resize.observe(seg);
  for (const tab of tabs) resize.observe(tab);

  function pointer(event) {
    root.toggleAttribute('data-mouse', event.pointerType === 'mouse');
  }
  root.addEventListener('pointermove', pointer, opts);
  root.addEventListener('pointerdown', pointer, opts);
  // Let the browser follow real links, including modified clicks and new tabs.
  catalog.addEventListener('click', event => {
    const link = event.target.closest('.entry');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    source = link.hash.slice(1);
    const guide = { id: source, term: query.value, family: families.querySelector(':checked').value, open: !families.hidden };
    history.replaceState({ ...history.state, guide }, '');
  }, opts);
  window.addEventListener('hashchange', () => showView(), opts);
  reading.addEventListener('click', event => {
    const summary = event.target.closest('summary');
    if (summary && summary.parentElement.open && summary.nextElementSibling.contains(document.activeElement)) {
      summary.focus();
    }
  }, opts);

  day.setAttribute('aria-pressed', String(html.dataset.theme === 'day'));
  day.hidden = find('#filters').hidden = find('#results').hidden = seg.hidden = false;
  find('#chapters').hidden = true;
  root.setAttribute('data-guide', '');
  showView(true);
  return () => {
    controller.abort();
    resize.disconnect();
    root.removeAttribute('data-guide');
    root.removeAttribute('data-mouse');
    day.hidden = find('#filters').hidden = find('#results').hidden = seg.hidden = true;
    find('#chapters').hidden = catalog.hidden = reading.hidden = false;
    for (const { article } of entries) article.hidden = false;
    for (const panel of root.querySelectorAll('[role=tabpanel]')) {
      panel.hidden = false;
      panel.removeAttribute('role');
      panel.removeAttribute('aria-labelledby');
      panel.removeAttribute('tabindex');
    }
  };
}
