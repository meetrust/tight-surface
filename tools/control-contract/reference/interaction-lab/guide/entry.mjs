import '../../theme.mjs';
import { bindGuide } from './guide.mjs';

const params = new URLSearchParams(location.search);
if (!params.has('theme') && matchMedia('(prefers-color-scheme: light)').matches) {
  document.documentElement.dataset.theme = 'day';
  document.documentElement.dataset.mode = 'light';
}

const mount = params.get('adapter') === 'react'
  ? (await import('./react.jsx')).mountGuide
  : bindGuide;
const root = document.querySelector('main');
// The module can run before the stylesheet that supplies motion tokens.
let release = document.readyState === 'complete' ? mount(root) : undefined;
window.addEventListener('pagehide', () => {
  release?.();
  release = undefined;
});
window.addEventListener('pageshow', () => { release ??= mount(root); });
