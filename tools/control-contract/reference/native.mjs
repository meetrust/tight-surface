import { actionDensity } from './theme.mjs';

const chevron = `<svg class="ref-glyph" width="16" height="16" aria-hidden="true"><use href="#i-chevron-down"/></svg>`;
const info = `<svg class="ref-glyph" data-control-icon="icon" width="16" height="16" aria-hidden="true"><use href="#i-info"/></svg>`;

// Static reference markup. The scripts below only implement the controls' actual behaviors.
document.getElementById('app').innerHTML = `
<main class="ref" aria-label="Run controls">
  <h1>Run controls</h1>
  <div class="ref-actions">
    <span data-control-shell="apply"><button id="apply" tabindex="0" type="button" class="ref-button" data-control="apply" data-density="${actionDensity}"><span data-control-content="apply">Apply filters</span></button></span>
    <button id="icon" type="button" class="ref-button ref-icon" data-control="icon" data-density="${actionDensity}" aria-label="Filter help" title="Filter help">${info}</button>
    <button id="locked" type="button" class="ref-button" data-control="locked" data-density="${actionDensity}" disabled>Archived</button>
    <output id="outcome" aria-live="polite"></output>
  </div>
  <div class="ref-grid">
    <div class="ref-stack" role="group" aria-label="Search controls">
      <label id="query-label" for="query">Run identifier</label>
      <input id="query" class="ref-field" type="search" data-control="query" value="run_2026_12_06_volcanic_crane" aria-describedby="query-description">
      <small id="query-description">Enter the stable run identifier.</small>
      <button id="clear" type="button" class="ref-button" data-control="clear">Clear search</button>
    </div>
    <div class="ref-stack">
      <label id="notes-label" for="notes">Notes</label><textarea id="notes" class="ref-field" rows="2" data-control="notes">Review later</textarea>
    </div>
    <div class="ref-stack">
      <label id="region-label" for="region">Deployment region</label>
      <span class="ref-select-shell" data-control-shell="region">
        <select id="region" class="ref-field" data-control="region"><option value="asia">亚洲 · 东京</option><option value="europe">Europe · 马德里</option></select>
        <span class="ref-select-arrow" data-control-arrow="region" aria-hidden="true">${chevron}</span>
      </span>
    </div>
    <div class="ref-stack">
      <span id="custom-select-label">Run category</span>
      <button id="custom-select" class="ref-button" type="button" role="combobox" aria-labelledby="custom-select-label" aria-controls="categories" aria-expanded="false" data-control="custom-select"><span data-control-content="custom-select">Audit</span>${chevron}</button>
      <div id="categories" class="ref-popup" role="listbox" aria-labelledby="custom-select-label" hidden>
        <div role="option" id="category-audit" aria-selected="true">Audit</div><div role="option" id="category-import" aria-selected="false">Import</div>
      </div>
    </div>
    <label class="ref-inline"><input id="include" type="checkbox" data-control="include" class="ref-scope-toggle" checked><span id="include-label">Include archived</span></label>
    <label class="ref-inline"><input id="switch" type="checkbox" role="switch" data-control="switch" class="ref-scope-toggle" checked><span id="switch-label">Live updates</span></label>
    <fieldset><legend>Run mode</legend>
      <label class="ref-inline"><input id="mode-a" type="radio" name="mode" data-control="mode-a" class="ref-scope-toggle" checked><span id="mode-a-label">Quick</span></label>
      <label class="ref-inline"><input type="radio" name="mode" class="ref-scope-toggle">Full</label>
    </fieldset>
    <div>
      <div id="sections" class="ref-actions" role="tablist" aria-label="Run sections">
        <button id="tab-runs" class="ref-button" type="button" role="tab" aria-selected="true" aria-controls="panel-runs" data-control="tab-runs"><span data-control-content="tab-runs">Runs</span></button>
        <button id="tab-jobs" class="ref-button" type="button" role="tab" aria-selected="false" aria-controls="panel-jobs" tabindex="-1">Jobs</button>
      </div>
      <div role="tabpanel" id="panel-runs" tabindex="0" aria-labelledby="tab-runs">Recent runs</div>
      <div role="tabpanel" id="panel-jobs" tabindex="0" aria-labelledby="tab-jobs" hidden>Recent jobs</div>
    </div>
    <div class="ref-stack"><label id="read-only-label" for="read-only">Run owner</label><input id="read-only" class="ref-field" data-control="read-only" value="Audit team" readonly></div>
  </div>
</main>`;

const byId = id => document.getElementById(id);
byId('apply').addEventListener('click', () => { byId('outcome').value = 'Filters applied'; });
byId('clear').addEventListener('click', () => { byId('query').value = ''; });
byId('icon').addEventListener('click', () => { byId('outcome').value = 'Use the stable run identifier to filter results.'; });

const combo = byId('custom-select');
const list = byId('categories');
const options = [...list.querySelectorAll('[role=option]')];
let index = 0;
const openCombo = open => {
  list.hidden = !open;
  combo.setAttribute('aria-expanded', String(open));
  if (open) combo.setAttribute('aria-activedescendant', options[index].id);
  else combo.removeAttribute('aria-activedescendant');
};
const choose = option => {
  for (const candidate of options) candidate.setAttribute('aria-selected', String(candidate === option));
  combo.querySelector('[data-control-content]').textContent = option.textContent;
  index = options.indexOf(option);
  openCombo(false);
};
combo.addEventListener('click', () => openCombo(list.hidden));
combo.addEventListener('keydown', event => {
  if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault();
    if (!list.hidden) index = (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
    openCombo(true);
  } else if (event.key === 'Escape' || event.key === 'Tab') openCombo(false);
  else if (!list.hidden && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    choose(options[index]);
  }
});
for (const option of options) option.addEventListener('click', () => { choose(option); combo.focus(); });

const tabs = [...byId('sections').querySelectorAll('[role=tab]')];
const selectTab = selected => {
  for (const tab of tabs) {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    byId(tab.getAttribute('aria-controls')).hidden = !active;
  }
  selected.focus();
};
for (const [position, tab] of tabs.entries()) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const destination = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(position + 1) % tabs.length];
    selectTab(destination);
  });
}

document.documentElement.dataset.fixtureReady = 'true';
