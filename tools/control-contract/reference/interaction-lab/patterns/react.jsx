import { useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { bindReview } from './review.mjs';

function ReviewBinding({ root }) {
  useLayoutEffect(() => bindReview(root, 'React'), [root]);
  return null;
}

export function mountReview(root) {
  const app = createRoot(document.getElementById('review-react'));
  app.render(<ReviewBinding root={root} />);
  return () => app.unmount();
}
