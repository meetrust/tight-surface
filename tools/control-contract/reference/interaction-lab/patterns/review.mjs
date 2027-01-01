import { bindPress } from '../async/press.mjs';
import original from './latency.md?raw';

const expected = 'a4ad430fab0dee8f9cf212b368a1634a97a55a51a719abbc5357341a12fe5b63';
const length = 467;
const changed = original.replace('3.50', '8.50');

// R1 is a synthetic record for the original report only. Times are sample minutes.
const clips = [
  { time: '09:00', text: '整理员调用摘录工具，读取两组输入。', context: 512, limit: 2048, total: 640, output: 0 },
  { time: '09:00', text: '摘录工具返回均值 1.50 和 3.50 毫秒。整理员核对通过。', context: 768, limit: 2048, total: 896, output: 256 },
  { time: '09:01', text: '复核员对照两组记录，独立审查通过。', context: 768, total: 896, output: 256 },
];

export function bindReview(root, adapter = 'Native DOM') {
  const life = new AbortController();
  const byId = id => root.querySelector('#' + id);
  const text = (id, value) => { byId(id).textContent = value; };
  const disable = (id, value) => byId(id).setAttribute('aria-disabled', String(value));
  let modified = false;
  let attempt = 0;
  let calls = 0;
  let state = '未启动';
  let actual = '';
  let step = 0;
  let stopped = false;
  let decision = '';

  function canRetry() {
    return !decision && (state === '检查失败' || state === '待重试');
  }

  function owner() {
    return state === '未启动' || state === '待重试' ? '尚未开始' : '尝试 ' + attempt;
  }

  function version() {
    return modified ? 'v2 改动版' : 'v1 原版';
  }

  function record(event) {
    const row = document.createElement('li');
    const time = document.createElement('time');
    time.dateTime = new Date().toISOString();
    time.textContent = time.dateTime.slice(11, 16);
    row.append(time, ` · ${version()} · ${owner()} · ${event}`);
    byId('events').append(row);
    text('count', byId('events').childElementCount);
  }

  function renderReplay(matched) {
    const clip = clips[step - 1];
    const complete = step === clips.length;
    const active = matched && !stopped && !complete;
    disable('next', !active);
    disable('stop', !active);
    const status = !matched ? '等待原版身份匹配' : stopped ? '用户已停止' : complete ? '回放结束' : '等待下一片段';
    text('step', `${status} · 已查看 ${step} / ${clips.length} 段`);
    text('writer', '整理员 · ' + (step >= 2 ? '摘录完成' : stopped ? '用户停止摘录' : step ? '摘录等待返回' : '等待回放'));
    text('reviewer', '复核员 · ' + (complete ? '已复核' : stopped ? '用户停止回放' : step >= 2 ? '等待复核' : '等待摘录'));
    text('quality', step >= 2 ? '示例通过' : '未核对');
    text('independent', complete ? '示例通过' : '待审');
    text('decision', decision || '未决定');
    for (const id of ['accept', 'return']) disable(id, !matched || !complete || !!decision);
    if (!clip) {
      text('usage', '尚无记录');
      return;
    }
    const { context, limit, total, output } = clip;
    const capacity = document.createElement('span');
    capacity.textContent = limit > 0 ? `${context} / ${limit} Token` : `${context} Token`;
    const ratio = limit > 0 ? `${context / limit * 100}%` : '上限未提供';
    byId('usage').replaceChildren(`样本 ${clip.time} · 当前上下文 `, capacity,
      `（${ratio}）。累计 ${total} Token，其中输出 ${output} Token，缓存未提供。`);
  }

  function render(message) {
    const ready = state === '已允许';
    const asking = state === '等待确认';
    const running = state === '检查中';
    const matched = state === '检查成功';
    const failed = state === '检查失败';
    const retry = canRetry();
    const file = 'latency.md · ' + version();
    text('scope', '收件任务 01 · ' + owner());
    text('state', state);
    root.dataset.state = state;
    root.querySelector('.status-ring').dataset.state = matched ? 'done' : failed ? 'failed' : running ? 'running' : 'idle';
    text('version', version());
    text('subject', file);
    text('switch', modified ? '换回原版' : '换为改动版');
    disable('switch', running);
    byId('start').hidden = !!decision || !(retry || state === '未启动' || state === '已取消');
    text('start', retry ? '重试检查' : '启动检查');
    byId('allow').hidden = byId('deny').hidden = !asking;
    byId('withdraw').hidden = !ready;
    byId('abandon').hidden = !retry;
    disable('run', !ready);
    for (const id of ['start', 'allow', 'run']) {
      byId(id).classList.toggle('primary', id === (asking ? 'allow' : ready ? 'run' : 'start'));
    }
    text('calls', calls);
    text('activity', `本机浏览器 · 核对 ${file} · ${owner()} · ${state}。次数为本页累计调用，逐次结果见时间线。`);
    text('observed', '实测 · ' + version());
    text('actual', actual || (running ? '正在计算' : '未检查'));
    text('execution', state);
    renderReplay(matched);
    text('notice', message);
  }

  function clearResult() {
    actual = decision = '';
    step = 0;
    stopped = false;
    byId('output').replaceChildren();
  }

  async function check() {
    state = '检查中';
    render('已使用本次授权，正在本地检查。');
    const bytes = new TextEncoder().encode(byId('body').textContent);
    let digest;
    try {
      const result = crypto.subtle.digest('SHA-256', bytes);
      calls++;
      record(`浏览器调用 SHA-256 · ${bytes.length} 字节`);
      digest = Array.from(new Uint8Array(await result), b => b.toString(16).padStart(2, '0')).join('');
    } catch {
      if (life.signal.aborted) return;
      state = '检查失败';
      record('浏览器无法完成摘要计算');
      render('未取得摘要。请检查本机回环环境，再重试或放弃。');
      return;
    }
    if (life.signal.aborted) return;
    const match = bytes.length === length && digest === expected;
    actual = `${bytes.length} 字节 · ${digest}`;
    state = match ? '检查成功' : '检查失败';
    record(`浏览器返回 · ${state} · ${actual}`);
    render(match ? '身份匹配。请展开审查活动，查看示例回放。'
      : `${version()}与原版的${bytes.length === length ? '摘要不同' : '长度不同'}。请换回原版后重试，或放弃接收。`);
  }

  bindPress(root, life.signal, button => {
    switch (button.id) {
      case 'day': {
        const day = document.documentElement.dataset.theme !== 'day';
        document.documentElement.dataset.theme = day ? 'day' : 'night';
        document.documentElement.dataset.mode = day ? 'light' : 'dark';
        button.setAttribute('aria-pressed', String(day));
        break;
      }
      case 'switch': {
        if (state === '已允许' || state === '等待确认') record('用户换版，取消本次检查');
        if (step && step < clips.length && !stopped) record('用户换版，停止示例回放 R1');
        const retrying = canRetry();
        modified = !modified;
        clearResult();
        state = retrying ? '待重试' : '未启动';
        text('body', modified ? changed : original);
        record('用户选择版本');
        render('已切换到 ' + version() + '。请重新授权，旧记录仅供回看。');
        break;
      }
      case 'back':
        byId('preview').open = false;
        byId('open-preview').focus();
        break;
      case 'tool': {
        const detail = byId('activity');
        detail.hidden = !detail.hidden;
        button.setAttribute('aria-expanded', String(!detail.hidden));
        break;
      }
      case 'start':
        attempt++;
        clearResult();
        state = '等待确认';
        record('用户' + button.textContent + '，等待确认');
        render('等待确认。请核对版本和检查范围，再允许或拒绝。');
        byId('allow').focus();
        break;
      case 'allow':
        state = '已允许';
        record('用户允许本次检查');
        render('已允许一次，尚未执行。现在仍可撤回。');
        byId('withdraw').focus();
        break;
      case 'deny':
      case 'withdraw':
        state = '已取消';
        record('用户' + button.textContent);
        render(button.textContent + '，本次已取消，未执行检查。');
        byId('start').focus();
        break;
      case 'run':
        check();
        break;
      case 'abandon':
        decision = '已放弃接收';
        if (state === '待重试') state = '未启动';
        record('用户放弃接收，保留失败记录');
        render('已放弃接收。可在时间线中查看失败原因。');
        byId('switch').focus();
        break;
      case 'next': {
        const clip = clips[step++];
        const item = document.createElement('li');
        item.textContent = `样本 ${clip.time} · ${clip.text}`;
        byId('output').append(item);
        record('示例回放 R1 · ' + item.textContent);
        render('示例回放 R1 · ' + clip.text);
        break;
      }
      case 'stop':
        stopped = true;
        record('用户停止示例回放 R1');
        render('已停止示例回放。独立审查未完成，不能接收。');
        break;
      case 'accept':
      case 'return':
        decision = button.textContent;
        record('用户决定 · ' + decision);
        render(decision + ' ' + version() + '，只对本页有效。');
        break;
    }
  });

  text('adapter', adapter);
  text('expected', `${length} 字节 · ${expected}`);
  text('body', original);
  byId('day').setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'day'));
  byId('offline').hidden = true;
  byId('day').hidden = byId('workspace').hidden = byId('timeline').hidden = false;
  byId('events').replaceChildren();
  text('count', 0);
  clearResult();
  render('可直接启动检查，也可先预览报告。');
  root.dataset.adapter = adapter;
  return () => life.abort();
}
