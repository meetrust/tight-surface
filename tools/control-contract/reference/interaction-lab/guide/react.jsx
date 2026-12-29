import { useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { bindGuide } from './guide.mjs';

function GuideBinding({ root }) {
  useLayoutEffect(() => bindGuide(root), [root]);
  return null;
}

export function mountGuide(root) {
  const app = createRoot(document.getElementById('guide-react'));
  app.render(<GuideBinding root={root} />);
  return () => app.unmount();
}
