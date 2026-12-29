import '../theme.mjs';
import './lab.css';

const params = new URLSearchParams(location.search);
const adapter = params.get('adapter') === 'react' ? 'react' : 'native';
document.querySelector(`a[href="?adapter=${adapter}"]`).setAttribute('aria-current', 'page');
for (const link of document.querySelectorAll('nav a')) {
  const next = new URLSearchParams(params);
  next.set('adapter', new URL(link.href).searchParams.get('adapter'));
  link.href = `?${next}`;
}
for (const id of ['scroll-reference', 'panel-reference', 'context-reference', 'chart-reference']) document.getElementById(id).search = params;
document.getElementById('menu-slot').dataset.edge = params.get('edge') === 'end' ? 'end' : 'start';
const { mountLab } = adapter === 'react' ? await import('./react.jsx') : await import('./native.mjs');
mountLab(params.get('disabled') === '1');
