const sum = values => values.reduce((x, y) => x + y, 0);

function samples(text, name) {
  const values = text.trim().split(/\s+/);
  if (values.length < 2 || values.length > 16 ||
      values.some(x => !/^[1-9]\d{0,4}$/.test(x) || Number(x) > 60000)) {
    throw new RangeError(`${name}请输入 2–16 个整数（1–60000），用空格分隔。`);
  }
  return values.map(Number);
}

// Enumerate labelled assignments. Compare integer sums to keep ties exact.
export function* report({ a, b }) {
  const left = samples(a, '基准组');
  const right = samples(b, '对照组');
  if (left.length !== right.length) throw new RangeError('两组数量不同，请补齐或删去多余的记录。');
  const n = left.length;
  const values = [...left, ...right];
  const first = sum(left);
  const second = sum(right);
  const gap = Math.abs(first - second);
  let total = 1;
  for (let i = 1; i <= n; i++) total = total * (n + i) / i;
  yield { checked: 0, total };

  const indices = left.map((_, i) => i);
  let selected = first;
  let extreme = 0;
  for (let checked = 1; ; checked++) {
    if (Math.abs(2 * selected - first - second) >= gap) extreme++;
    if (checked === total) break;
    if (checked % 1_000_000 === 0) yield { checked, total };

    let i = n - 1;
    while (indices[i] === n + i) i--;
    let next = indices[i] + 1;
    for (; i < n; i++) {
      selected += values[next] - values[indices[i]];
      indices[i] = next++;
    }
  }

  const ratio = 100 * extreme / total;
  const percent = ratio < 0.01 ? '不足 0.01' : ratio.toFixed(2);
  return `# 请求耗时对比

- 基准组均值 ${(first / n).toFixed(2)} 毫秒
- 对照组均值 ${(second / n).toFixed(2)} 毫秒
- 均值相差 ${(gap / n).toFixed(2)} 毫秒

## 等量重分组

均值差不小于原差值的分组占 ${extreme} / ${total}（${percent}%）。

## 输入记录（每组 ${n} 条，单位为毫秒）

- 基准组为 ${left.join('、')}
- 对照组为 ${right.join('、')}`;
}
