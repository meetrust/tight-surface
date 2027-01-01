import { useState } from 'react';
import { Button as KumoButton } from '@cloudflare/kumo/components/button';
import { Checkbox } from '@cloudflare/kumo/components/checkbox';
import { Input as KumoInput, Textarea } from '@cloudflare/kumo/components/input';
import { Radio as KumoRadio } from '@cloudflare/kumo/components/radio';
import { Select as KumoSelect } from '@cloudflare/kumo/components/select';
import { Switch } from '@cloudflare/kumo/components/switch';
import { Tabs as KumoTabs } from '@cloudflare/kumo/components/tabs';
import './kumo.css';
import { categories, controlProps, mount } from './react-reference.jsx';

const sizeFor = props => props['data-density'] === 'compact' ? 'sm' : 'base';
const Button = props => <KumoButton variant="secondary" size={sizeFor(props)} {...props} />;
const IconButton = ({ decoration, ...props }) => <Button shape="square" icon={decoration} {...props} />;
const Input = ({ name, label, ...props }) => <KumoInput {...controlProps(name)} label={<span id={`${name}-label`}>{label}</span>} size="base" {...props} />;
const Notes = () => <Textarea {...controlProps('notes')} label={<span id="notes-label">Notes</span>} rows={2} defaultValue="Review later" />;

function Toggle({ name, label, kind }) {
  const [checked, setChecked] = useState(true);
  const text = <span id={`${name}-label`}>{label}</span>;
  if (kind === 'switch') {
    return <Switch {...controlProps(name)} label={text} checked={checked} onCheckedChange={setChecked} />;
  }
  return <Checkbox data-control={name} render={<span id={name} />} label={text} checked={checked} onCheckedChange={setChecked} />;
}

function Radio() {
  return <KumoRadio.Group legend="Run mode" defaultValue="quick">
    <KumoRadio.Item ref={element => {
      if (element) {
        element.id = 'mode-a';
        element.dataset.control = 'mode-a';
      }
    }} label={<span id="mode-a-label">Quick</span>} value="quick" />
    <KumoRadio.Item label="Full" value="full" />
  </KumoRadio.Group>;
}

function Tabs() {
  const [value, setValue] = useState('runs');
  return <div className="ref-stack">
    <KumoTabs variant="segmented" value={value} onValueChange={setValue}
      labels={{ scrollStart: 'Scroll tabs left', scrollEnd: 'Scroll tabs right' }}
      tabs={[
        { value: 'runs', label: <span data-control-content="tab-runs">Runs</span>,
          render: <button {...controlProps('tab-runs')} aria-controls="panel-runs"
            ref={node => node?.closest('[role=tablist]')?.setAttribute('aria-label', 'Run sections')} /> },
        { value: 'jobs', label: 'Jobs', render: <button id="tab-jobs" aria-controls="panel-jobs" /> },
      ]} />
    <div role="tabpanel" id="panel-runs" aria-labelledby="tab-runs" hidden={value !== 'runs'} tabIndex={0}>Recent runs</div>
    <div role="tabpanel" id="panel-jobs" aria-labelledby="tab-jobs" hidden={value !== 'jobs'} tabIndex={0}>Recent jobs</div>
  </div>;
}

function Select() {
  return <KumoSelect id="custom-select" label="Run category"
    render={<button data-control="custom-select" />} items={categories} defaultValue="audit"
    renderValue={value => <span data-control-content="custom-select">{categories[value]}</span>} />;
}

mount({ Button, IconButton, Input, Notes, Toggle, Radio, Tabs, Select });
