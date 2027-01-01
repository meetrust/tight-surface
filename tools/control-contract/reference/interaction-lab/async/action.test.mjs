import test from 'node:test';
import assert from 'node:assert/strict';
import { createAction } from './action.mjs';

const input = { a: '1 2', b: '3 4' };
function scenario() {
  const calls = [];
  const views = [];
  const render = view => views.push(view);
  const action = createAction(request => {
    let listener;
    const job = {
      request, cancels: 0, reads: 0,
      subscribe(fn) {
        assert.equal(listener, undefined);
        listener = fn;
        return () => { listener = undefined; };
      },
      get listener() { return listener; },
      cancel() { job.cancels++; },
      read() { job.reads++; return job.snapshot; },
      send(state, version, fields = {}) {
        const event = { operation: request.operation, attempt: request.attempt, state, version, ...fields };
        console.log('response', event);
        listener?.(event);
      },
    };
    calls.push(job);
    console.log('submit', request);
    return job;
  });
  const unmount = action.watch(render);
  return { action, calls, views, unmount, render, last: () => views.at(-1) };
}

test('rejection, retry, late result and completion before a cancel acknowledgement', () => {
  const { action, calls, last, views } = scenario();
  action.submit(input);
  action.submit(input);
  assert.equal(calls.length, 1);
  assert.equal(last().state, 'Pending');
  assert.equal(last().accepted, false);
  const first = calls[0];
  const late = first.listener;
  first.send('Error', 1, { error: '修正输入' });
  assert.equal(last().error, '修正输入');
  assert.equal(first.listener, undefined);
  action.retry(input);
  action.retry(input);
  assert.equal(last().state, 'Retrying');
  assert.equal(calls.length, 2);
  const second = calls[1];
  assert.equal(second.request.operation, first.request.operation);
  assert.notEqual(second.request.attempt, first.request.attempt);
  second.send('Pending', 1);
  assert.equal(last().accepted, true);
  assert.equal(last().progress, undefined);
  second.send('Pending', 3, { progress: 40 });
  const running = last();
  assert.equal(running.progress, 40);
  late({ ...first.request, state: 'Success', version: 5, markdown: 'old' });
  second.send('Pending', 2, { progress: 20 });
  second.send('Pending', 3, { progress: 0 });
  assert.equal(last(), running, 'old attempt, older and duplicate versions are ignored');
  action.cancel();
  action.cancel();
  assert.equal(second.cancels, 1);
  assert.equal(last().state, 'Pending');
  assert.equal(last().cancelling, true);
  const duplicate = second.listener;
  second.send('Success', 4, { markdown: 'current' });
  assert.equal(last().state, 'Success');
  assert.equal(last().result.markdown, 'current');
  assert.equal(second.listener, undefined);
  duplicate({ ...second.request, state: 'Cancelled', version: 5 });
  assert.deepEqual(views.map(v => v.state), ['Idle', 'Pending', 'Error', 'Retrying', 'Pending', 'Pending', 'Pending', 'Success']);
  console.log('views', views);
});

test('only the current binding can update a view, even after reattachment', () => {
  const x = scenario();
  const y = scenario();
  x.action.submit(input);
  y.action.submit(input);
  const old = x.calls[0];
  const other = y.calls[0];
  assert.notEqual(old.request.operation, other.request.operation);
  old.send('Pending', 1, { progress: 10 });
  const queued = old.listener;
  x.unmount();
  assert.equal(old.listener, undefined);
  assert.equal(old.cancels, 0);
  old.snapshot = { ...old.request, state: 'Pending', version: 3, progress: 35 };
  const dispose = x.action.watch(x.render);
  x.unmount();
  assert.equal(x.last().progress, 35);
  queued({ ...old.request, state: 'Success', version: 4, markdown: 'old callback' });
  assert.equal(x.last().state, 'Pending');
  x.action.replace({ a: '4 5', b: '6 7' });
  assert.equal(old.listener, undefined);
  assert.equal(old.cancels, 0);
  assert.notEqual(x.calls[1].request.operation, old.request.operation);
  other.send('Success', 1, { markdown: 'independent' });
  x.calls[1].send('Success', 1, { markdown: 'new' });
  assert.equal(y.last().result.markdown, 'independent');
  x.action.submit(input);
  assert.equal(x.last().result.markdown, 'new');
  x.action.cancel();
  x.calls[2].send('Cancelled', 1);
  assert.equal(x.last().state, 'Cancelled');
  x.action.retry(input);
  assert.equal(x.last().state, 'Retrying');
  x.calls[3].send('Success', 1, { markdown: 'terminal before receipt' });
  assert.equal(x.last().state, 'Success');
  x.action.reset();
  assert.deepEqual(x.last(), { state: 'Idle' });
  dispose();
  console.log('rebind and replacement', x.views, y.views);
});

