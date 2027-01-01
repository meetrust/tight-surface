import '../theme.mjs';
import { bindChart } from './chart.mjs';

const params = new URLSearchParams(location.search);
const figure = document.querySelector('.request-figure');
document.getElementById('lab-home').search = params;
if (params.get('adapter') === 'react') {
  const [{ createElement, useLayoutEffect }, { createRoot }] = await Promise.all([import('react'), import('react-dom/client')]);
  function ChartBinding() {
    useLayoutEffect(() => bindChart(figure), []);
    return null;
  }
  createRoot(document.getElementById('chart-react')).render(createElement(ChartBinding));
} else {
  bindChart(figure);
}
