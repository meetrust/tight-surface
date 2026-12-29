import '../../theme.mjs';
import { bindReview } from './review.mjs';

const react = new URLSearchParams(location.search).get('adapter') === 'react';
const mount = react ? (await import('./react.jsx')).mountReview : bindReview;
const root = document.querySelector('main');
let release = mount(root);
window.addEventListener('pagehide', () => {
  release();
  release = undefined;
});
window.addEventListener('pageshow', () => { release ??= mount(root); });
