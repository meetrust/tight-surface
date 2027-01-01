import { resolve } from 'node:path';
import guide from '../tools/control-contract/reference/interaction-lab/guide/vite.config.mjs';
import { base } from './src/nav.ts';
import { actions } from './src/ir.ts';

const root = resolve(guide.root, '..');
const pages = ['guide/index', 'async/index', 'patterns/index', 'scroll', 'reveal', 'panel', 'context', 'chart'];

// Build only the examples linked by the manual, using their pinned adapters and worker.
export default {
  ...guide,
  root,
  plugins: [...guide.plugins, {
    name: 'site-navigation',
    transformIndexHtml(html, { path }) {
      const chapter = {
        '/scroll.html': 'IR-06', '/reveal.html': 'IR-10', '/panel.html': 'IR-17',
        '/chart.html': 'IR-25', '/context.html': 'IR-24', '/guide/index.html': 'Pointer',
        '/async/index.html': 'loaders',
      }[path];
      const parent = chapter ? '/interaction/#' + chapter : '/patterns/#task';
      const link = '<a lang="zh-CN" id="lab-home" href="' + base + parent + '">';
      html = html.replace('</head>',`<link rel="icon" href="${base}/favicon.svg" type="image/svg+xml"><link rel="license" href="${base}/notices.txt">
        <link rel="stylesheet" href="${base}/example.css"><script type="module" src="${base}/example.js"></script></head>`)
        .replace('<a id="lab-home" href="./index.html">Interaction Lab</a>', link + '返回文档</a>')
        .replace(/<div class="(eyebrow|t-eyebrow)"[^>]*>[^<]+<\/div>/,
          link + (chapter ? '返回交互文档' : '返回界面模式') + '</a>');
      if (path.includes('guide/')) {
        html = html.replace(/(<h2 id="(IR-\d+)"[\s\S]*?<\/details>)/g, (article, block, id) => {
          const [url, hint] = actions[id];
          const target = url === '/examples/guide/#' + id
            ? '在本页操作'
            : url === '/examples/guide/' ? '<a href="#results">回到筛选结果</a>'
            : '<a href="' + base + url + '">操作示例</a>';
          return block + '<p class="try">' + target + ' · ' + hint + '</p>';
        });
      }
      return html;
    },
  }],
  build: {
    ...guide.build,
    outDir: resolve('dist/examples'),
    rolldownOptions: {
      ...guide.build.rolldownOptions,
      input: pages.map(name => resolve(root, name + '.html')),
    },
  },
};
