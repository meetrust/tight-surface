import '../theme.mjs';
import { bindContext } from './context.mjs';

const params = new URLSearchParams(location.search);
const graph = document.querySelector('.context-graph');
document.getElementById('lab-home').search = params;
if (params.get('adapter') === 'react') {
  const [{ createElement, useLayoutEffect }, { createRoot }] = await Promise.all([import('react'), import('react-dom/client')]);
  function ContextBinding() {
    useLayoutEffect(() => bindContext(graph), []);
    return null;
  }
  createRoot(document.getElementById('context-react')).render(createElement(ContextBinding));
} else {
  bindContext(graph);
}
