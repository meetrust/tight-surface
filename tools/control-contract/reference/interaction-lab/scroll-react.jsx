import { useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';

function Reading({ embedded, bind }) {
  useLayoutEffect(() => bind(embedded), [embedded, bind]);
  return null;
}

export function mountReading(embedded, bind) {
  createRoot(document.getElementById('reading-react')).render(<Reading embedded={embedded} bind={bind} />);
}
