import { bindPress } from './press.mjs';

export function setLoaderSuspended(host, suspended) {
  host.toggleAttribute('data-suspended', suspended);
  if (!document.hidden) return;
  // Commit a pending CSS pause now. The next frame may arrive only on return.
  const loop = host.querySelector('[data-loop]');
  for (const animation of loop?.getAnimations({ subtree: true }) ?? []) {
    if (animation.pending && animation.playState === 'paused') animation.currentTime = animation.currentTime;
  }
}

export function bindReport(root, action) {
  const controller = new AbortController();
  const { signal } = controller;
  const html = document.documentElement;
  const find = selector => root.querySelector(selector);
  const a = find('#baseline');
  const b = find('#comparison');
  const generate = find('#generate');
  const cancel = find('#cancel');
  const reset = find('#reset');
  const pause = find('[data-motion-pause]');
  const day = find('#day');
  const feedback = find('#feedback');
  const indicator = find('#indicator');
  const ring = find('.status-ring');
  const message = find('#message');
  const progress = find('#progress');
  const amount = find('#amount');
  const markdown = find('#markdown');
  const origin = find('#origin');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let inViewport = false;
  let current;
  let loop;
  let pauseFocused = false;

  function syncMotion() {
    if (signal.aborted) return;
    const painted = indicator.checkVisibility?.({ visibilityProperty: true, opacityProperty: true });
    setLoaderSuspended(indicator, !inViewport || document.hidden || painted === false);
    const paused = html.dataset.motion === 'paused';
    const label = pause.querySelector('span');
    const text = paused ? '继续动画' : '暂停动画';
    if (label.textContent !== text) {
      label.textContent = text;
      pause.querySelector('use').setAttribute('href', paused ? '#i-play' : '#i-pause');
    }
    if (reduce.matches && pauseFocused && [pause, document.body].includes(document.activeElement)) {
      pauseFocused = false;
      day.focus({ preventScroll: true });
    }
  }

  function showGraphic() {
    const active = ['Pending', 'Retrying'].includes(current.state);
    const choice = find('input[name="loader"]:checked');
    if (!active || loop?.dataset.loader !== choice.value || loop.dataset.attempt !== String(current.attempt)) {
      loop?.remove();
      loop = undefined;
    }
    ring.toggleAttribute('hidden', active);
    if (active && !loop) {
      loop = choice.nextElementSibling.cloneNode(true);
      loop.dataset.loader = choice.value;
      loop.dataset.attempt = current.attempt;
      loop.setAttribute('data-loop', '');
      indicator.append(loop);
      syncMotion();
    }
  }

  function describeResult() {
    const result = current.result;
    if (!result) {
      origin.textContent = '报告包含两组均值、差值、重分组比例和输入记录。';
    } else if (result.attempt !== current.attempt) {
      origin.textContent = '上次成功生成的报告，与本次操作分开保留。';
    } else {
      origin.textContent = result.input.a === a.value && result.input.b === b.value
        ? '本次报告与当前输入一致。' : '输入已修改。下方保留修改前的报告。';
    }
  }

  function render(view) {
    const { state, attempt, result, unresolved, checking, cancelling } = view;
    const busy = state === 'Pending' || state === 'Retrying';
    const retry = state === 'Error' || state === 'Cancelled';
    if (busy && view.progress != null) {
      amount.textContent = `${view.progress}%`;
      progress.setAttribute('aria-valuenow', view.progress);
      progress.setAttribute('aria-valuetext', amount.textContent);
      progress.value = view.progress;
    } else {
      amount.textContent = '';
      progress.removeAttribute('aria-valuenow');
      progress.removeAttribute('aria-valuetext');
      progress.removeAttribute('value');
    }
    const previous = current;
    current = view;
    if (view.accepted && previous?.accepted && attempt === previous.attempt &&
        cancelling === previous.cancelling) return;
    feedback.dataset.state = state;
    feedback.dataset.attempt = attempt ?? '';
    feedback.dataset.operation = view.operation ?? '';
    a.readOnly = b.readOnly = busy || !!unresolved;
    generate.textContent = unresolved ? '查询结果' : retry ? '重试生成' : '生成报告';
    generate.setAttribute('aria-disabled', String(busy));
    cancel.setAttribute('aria-disabled', String(!busy || !!cancelling));
    reset.setAttribute('aria-disabled', String(busy || state === 'Idle'));
    find('#work').setAttribute('aria-busy', String(busy));
    progress.hidden = !busy;
    if (!previous || previous.result !== result) {
      markdown.textContent = result?.markdown ?? '';
      markdown.hidden = !result;
    }
    describeResult();
    showGraphic();
    const text = {
      Idle: unresolved ? '结果待确认，请查询结果。' : '等待生成',
      Pending: view.accepted ? '正在检查等量分组' : '等待受理',
      Retrying: '正在重试，等待受理',
      Success: '报告已生成，可在下方查看。',
      Error: `生成失败。${view.error}`,
      Cancelled: '本次生成已取消，可重试。',
    }[state];
    const status = checking ? '结果待确认，正在查询。' : busy && cancelling ? '正在请求取消' : text;
    if (message.textContent !== status) message.textContent = status;
  }

  bindPress(root, signal, button => {
    if (button === generate) {
      if (current.unresolved) {
        action.query();
        if (current.unresolved) message.textContent = '尚未查到结果，请稍后再查。';
      } else {
        const input = { a: a.value, b: b.value };
        if (['Error', 'Cancelled'].includes(current.state)) action.retry(input);
        else action.submit(input);
      }
    } else if (button === cancel) action.cancel();
    else if (button === reset) action.reset();
    else if (button === day) {
      const light = html.dataset.theme !== 'day';
      html.dataset.theme = light ? 'day' : 'night';
      html.dataset.mode = light ? 'light' : 'dark';
      day.setAttribute('aria-pressed', String(light));
    } else if (button === pause) {
      const paused = html.dataset.motion !== 'paused';
      if (paused) html.dataset.motion = 'paused';
      else delete html.dataset.motion;
      window.dispatchEvent(new CustomEvent('ts:motion', { detail: { paused } }));
    }
  });
  find('fieldset').addEventListener('change', showGraphic, { signal });
  for (const field of [a, b]) field.addEventListener('input', describeResult, { signal });
  day.setAttribute('aria-pressed', String(html.dataset.theme === 'day'));
  find('[data-tools]').hidden = find('#actions').hidden = feedback.hidden = false;
  find('#fallback').hidden = true;

  const observer = new IntersectionObserver(([entry]) => {
    inViewport = entry.isIntersecting && entry.intersectionRatio > 0;
    syncMotion();
  });
  observer.observe(indicator);
  const changes = new MutationObserver(syncMotion);
  for (let host = indicator; host; host = host.parentElement) {
    changes.observe(host, { attributeFilter: ['hidden', 'style', 'class', 'data-motion'] });
  }
  window.addEventListener('ts:motion', syncMotion, { signal });
  document.addEventListener('visibilitychange', syncMotion, { signal });
  pause.addEventListener('focus', () => { pauseFocused = true; }, { signal });
  pause.addEventListener('blur', () => { if (!reduce.matches) pauseFocused = false; }, { signal });
  reduce.addEventListener('change', syncMotion, { signal });
  syncMotion();
  const unwatch = action.watch(render);
  return () => {
    if (signal.aborted) return;
    controller.abort();
    unwatch();
    observer.disconnect();
    changes.disconnect();
    loop?.remove();
    indicator.removeAttribute('data-suspended');
    find('[data-tools]').hidden = find('#actions').hidden = feedback.hidden = true;
    find('#fallback').hidden = false;
    a.readOnly = b.readOnly = true;
  };
}