for (const retry of [false, true]) {
  test(`missing ${retry ? 'retry' : 'first'} receipt allows only queries until authoritative recovery`, t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { action, calls, last, render, unmount, views } = scenario();
    action.submit(input);
    if (retry) {
      calls[0].send('Error', 1, { error: '未受理' });
      action.retry(input);
      calls[1].send('Error', 1, { error: '仍未受理' });
      assert.equal(last().error, '仍未受理');
      action.retry(input);
    }
    const job = calls.at(-1);
    const late = job.listener;
    const submits = calls.length;
    t.mock.timers.tick(2000);
    assert.ok(last().checking);
    assert.equal(last().state, retry ? 'Retrying' : 'Pending');
    t.mock.timers.tick(2000);
    const idle = last();
    assert.equal(idle.state, 'Idle');
    assert.equal(idle.unresolved, true);
    assert.equal(idle.attempt, job.request.attempt);
    assert.equal(job.listener, undefined);
    const reads = job.reads;
    t.mock.timers.tick(60000);
    assert.equal(job.reads, reads);
    job.snapshot = { ...job.request, version: 1, state: 'Pending', progress: 10 };
    late({ ...job.snapshot, state: 'Error', error: '迟到' });
    unmount();
    action.watch(render);
    action.submit(input);
    action.retry(input);
    action.replace(input);
    action.reset();
    action.cancel();
    assert.equal(job.cancels, 0);
    assert.equal(calls.length, submits);
    assert.equal(last(), idle);
    action.query();
    assert.equal(last().state, 'Pending');
    assert.equal(last().progress, 10);
    job.send('Success', 2, { markdown: '查证完成' });
    assert.equal(last().result.markdown, '查证完成');
    console.log('verified reads', job.reads, views);
  });
}

test('incomparable response triggers an authoritative read and never supplies its own result', () => {
  const { action, calls, last } = scenario();
  action.submit(input);
  const job = calls[0];
  job.send('Pending', 0);
  job.snapshot = { ...job.request, state: 'Pending', progress: 50, version: 2 };
  const reads = job.reads;
  job.send('Success', 'unknown', { markdown: 'incorrect' });
  assert.equal(job.reads, reads + 1);
  assert.equal(last().state, 'Pending');
  assert.equal(last().progress, 50);
  job.snapshot = { ...job.request, state: 'Success', markdown: 'actual' };
  job.send('Error', null, { error: 'incorrect' });
  assert.equal(last().result.markdown, 'actual');
});

test('synchronous acceptance is atomic, including an observer that submits again', () => {
  let starts = 0;
  let releases = 0;
  let notices = 0;
  const action = createAction(request => {
    starts++;
    return {
      read: () => undefined,
      subscribe(listener) {
        listener({ ...request, state: 'Success', version: 1, markdown: 'immediate' });
        return () => { releases++; };
      },
    };
  });
  const views = [];
  action.watch(view => {
    views.push(view.state);
    if (view.state === 'Pending' && notices++ === 0) action.submit(input);
  });
  action.submit(input);
  assert.deepEqual(views, ['Idle', 'Pending', 'Success']);
  assert.equal(starts, 1);
  assert.equal(releases, 1);
});

test('missing receipt resolves during the check and unmount releases the remaining check', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { action, calls, last, unmount } = scenario();
  action.submit(input);
  const job = calls[0];
  t.mock.timers.tick(2000);
  job.snapshot = { ...job.request, version: 1, state: 'Success', markdown: 'confirmed' };
  t.mock.timers.tick(2000);
  assert.equal(last().result.markdown, 'confirmed');
  action.submit(input);
  const other = calls[1];
  unmount();
  const reads = other.reads;
  t.mock.timers.tick(30000);
  assert.equal(other.reads, reads);
  assert.equal(other.listener, undefined);
});

test('a failed attempt, a corrected retry and a late error keep distinct ownership', () => {
  const { action, calls, last, views } = scenario();
  const draft = { ...input };
  action.submit(draft);
  draft.a = '4 5';
  const first = calls[0];
  const late = first.listener;
  first.send('Pending', 1, { progress: 5 });
  first.send('Pending', 2, { progress: 130 });
  assert.equal(last().progress, 5);
  first.send('Error', 3, { error: '本地计算中断，请重试。' });
  assert.equal(last().state, 'Error');
  assert.equal(last().input.a, input.a);
  action.retry(draft);
  const retry = calls[1];
  assert.equal(first.request.operation, retry.request.operation);
  assert.notEqual(first.request.attempt, retry.request.attempt);
  const waiting = last();
  late({ ...first.request, state: 'Error', version: 4, error: '迟到' });
  retry.send('Success', 1, { operation: -1, markdown: 'wrong operation' });
  retry.send('Success', 1, { attempt: first.request.attempt, markdown: 'wrong attempt' });
  assert.equal(last(), waiting);
  retry.send('Success', 2, { markdown: 'corrected' });
  const result = last();
  assert.equal(result.result.input.a, draft.a);
  assert.equal(result.result.markdown, 'corrected');
  late({ ...first.request, state: 'Success', version: 5, markdown: 'old' });
  assert.equal(last(), result);
  console.log('failure, retry, retired events', views);
});

test('the first actual terminal snapshot survives queued messages while detached', async t => {
  const { runReport } = await import('./source.mjs');
  let worker;
  let closed = 0;
  t.after(() => { delete globalThis.Worker; });
  globalThis.Worker = class {
    constructor() { worker = this; }
    postMessage(data) { assert.deepEqual(data, input); }
    terminate() { closed++; }
  };
  const action = createAction(runReport);
  const release = action.watch(() => {});
  action.submit(input);
  release();
  worker.onmessage({ data: { state: 'Success', markdown: 'actual' } });
  worker.onerror();
  let current;
  action.watch(view => { current = view; });
  assert.equal(current.state, 'Success');
  assert.equal(current.result.markdown, 'actual');
  assert.equal(closed, 1);
});
