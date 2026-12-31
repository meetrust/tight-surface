const guide = '/examples/guide/';
const report = '/examples/async/';
const reading = '/examples/scroll.html';

// Keys follow the registered IR numbers. Names and families come from the same guide as the demos.
export const actions: Record<string, [string, string, string]> = {
  'IR-01': [guide, '悬停结果链接，移出后再用键盘打开。', '--lift'],
  'IR-02': [report, '按住生成按钮，拖出后松开，再点一次。', '--rule-2'],
  'IR-03': [reading, '用 Tab 穿过吸顶目录，反向检查焦点环。', '--amber'],
  'IR-04': ['/#IR-04', '从 Export 斜向移至子菜单末项，再按 Esc。', '--pop'],
  'IR-05': ['/#IR-05', '聚焦笔记行或轻点更多操作，固定后再解除。', '--h-filter'],
  'IR-06': [reading, '滚过 Overview，检查顶栏与标题之间的留白。', '--nav-h'],
  'IR-07': [reading, '跳到 Sources，途中用滚轮或触摸接管。', '--nav-h'],
  'IR-08': [reading, '前后跨过 Benchmarks，核对当前目录。', '--amber'],
  'IR-09': ['/foundations/#density', '向下滚过 900 px 后，用返回箭头回到标题。', '--h-totop'],
  'IR-10': ['/examples/reveal.html', '从页首打开，观察引导图一次入场。滚回时不补播。', '--enter-opacity'],
  'IR-11': [guide + '#IR-11', '打开两次“常见误用”，观察箭头指示的方向。', '--icon-md'],
  'IR-12': [guide, '开合分类目录，观察菜单图标转为关闭图标。', '--dur'],
  'IR-13': ['/start/#discover', '复制仓内命令，检查文字和图标是否反映结果。', '--good'],
  'IR-14': [report, '选择一种图形并生成，观察未知与已知进度。', '--dur-loop'],
  'IR-15': [guide, '按分类筛选后清除，观察保留行如何换位。', '--stagger'],
  'IR-16': [guide + '#IR-16', '切换“用法”和“验收”，观察同一选中块。', '--ease'],
  'IR-17': ['/examples/panel.html', '打开 Notes，输入笔记后关闭，再次打开。', '--dur-drawer'],
  'IR-18': [guide + '#IR-18', '用空格开合“常见误用”，收起后按 Tab。', '--dur'],
  'IR-19': [guide, '从结果进入条目，再用浏览器后退返回筛选。', '--enter-shift'],
  'IR-20': [report, '生成、取消、重试，查看操作与尝试的归属。', '--bad'],
  'IR-21': [report, '生成期间切换图形并暂停，核对终态停转。', '--dur-loop'],
  'IR-22': [report, '清空一组输入并生成，按错误提示修正后重试。', '--good'],
  'IR-23': [guide, '依次搜索 IR-1、IR-15，观察 25、10、1 的变化。', '--font-mono'],
  'IR-24': ['/examples/context.html', '固定 Request review，再解除，最后打开 Review。', '--chart-label-bg'],
  'IR-25': ['/examples/chart.html', '切换 Local 系列并选一根条，对照表格区分零和缺失。', '--l1'],
};
