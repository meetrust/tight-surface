import { Field } from '@base-ui/react/field';
import { mount } from './reference.jsx';

function RunInput({ label, hiddenLabel, ...props }) {
  return (
    <Field.Root>
      <Field.Label className={hiddenLabel ? 'sr-only' : undefined}>{label}</Field.Label>
      <Field.Control {...props} />
    </Field.Root>
  );
}

mount({
  Input: RunInput,
  Table: { Root: 'table', Header: 'thead', Row: 'tr', Head: 'th', Body: 'tbody', Cell: 'td' },
});
