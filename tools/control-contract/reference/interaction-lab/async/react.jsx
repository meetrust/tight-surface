import { useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { bindReport } from './view.mjs';

function ReportBinding({ root, action }) {
  useLayoutEffect(() => bindReport(root, action), [root, action]);
  return null;
}

export function mountReport(root, action) {
  const app = createRoot(document.getElementById('report-react'));
  app.render(<ReportBinding root={root} action={action} />);
  return () => app.unmount();
}
