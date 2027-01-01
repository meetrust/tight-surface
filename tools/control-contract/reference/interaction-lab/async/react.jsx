import { useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { bindReport } from './view.mjs';

function ReportBinding({ root, action }) {
  useLayoutEffect(() => bindReport(root, action), [root, action]);
  return null;
}

export function mountReport(root, action) {
  const app = createRoot(document.getElementById('report-react'));
  // Restore the binding during pageshow, before a cached page accepts input.
  flushSync(() => app.render(<ReportBinding root={root} action={action} />));
  return () => app.unmount();
}
