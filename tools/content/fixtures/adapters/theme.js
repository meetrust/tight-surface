import './adapter.css';

const params = new URLSearchParams(location.search);
const theme = params.get('theme') === 'day' ? 'day' : 'night';
document.documentElement.dataset.theme = theme;
document.documentElement.dataset.mode = theme === 'day' ? 'light' : 'dark';
if (params.get('remediation') === '1') document.documentElement.dataset.remediation = '1';
