let sequence = 0;
const receiptWindow = 2000;

// One target, one current view. The per-attempt source owns execution and its snapshot.
export function createAction(start) {
  let view = { state: 'Idle' };
  let owner;
  let source;
  let link;

  function commit(next) {
    view = next;
    owner?.render(view);
  }

  function detach() {
    const old = link;
    link = undefined;
    clearTimeout(old?.timer);
    old?.release?.();
  }

  function receive(event, snapshot = false) {
    if (!source || !event || event.operation !== view.operation || event.attempt !== view.attempt) return;
    const { state, version, progress, markdown, error } = event;
    const ordered = Number.isSafeInteger(version) && version >= 0;
    if (!snapshot && (!ordered || view.version === null)) {
      receive(source.read(), true);
      return;
    }
    if (ordered && view.version != null && version <= view.version) return;
    if (state === 'Pending') {
      if (progress != null && (!Number.isFinite(progress) || progress < 0 || progress > 100)) return;
      clearTimeout(link?.timer);
      commit({ ...view, state, version: ordered ? version : null, accepted: true,
        progress, checking: false, unresolved: false });
      return;
    }
    if (!['Success', 'Error', 'Cancelled'].includes(state)) return;
    const { operation, attempt, input } = view;
    const result = state === 'Success' ? { operation, attempt, input, markdown } : view.result;
    detach();
    source = undefined;
    commit({ state, operation, attempt, input, result, error });
  }

  function attach() {
    if (!owner || !source || view.unresolved) return;
    const current = {};
    link = current;
    current.release = source.subscribe(event => {
      if (link === current) receive(event);
    });
    // A source can deliver its terminal event during subscribe().
    if (link !== current) return current.release();
    function checkReceipt() {
      if (link !== current) return;
      receive(source.read(), true);
      if (link !== current || view.accepted) return;
      if (!view.checking) {
        current.timer = setTimeout(checkReceipt, receiptWindow);
        commit({ ...view, checking: true });
      } else {
        detach();
        commit({ ...view, state: 'Idle', checking: false, unresolved: true });
      }
    }
    if (!view.accepted) current.timer = setTimeout(checkReceipt, receiptWindow);
    receive(source.read(), true);
  }

  function begin(input, retry, replace = false) {
    const busy = view.state === 'Pending' || view.state === 'Retrying';
    if (view.unresolved || (busy && !replace)) return;
    if (retry && !['Error', 'Cancelled'].includes(view.state)) return;
    detach();
    source = undefined;
    const request = { operation: retry ? view.operation : ++sequence, attempt: ++sequence, input: { ...input } };
    commit({ ...request, state: retry ? 'Retrying' : 'Pending', accepted: false, version: -1, result: view.result });
    if (view.attempt !== request.attempt) return;
    source = start(request);
    attach();
  }

  return {
    watch(render) {
      detach();
      const binding = { render };
      owner = binding;
      const before = view;
      attach();
      if (view === before) render(view);
      return () => {
        if (owner !== binding) return;
        owner = undefined;
        detach();
      };
    },
    submit: input => begin(input, false),
    retry: input => begin(input, true),
    replace: input => begin(input, false, true),
    reset() {
      if (['Error', 'Cancelled', 'Success'].includes(view.state)) commit({ state: 'Idle' });
    },
    query() {
      if (!view.unresolved) return;
      receive(source.read(), true);
      if (view.accepted) attach();
    },
    cancel() {
      if (!source || view.unresolved || view.cancelling) return;
      const pending = source;
      commit({ ...view, cancelling: true });
      pending.cancel();
    },
  };
}
