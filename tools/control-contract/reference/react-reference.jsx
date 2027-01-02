import { useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChevronDown, Info } from 'lucide-react';
import { actionDensity } from './theme.mjs';

export const controlProps = id => ({ id, 'data-control': id });
export const categories = { audit: 'Audit', import: 'Import' };
export const Chevron = () => <ChevronDown size={16} aria-hidden="true" />;

function NativeSelect() {
  return <div className="ref-stack">
    <label id="region-label" htmlFor="region">Deployment region</label>
    <span className="ref-select-shell" data-control-shell="region">
      <select {...controlProps('region')} className="ref-field"><option value="asia">亚洲 · 东京</option><option value="europe">Europe · 马德里</option></select>
      <span className="ref-select-arrow" data-control-arrow="region" aria-hidden="true"><Chevron /></span>
    </span>
  </div>;
}

export function mount({ Button, IconButton, Input, Notes, Toggle, Radio, Tabs, Select }) {
  function Reference() {
    const [query, setQuery] = useState('run_2026_12_06_volcanic_crane');
    const [outcome, setOutcome] = useState('');
    useLayoutEffect(() => { document.documentElement.dataset.fixtureReady = 'true'; }, []);
    return <main className="ref" aria-label="Run controls">
      <h1>Run controls</h1>
      <div className="ref-actions">
        <span data-control-shell="apply"><Button {...controlProps('apply')} tabIndex={0} data-density={actionDensity} onClick={() => setOutcome('Filters applied')}><span data-control-content="apply">Apply filters</span></Button></span>
        <IconButton {...controlProps('icon')} data-density={actionDensity} decoration={<Info size={16} data-control-icon="icon" aria-hidden="true" />} aria-label="Filter help" title="Filter help" onClick={() => setOutcome('Use the stable run identifier to filter results.')} />
        <Button {...controlProps('locked')} data-density={actionDensity} disabled>Archived</Button>
        <output id="outcome" aria-live="polite">{outcome}</output>
      </div>
      <div className="ref-grid">
        <div className="ref-stack" role="group" aria-label="Search controls">
          <Input name="query" label="Run identifier" type="search" value={query} onChange={event => setQuery(event.target.value)} aria-describedby="query-description" />
          <small id="query-description">Enter the stable run identifier.</small>
          <Button {...controlProps('clear')} onClick={() => setQuery('')}>Clear search</Button>
        </div>
        <Notes />
        <NativeSelect />
        <Select />
        <Toggle name="include" label="Include archived" />
        <Toggle name="switch" label="Live updates" kind="switch" />
        <Radio />
        <Tabs />
        <Input name="read-only" label="Run owner" defaultValue="Audit team" readOnly />
      </div>
    </main>;
  }
  createRoot(document.getElementById('app')).render(<Reference />);
}
