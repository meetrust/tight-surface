import { Input } from '@cloudflare/kumo/components/input';
import { LinkButton } from '@cloudflare/kumo/components/button';
import { Table } from '@cloudflare/kumo/components/table';
import './kumo.css';
import { mount } from './reference.jsx';

function RunInput({ label, hiddenLabel, ...props }) {
  return <Input {...props} label={hiddenLabel ? <span className="sr-only">{label}</span> : label} />;
}

mount({
  Input: RunInput,
  Link: LinkButton,
  Table: { Root: Table, Header: Table.Header, Row: Table.Row, Head: Table.Head, Body: Table.Body, Cell: Table.Cell },
});
