import '../../theme.mjs';
import { createAction } from './action.mjs';
import { runReport } from './source.mjs';
import { bindReport } from './view.mjs';

const params = new URLSearchParams(location.search);
if (!params.has('theme') && matchMedia('(prefers-color-scheme: light)').matches) {
  document.documentElement.dataset.theme = 'day';
  document.documentElement.dataset.mode = 'light';
}

const action = createAction(runReport);
const root = document.querySelector('main');
const mount = params.get('adapter') === 'react'
  ? (await import('./react.jsx')).mountReport
  : bindReport;
let release = mount(root, action);
window.addEventListener('pagehide', () => {
  release?.();
  release = undefined;
});
window.addEventListener('pageshow', () => { release ??= mount(root, action); });
