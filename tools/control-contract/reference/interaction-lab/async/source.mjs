export function runReport({ operation, attempt, input }) {
  let worker;
  let snapshot;
  let notify;
  let version = 0;

  // A dedicated worker delivers ordered messages for exactly one attempt.
  function publish(result) {
    if (snapshot && snapshot.state !== 'Pending') return;
    snapshot = { ...result, operation, attempt, version: ++version };
    if (result.state !== 'Pending') worker?.terminate();
    notify?.(snapshot);
  }
  function failed() {
    publish({ state: 'Error', error: '本地计算中断，请重试。若仍失败，请检查浏览器是否允许本地工作线程。' });
  }
  try {
    worker = new Worker(new URL('./report.worker.mjs', import.meta.url), { type: 'module' });
    worker.onmessage = event => publish(event.data);
    worker.onerror = worker.onmessageerror = failed;
    worker.postMessage(input);
  } catch {
    failed();
  }

  return {
    read: () => snapshot,
    cancel: () => worker.postMessage('cancel'),
    subscribe(listener) {
      notify = listener;
      return () => { notify = undefined; };
    },
  };
}
