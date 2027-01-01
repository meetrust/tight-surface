import { Button as BaseButton } from '@base-ui/react/button';
import { Checkbox } from '@base-ui/react/checkbox';
import { Field } from '@base-ui/react/field';
import { Radio as BaseRadio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { Select as BaseSelect } from '@base-ui/react/select';
import { Switch } from '@base-ui/react/switch';
import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import { categories, Chevron, controlProps, mount } from './react-reference.jsx';

const Button = props => <BaseButton className="ref-button" {...props} />;
const IconButton = ({ decoration, ...props }) => <BaseButton className="ref-button ref-icon" {...props}>{decoration}</BaseButton>;

function Input({ name, label, ...props }) {
  return <Field.Root className="ref-stack">
    <Field.Label id={`${name}-label`}>{label}</Field.Label>
    <Field.Control className="ref-field" {...controlProps(name)} {...props} />
  </Field.Root>;
}

function Notes() {
  return <div className="ref-stack">
    <label id="notes-label" htmlFor="notes">Notes</label><textarea {...controlProps('notes')} className="ref-field" rows="2" defaultValue="Review later" />
  </div>;
}

function Toggle({ name, label, kind }) {
  const Control = kind === 'switch' ? Switch.Root : Checkbox.Root;
  return <div className="ref-inline">
    <Control data-control={name} render={<span id={name} />} aria-labelledby={`${name}-label`} className="ref-button ref-scope-toggle" defaultChecked />
    <span id={`${name}-label`}>{label}</span>
  </div>;
}

function Radio() {
  return <RadioGroup aria-label="Run mode" defaultValue="quick">
    <div className="ref-inline"><BaseRadio.Root data-control="mode-a" render={<span id="mode-a" />} className="ref-button ref-scope-toggle" aria-labelledby="mode-a-label" value="quick" /><span id="mode-a-label">Quick</span></div>
    <div className="ref-inline"><BaseRadio.Root className="ref-button ref-scope-toggle" aria-labelledby="mode-b-label" value="full" /><span id="mode-b-label">Full</span></div>
  </RadioGroup>;
}

function Tabs() {
  return <BaseTabs.Root defaultValue="runs">
    <BaseTabs.List className="ref-actions" aria-label="Run sections">
      <BaseTabs.Tab {...controlProps('tab-runs')} className="ref-button" value="runs"><span data-control-content="tab-runs">Runs</span></BaseTabs.Tab>
      <BaseTabs.Tab className="ref-button" value="jobs">Jobs</BaseTabs.Tab>
    </BaseTabs.List>
    <BaseTabs.Panel value="runs">Recent runs</BaseTabs.Panel>
    <BaseTabs.Panel value="jobs">Recent jobs</BaseTabs.Panel>
  </BaseTabs.Root>;
}

function Select() {
  return <div className="ref-stack">
    <span id="custom-select-label">Run category</span>
    <BaseSelect.Root items={categories} defaultValue="audit">
      <BaseSelect.Trigger {...controlProps('custom-select')} className="ref-button" aria-labelledby="custom-select-label">
        <BaseSelect.Value data-control-content="custom-select" /><BaseSelect.Icon><Chevron /></BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal><BaseSelect.Positioner><BaseSelect.Popup className="ref-popup">
        <BaseSelect.List>{Object.entries(categories).map(([value, name]) =>
          <BaseSelect.Item key={value} value={value}><BaseSelect.ItemText>{name}</BaseSelect.ItemText></BaseSelect.Item>)}</BaseSelect.List>
      </BaseSelect.Popup></BaseSelect.Positioner></BaseSelect.Portal>
    </BaseSelect.Root>
  </div>;
}

mount({ Button, IconButton, Input, Notes, Toggle, Radio, Tabs, Select });
