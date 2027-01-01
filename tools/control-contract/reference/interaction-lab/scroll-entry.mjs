import '../theme.mjs';
import './scroll.css';
import { bindReading } from './scroll.mjs';

const params = new URLSearchParams(location.search);
const embedded = params.get('scope') === 'container';
const homeParams = new URLSearchParams(params);
homeParams.delete('scope');
document.getElementById('lab-home').search = homeParams;

const panel = document.getElementById('reader-panel');
const bind = panel ? (await import('./panel.mjs')).bindPanel : bindReading;
if (params.get('adapter') === 'react') {
  const { mountReading } = await import('./scroll-react.jsx');
  mountReading(embedded, bind);
} else {
  bind(embedded);
}
