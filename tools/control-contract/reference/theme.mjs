import './reference.css';

const params = new URLSearchParams(location.search);
export const actionDensity = params.get('density') === 'compact' ? 'compact' : 'regular';
const day = params.get('theme') === 'day';
document.documentElement.dataset.theme = day ? 'day' : 'night';
document.documentElement.dataset.mode = day ? 'light' : 'dark';
if (params.get('layout') === 'separated') document.documentElement.dataset.layout = 'separated';
