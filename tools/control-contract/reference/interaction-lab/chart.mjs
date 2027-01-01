export function bindChart(figure) {
  const table = document.getElementById('request-data');
  const controls = figure.querySelector('#chart-controls');
  const key = controls.querySelector('#chart-key');
  const list = controls.querySelector('#chart-bars');
  const status = controls.querySelector('#chart-status');
  const seriesTemplate = document.getElementById('series-control');
  const barTemplate = document.getElementById('bar-control');
  const series = [...table.tHead.rows[0].cells].slice(1).map((header, index) => ({
    id: header.id, name: header.textContent, color: `var(--l${index})`,
  }));
  const items = [...table.tBodies[0].rows].flatMap(run => series.map((group, index) => {
    const count = run.cells[index + 1].textContent;
    return {
      id: `${run.id}-${group.id}`, name: `${run.cells[0].textContent} · ${group.name}`,
      group, count: count === 'Missing' ? null : Number(count),
    };
  })).sort((a, b) => (b.count ?? -1) - (a.count ?? -1));
  const requests = count => `${count} ${count === 1 ? 'request' : 'requests'}`;
  const total = rows => rows.reduce((sum, item) => sum + (item.count ?? 0), 0);
  const maximum = Math.max(1, ...items.map(item => item.count ?? 0));
  const enabled = new Set(series);
  const listeners = new AbortController();
  const onClick = { signal: listeners.signal };
  let selected = null;
  let filterPress = null;

  // WebKit can blur the focused row before dispatching the filter's tap click.
  document.addEventListener('pointerdown', event => {
    const button = event.target.closest?.('button');
    filterPress = button && key.contains(button) && event.isTrusted && event.isPrimary && event.button === 0
      ? { button, focus: document.activeElement } : null;
  }, { ...onClick, capture: true });
  document.addEventListener('pointercancel', () => { filterPress = null; }, onClick);

  function update() {
    const visible = items.filter(item => enabled.has(item.group));
    for (const item of items) {
      item.element.hidden = !enabled.has(item.group);
      item.button.setAttribute('aria-pressed', String(selected === item));
    }
    for (const group of series) {
      const shown = enabled.has(group);
      group.button.setAttribute('aria-pressed', String(shown));
      group.button.querySelector('.chart-filter-state').textContent =
        shown ? selected?.group === group ? 'Selected' : 'Shown' : 'Hidden';
    }
    const detail = selected ? `Selected: ${selected.name} · ${selected.value}.` : 'No run selected.';
    status.textContent = visible.length ? `Shown total: ${requests(total(visible))}. ${detail}` : 'No series shown. No run selected.';
    controls.querySelector('#chart-axis').hidden = !visible.length;
    list.hidden = !visible.length;
  }

  for (const group of series) {
    const button = seriesTemplate.content.firstElementChild.cloneNode(true);
    group.button = button;
    button.id = `filter-${group.id}`;
    button.style.setProperty('--series', group.color);
    button.querySelector('.chart-label').textContent =
      `${group.name} · ${requests(total(items.filter(item => item.group === group)))}`;
    button.addEventListener('click', event => {
      const press = filterPress;
      filterPress = null;
      if (enabled.delete(group)) {
        const active = document.activeElement;
        const focus = active === document.body && event.isTrusted && event.detail > 0 && press?.button === button
          ? press.focus : active;
        if (items.some(item => item.group === group && item.button === focus)) button.focus({ preventScroll: true });
        if (selected?.group === group) selected = null;
      } else {
        enabled.add(group);
      }
      update();
    }, onClick);
    key.append(button);
  }

  for (const item of items) {
    item.element = barTemplate.content.firstElementChild.cloneNode(true);
    const button = item.element.firstElementChild;
    item.button = button;
    item.value = item.count === null ? 'Missing' : requests(item.count);
    button.id = item.id;
    button.style.setProperty('--series', item.group.color);
    button.querySelector('.chart-label').textContent = item.name;
    button.querySelector('.chart-value').textContent = item.value;
    const track = button.querySelector('.chart-track');
    if (item.count === null) {
      track.classList.add('chart-missing');
    } else {
      const fill = document.createElement('span');
      fill.className = 'chart-fill';
      fill.style.inlineSize = `${item.count / maximum * 100}%`;
      track.append(fill);
    }
    button.addEventListener('click', () => {
      selected = selected === item ? null : item;
      update();
    }, onClick);
    list.append(item.element);
  }

  const axis = controls.querySelector('#chart-axis');
  axis.append(Object.assign(document.createElement('span'), { textContent: '0' }),
    Object.assign(document.createElement('span'), { textContent: requests(maximum) }));
  update();
  controls.hidden = false;
  return () => {
    listeners.abort();
    controls.hidden = true;
    key.replaceChildren();
    list.replaceChildren();
    axis.replaceChildren();
  };
}
