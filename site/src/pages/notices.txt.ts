import mit from '../../../LICENSE?raw';
import docs from '../../../LICENSE-DOCS.md?raw';
import icons from '../../../design-system/icons/LICENSE-lucide.txt?raw';
import astro from '../../node_modules/astro/LICENSE?raw';
import integration from '../../node_modules/@astrojs/react/LICENSE?raw';
import renderer from '../../node_modules/@astrojs/react-renderer/LICENSE?raw';
import react from '../../node_modules/react/LICENSE?raw';
import reactDOM from '../../node_modules/react-dom/LICENSE?raw';
import scheduler from '../../node_modules/scheduler/LICENSE?raw';
import floatingCore from '../../../tools/control-contract/reference/node_modules/@floating-ui/core/LICENSE?raw';
import floatingDOM from '../../../tools/control-contract/reference/node_modules/@floating-ui/dom/LICENSE?raw';
import floatingUtils from '../../../tools/control-contract/reference/node_modules/@floating-ui/utils/LICENSE?raw';

export function GET() {
  const notices = [
    mit, docs, icons,
    'Tight Surface 官网美术 · 日隙标志、山海昼夜插画和四幅图册版画。本站采用 SVG 母版和原画的裁切压缩版。这些图形与 Lucide 通用图标分别列示。',
    'astro\n' + astro,
    '@astrojs/react\n' + integration,
    '@astrojs/react-renderer\n' + renderer,
    'react\n' + react,
    'react-dom\n' + reactDOM,
    'scheduler\n' + scheduler,
    '@floating-ui/core\n' + floatingCore,
    '@floating-ui/dom\n' + floatingDOM,
    '@floating-ui/utils\n' + floatingUtils,
  ];
  return new Response(notices.join('\n\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
