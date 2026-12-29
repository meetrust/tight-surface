import test from 'node:test';
import assert from 'node:assert/strict';
import { report } from './report.mjs';

test('a report uses the submitted samples and counts both tails, including ties', () => {
  const job = report({ a: '1 2', b: '3 4' });
  assert.deepEqual(job.next().value, { checked: 0, total: 6 });
  const result = job.next();
  assert.ok(result.done);
  assert.match(result.value, /基准组均值 1.50 毫秒/);
  assert.match(result.value, /对照组均值 3.50 毫秒/);
  assert.match(result.value, /2 \/ 6/);
  assert.match(result.value, /33.33%/);
  assert.match(result.value, /基准组.*1、2/);
  assert.match(result.value, /对照组.*3、4/);
  console.log(result.value);
});

test('invalid input is rejected before computation and equal values keep separate identities', () => {
  for (const a of ['', '1', '1 2 3', '1 0', '1 60001', '2 1.5', 'x 2', '1e2 2', '1 '.repeat(17)]) {
    assert.throws(() => report({ a, b: '3 4' }).next(), /请输入|数量/);
  }
  const equal = report({ a: '3 3 3', b: '3 3 3' });
  assert.equal(equal.next().value.total, 20);
  assert.match(equal.next().value, /20 \/ 20（100.00%）/);
});

test('progress counts completed assignments and can be interrupted before the result', () => {
  const values = '3 '.repeat(16);
  const large = report({ a: values, b: values });
  assert.deepEqual(large.next().value, { checked: 0, total: 601080390 });
  assert.deepEqual(large.next().value, { checked: 1000000, total: 601080390 });
  large.return();
  assert.ok(large.next().done);
});
