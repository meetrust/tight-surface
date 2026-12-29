import { useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { mountMenu } from './native.mjs';
import { bindDisclosure } from './disclosure.mjs';

function ActionsMenu({ edge }) {
  const host = useRef(null);
  useLayoutEffect(() => mountMenu(host.current, edge), [edge]);
  return <div ref={host} />;
}

function Notes({ disabled }) {
  const row = useRef(null);
  useLayoutEffect(() => bindDisclosure(row.current), []);
  return (
    <div className="notes-row" id="notes" ref={row}>
      <button type="button" className="ref-button" data-notes-open aria-expanded="false" aria-controls="notes-preview">Open notes</button>
      <button type="button" className="ref-button" aria-expanded="false" aria-controls="notes-secondary">Toggle pin button</button>
      <div className="notes-secondary" id="notes-secondary" inert>
        <button type="button" className="ref-button" aria-pressed="false" disabled={disabled}>Pin notes</button>
      </div>
    </div>
  );
}

export function mountLab(disabled) {
  const menuSlot = document.getElementById('menu-slot');
  createRoot(menuSlot).render(<ActionsMenu edge={menuSlot.dataset.edge} />);
  createRoot(document.getElementById('disclosure-slot')).render(<Notes disabled={disabled} />);
}
