export const base = '/tight-surface';
export const source = 'https://github.com/meetrust/tight-surface';
export const pages = [
  ['/', '概览', 'Overview'],
  ['/start/', '快速上手', 'Get started'],
  ['/foundations/', '设计基础', 'Foundations'],
  ['/components/', '组件', 'Components'],
  ['/interaction/', '交互与动效', 'Interaction & Motion'],
  ['/patterns/', 'Agent 界面模式', 'Agent UI Patterns'],
  ['/contracts/', '契约与质量', 'Contracts & Quality'],
  ['/adoption/', '采用与发布', 'Adoption & Release'],
].map(([path, ...labels]) => [base + path, ...labels]);
