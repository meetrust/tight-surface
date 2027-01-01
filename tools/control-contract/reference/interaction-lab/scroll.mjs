function bindReveal(wrapper, root, header, reduce) {
  const entrance = window.readingEntrance;
  if (!entrance || entrance.signal.aborted) return;
  const guide = wrapper.querySelector('[data-reading-guide]');
  const stop = () => entrance.abort();

  function eligible() {
    const bounds = guide.getBoundingClientRect();
    const viewport = root?.getBoundingClientRect();
    const visual = window.visualViewport;
    const left = visual?.offsetLeft ?? 0;
    const top = visual?.offsetTop ?? 0;
    return !reduce.matches && !location.hash && scrollY === 0 && !root?.scrollTop &&
      bounds.width > 0 && bounds.height > 0 &&
      bounds.top >= Math.max(top, header.getBoundingClientRect().bottom, viewport?.top ?? 0) &&
      bounds.bottom <= Math.min(top + (visual?.height ?? innerHeight), viewport?.bottom ?? innerHeight) &&
      bounds.left >= Math.max(left, viewport?.left ?? 0) &&
      bounds.right <= Math.min(left + (visual?.width ?? innerWidth), viewport?.right ?? innerWidth);
  }

  if (!eligible() || typeof IntersectionObserver !== 'function' ||
      performance.getEntriesByType('navigation')[0]?.type === 'back_forward') {
    stop();
    return;
  }

  let observer;
  const options = { signal: entrance.signal };
  entrance.signal.addEventListener('abort', () => {
    observer?.disconnect();
    observer?.takeRecords();
    guide.removeAttribute('data-reveal-active');
  }, { once: true });
  try {
    observer = new IntersectionObserver(entries => {
      if (entrance.signal.aborted) return;
      if (!eligible() || entries.some(entry => !entry.isIntersecting)) return stop();
      guide.setAttribute('data-reveal-active', '');
    }, { root });
    guide.addEventListener('animationend', stop, options);
    observer.observe(guide);
  } catch {
    stop();
  }
  return stop;
}

// WebKit can repeat fragment navigation on later style changes if styles were pending at parse time.
let pendingFragment = typeof document !== 'undefined' &&
  [...document.querySelectorAll('link[rel="stylesheet"]')].some(link => !link.sheet);

function finishFragmentReveal(control) {
  if (!pendingFragment || typeof window.find !== 'function') return;
  const selection = getSelection();
  if (!selection) return;
  // The fragment link may be icon-only or inside a popover that just closed.
  if (control.childElementCount || !control.getClientRects().length) control = document.getElementById('lab-home');
  if (!control?.firstChild) return;
  // Reveal one visible label without refocusing it or keeping a text selection.
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  try {
    selection.collapse(control.firstChild, 0);
    if (window.find(control.textContent, true)) pendingFragment = false;
  } finally {
    if (anchorNode) selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
    else selection.removeAllRanges();
  }
}

export function bindReading(embedded) {
  const page = document.documentElement;
  const wrapper = document.getElementById('reading-scroll');
  const scroller = embedded ? wrapper : document.scrollingElement;
  const scrollEvents = embedded ? wrapper : window;
  const navigation = window.navigation;
  const scope = embedded ? 'container' : 'root';
  const initialEntry = readingEntry();
  let initialBehavior;
  if (initialEntry) {
    // Let the browser settle the initial fragment without starting a second smooth scroll.
    initialBehavior = scroller.style.scrollBehavior;
    scroller.style.scrollBehavior = 'auto';
  }
  if (embedded) {
    wrapper.dataset.container = '';
    wrapper.tabIndex = 0;
    wrapper.setAttribute('role', 'group');
    wrapper.setAttribute('aria-describedby', 'scroll-top');
  } else {
    page.dataset.reading = 'root';
  }
  const header = wrapper.querySelector('.reading-bar');
  const nav = header.querySelector('.reading-nav ol');
  const links = [...nav.querySelectorAll('a')];
  const headings = links.map(link => document.getElementById(link.hash.slice(1)));
  const top = document.getElementById('back-to-top');
  const table = document.getElementById('run-table');
  const triggers = [...header.querySelectorAll('[aria-controls]')];
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  // Mixed attachments keep Chromium's last native scroll step cancellable on this thread.
  const anchorPaint = new CSSStyleSheet();
  anchorPaint.replaceSync(`#reading-scroll :is(h1, h2):target {
    background-image: linear-gradient(transparent, transparent), none;
    background-attachment: fixed, scroll;
  }`);
  let current = 0;
  let open;
  let destination;
  let linkClick;
  let clickFrame;
  let historyPair;
  let focusFrame;
  let restoreFrame;
  let pendingRestore;
  let pageRestore;
  let pageRestoreTimer;
  let nativeAnchor;
  let traversal;
  let traversedKey;
  let tabRestore;
  let tabRestoreTimer;
  let viewportWidth = scroller.clientWidth;
  let viewportHeight = scroller.clientHeight;
  let barBottom = header.getBoundingClientRect().bottom;
  let readingY = scroller.scrollTop;
  let unsampledScrollInput = false;
  let visibleContentFocus;
  let lastFocus;

  const viewportTop = () => embedded ? wrapper.getBoundingClientRect().top : 0;
  const viewportBottom = () => Math.min(innerHeight, viewportTop() + scroller.clientHeight);
  const fragment = hash => hash && document.getElementById(hash.slice(1));
  const insideContent = element => element !== wrapper && wrapper.contains(element) && !header.contains(element);
  let focusId = fragment(location.hash)?.id;

  function anchorPosition(target) {
    const margin = Math.max(parseFloat(getComputedStyle(target).scrollMarginBlockStart),
      header.getBoundingClientRect().bottom - viewportTop() + 6);
    return Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight,
      scroller.scrollTop + target.getBoundingClientRect().top - viewportTop() - margin));
  }

  function readingEntry(key = navigation?.currentEntry?.key, url = location.href) {
    if (!key) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem('ts-reading:' + key));
      if (saved?.key === key && Number.isFinite(saved.y) &&
          (!saved.scope || saved.scope === scope) && (!saved.url || saved.url === url)) return saved;
    } catch {
      // The browser still handles native fragments when session storage is unavailable.
    }
  }

  function rememberReading(y, pendingAnchor) {
    const key = navigation?.currentEntry?.key;
    if (!key || history.state !== null) return;
    const target = fragment(location.hash);
    if (location.hash && !headings.includes(target) && target?.id !== 'scroll-top') return;
    // A second reload can leave before the saved state has been applied.
    if (pageRestore?.entry.key === key && pageRestore.target === target && !pageRestore.keepFocus) return;
    if (y === 0 && nativeAnchor && nativeAnchor.target === target) y = nativeAnchor.y ?? y;
    const pending = target === pendingAnchor ? pendingAnchor?.id : undefined;
    try {
      sessionStorage.setItem('ts-reading:' + key, JSON.stringify({ key, y, focusId, scope, url: location.href, pendingAnchor: pending }));
    } catch {
      // Native navigation remains available if the companion state cannot be saved.
    }
  }

  function hit(target) {
    if (!target?.isConnected) return false;
    const rect = target.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 &&
      target.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }

  function revealFocus(target) {
    const bounds = target.getBoundingClientRect();
    if (nav.contains(target) && target !== nav) {
      const clip = nav.getBoundingClientRect();
      const left = bounds.left - clip.left - 6;
      const right = bounds.right - clip.right + 6;
      nav.scrollBy({ left: left < 0 ? left : Math.max(0, right), behavior: 'instant' });
    } else if (insideContent(target) &&
        (bounds.top < header.getBoundingClientRect().bottom + 5 || bounds.bottom > viewportBottom())) {
      scroller.scrollTo({ top: anchorPosition(target), behavior: 'instant' });
    }
  }

  function deferFocusReveal(target) {
    cancelAnimationFrame(focusFrame);
    focusFrame = requestAnimationFrame(() => {
      if (!listeners.signal.aborted && document.activeElement === target) revealFocus(target);
    });
  }

  function clearRestoreFrame() {
    cancelAnimationFrame(restoreFrame);
    pendingRestore = undefined;
    if (initialBehavior !== undefined) {
      scroller.style.scrollBehavior = initialBehavior;
      initialBehavior = undefined;
    }
  }

  function releasePagePadding() {
    if (pageRestore?.padding === undefined) return;
    const y = scroller.scrollTop;
    scroller.style.scrollPaddingBlockStart = pageRestore.padding;
    pageRestore.padding = undefined;
    pageRestore.paddingReleased = true;
    if (scroller.scrollTop !== y) scroller.scrollTo({ top: y, behavior: 'instant' });
  }

  function clearPageRestore() {
    clearTimeout(pageRestoreTimer);
    pageRestoreTimer = undefined;
    scrollEvents.removeEventListener('wheel', handoffRestoreWheel);
    releasePagePadding();
    pageRestore = undefined;
  }

  function cancelRestore() {
    clearRestoreFrame();
    clearPageRestore();
  }

  function expirePageRestore() {
    const restore = pageRestore;
    if (restore?.wheelStart !== undefined) {
      // A settled native anchor can swallow the first wheel without delivering any displacement.
      if (restore.wheelOffset === undefined && restore.wheelAnchorSettled &&
          Math.abs(scroller.scrollTop - restore.wheelStart) <= 1) restore.wheelOffset = restore.wheelFallback;
      finishRestoreWheel(restore);
    } else if (restore?.wheelDirection) clearRestoreFrame();
    clearPageRestore();
  }

  function handoffRestoreFocus() {
    const restore = pageRestore;
    if (!restore || restore.entry.key !== navigation.currentEntry?.key || restore.target !== fragment(location.hash)) return false;
    // Native fragment alignment can land before the first restore frame or return during handoff.
    const anchorY = anchorPosition(restore.target);
    const expected = restore.y ?? (restore.entry.pendingAnchor ? anchorY : restore.entry.y);
    const y = scroller.scrollTop;
    if (Math.abs(y - expected) > 1 && Math.abs(y - anchorY) > 1) return false;
    restore.y = expected;
    restore.keepFocus = true;
    pageRestoreTimer ??= setTimeout(expirePageRestore, 120);
    clearRestoreFrame();
    releasePagePadding();
    return true;
  }

  function finishRestore() {
    const pending = pendingRestore;
    clearRestoreFrame();
    if (pending) restoreReading(pending);
  }

  function restoreReading(pending) {
    const { entry, external, stoppedAnchor } = pending;
    if (navigation.currentEntry?.key !== entry.key) return;
    const targetFragment = fragment(location.hash);
    const anchor = targetFragment?.id === entry.pendingAnchor ? targetFragment : undefined;
    const savedY = pending.wheelDirection ? pending.y : entry.y;
    const y = anchor ? anchorPosition(anchor) : Math.max(0, Math.min(savedY, scroller.scrollHeight - scroller.clientHeight));
    if (pending === pageRestore && pageRestore.y === undefined) {
      pageRestore.y = y;
      // Bound the native fragment handoff even if this scrollport emits no scrollend.
      pageRestoreTimer ??= setTimeout(expirePageRestore, 120);
    }
    if (stoppedAnchor || scroller.scrollTop !== y) {
      scroller.scrollTo({ top: y, behavior: 'instant' });
    }
    readingY = scroller.scrollTop;
    updateScroll();
    if (pending.keepFocus) return;
    focusId = anchor?.id ?? entry.focusId;
    const target = hit(external) ? external : document.getElementById(focusId);
    if (target && nav.contains(target)) revealFocus(target);
    const visible = hit(target) ? target : links[current];
    if (visible !== document.activeElement) visible.focus({ preventScroll: true });
  }

  function alignNativeFragment() {
    const restore = pageRestore;
    if (!embedded || !restore || restore.paddingReleased || restore.entry.pendingAnchor ||
        getComputedStyle(scroller).overflowY !== 'auto') return;
    const { target, entry } = restore;
    const margin = parseFloat(getComputedStyle(target).scrollMarginBlockStart);
    const top = target.getBoundingClientRect().top - viewportTop() - scroller.clientTop + scroller.scrollTop;
    const padding = Math.max(0, top - margin - entry.y);
    // A scrollport cannot reserve its full height. WebKit clamps oversized padding
    // and lands at a third offset, distinct from both the anchor and the saved position.
    // Leave that native alignment unpadded so recoverFragmentOffset can recognize it.
    if (padding >= scroller.clientHeight) return releasePagePadding();
    // Keep an in-flight native fragment scroll aligned with the stored offset.
    if (padding > 1 || restore.padding !== undefined) {
      restore.padding ??= scroller.style.scrollPaddingBlockStart;
      scroller.style.scrollPaddingBlockStart = padding + 'px';
    }
  }

  function scheduleRestore(entry, context) {
    cancelAnimationFrame(restoreFrame);
    if (!entry) return cancelRestore();
    const target = context?.initial && fragment(location.hash);
    pendingRestore = { entry, ...context, target, width: innerWidth, height: innerHeight };
    if (target) {
      clearPageRestore();
      pageRestore = pendingRestore;
      alignNativeFragment();
      // Leave the actual wheel scroll to the browser after the reading handoff.
      scrollEvents.addEventListener('wheel', handoffRestoreWheel, { ...options, passive: false });
    }
    // Chrome and Firefox can restore the root position after dispatching popstate.
    restoreFrame = requestAnimationFrame(() => {
      if (initialBehavior === undefined) return finishRestore();
      restoreReading(pendingRestore);
      restoreFrame = requestAnimationFrame(finishRestore);
    });
  }

  function updateScroll() {
    const { scrollTop, scrollHeight, clientHeight } = scroller;
    const edge = viewportTop() + parseFloat(getComputedStyle(headings[0]).scrollMarginBlockStart);
    let next = 0;
    if (scrollTop > 1) {
      const last = headings.length - 1;
      const boundary = index => index === current ? 4 : 1;
      next = scrollHeight - clientHeight - scrollTop <= boundary(last) ? last :
        Math.max(0, headings.findLastIndex((heading, index) =>
          heading.getBoundingClientRect().top <= edge + boundary(index)));
    }
    if (next !== current) {
      links[current].removeAttribute('aria-current');
      links[next].setAttribute('aria-current', 'location');
      current = next;
    }
    top.hidden = scrollTop <= 900 && document.activeElement !== top;
    if (scroller.clientWidth === viewportWidth && scroller.clientHeight === viewportHeight &&
        header.getBoundingClientRect().bottom === barBottom) {
      const active = document.activeElement;
      const bounds = active.getBoundingClientRect();
      visibleContentFocus = insideContent(active) && bounds.top >= barBottom &&
        bounds.top + bounds.height / 2 < viewportBottom() ? active : undefined;
    }
  }

  function updateFade() {
    const { scrollLeft, scrollWidth, clientWidth } = table;
    table.parentElement.dataset.more = [
      scrollLeft > 1 ? 'start' : '',
      scrollLeft < scrollWidth - clientWidth - 1 ? 'end' : '',
    ].filter(Boolean).join(' ');
  }

  function closePanel(destination, keyboard = false) {
    if (!open) return;
    const { trigger, panel } = open;
    open = undefined;
    trigger.setAttribute('aria-expanded', 'false');
    if (destination instanceof HTMLElement) destination.focus({ preventScroll: true });
    else if (panel.contains(document.activeElement) || document.activeElement === document.body) {
      const successor = triggers.slice(triggers.indexOf(trigger))
        .find(button => button.isConnected && !button.hidden && !button.disabled) ?? links[0];
      successor.focus({ preventScroll: true, focusVisible: keyboard || undefined });
    }
    panel.hidePopover();
  }

  for (const trigger of triggers) {
    const panel = document.getElementById(trigger.getAttribute('aria-controls'));
    trigger.hidden = false;
    trigger.addEventListener('click', () => {
      if (open?.trigger === trigger) return closePanel(trigger);
      closePanel(trigger);
      open = { trigger, panel };
      trigger.setAttribute('aria-expanded', 'true');
      panel.showPopover();
      const first = panel.querySelector('a, button');
      first.focus({ preventScroll: true });
      if (location.hash && document.activeElement === first) finishFragmentReveal(first);
    }, options);
    // Keep a press on a close button from focusing the surrounding scrollport before click.
    panel.addEventListener('mousedown', event => {
      if (embedded && event.button === 0 && event.target.closest('[data-close], [data-retire]')) event.preventDefault();
    }, options);
    panel.addEventListener('click', event => {
      const action = event.target.closest('a, button');
      if (action?.matches('[data-retire]')) trigger.hidden = true;
      if (action?.matches('[data-close], [data-retire]')) closePanel();
      if (action?.hash) closePanel(document.getElementById(action.hash.slice(1)));
    }, options);
  }

  function clearTabRestore() {
    clearTimeout(tabRestoreTimer);
    tabRestore = undefined;
  }

  function endAnchor() {
    if (destination) {
      const index = document.adoptedStyleSheets.indexOf(anchorPaint);
      if (index >= 0) document.adoptedStyleSheets.splice(index, 1);
    }
    destination = undefined;
    wrapper.removeEventListener('wheel', interruptNavigation);
  }

  function interruptNavigation(event) {
    if (event && (!event.isTrusted || event.defaultPrevented || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || event.type === 'wheel' && Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
        event.target.closest?.('input, textarea, select, [contenteditable], [role="region"]'))) return;
    if (event?.isTrusted) unsampledScrollInput = true;
    cancelRestore();
    clearTabRestore();
    traversedKey = undefined;
    nativeAnchor = undefined;
    cancelAnimationFrame(focusFrame);
    visibleContentFocus = undefined;
    if (!destination) return;
    const target = destination;
    endAnchor();
    const y = scroller.scrollTop;
    // At the last native frame a large reverse wheel can be swallowed before scrollend.
    if (event?.type === 'wheel' && event.deltaMode === WheelEvent.DOM_DELTA_PIXEL &&
        y > 0 && y + event.deltaY <= 0 && Math.abs(y - anchorPosition(target)) <= 1) {
      scroller.scroll({ top: 0, behavior: 'instant' });
      return;
    }
    // Force cancellation even when the compositor ignores a zero displacement.
    scroller.scroll({ top: y > 0 ? y - 1 : 1, behavior: 'instant' });
    scroller.scroll({ top: y, behavior: 'instant' });
  }

  function handoffRestoreWheel(event) {
    const restore = pageRestore;
    if (!wrapper.contains(event.target) || event.target.closest?.('[role="region"], input, textarea, select') ||
        event.altKey || event.shiftKey || event.metaKey) return;
    if (!event.isTrusted || event.defaultPrevented || event.ctrlKey || restore?.y === undefined ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
        restore.entry.key !== navigation.currentEntry?.key || restore.target !== fragment(location.hash)) {
      return interruptNavigation(event);
    }
    const anchorY = anchorPosition(restore.target);
    if ((anchorY - restore.y) * event.deltaY >= 0) return interruptNavigation(event);
    const y = scroller.scrollTop;
    restore.keepFocus = true;
    restore.wheelDirection = Math.sign(event.deltaY);
    cancelAnimationFrame(restoreFrame);
    pendingRestore = undefined;
    // Leave the scrollport alone until the browser has applied the wheel.
    if (restore.wheelStart === undefined) {
      if ((y - restore.y) * restore.wheelDirection > 0) {
        restore.y = y;
        clearRestoreFrame();
        releasePagePadding();
      } else if (Math.abs(y - anchorY) <= 1) {
        restore.wheelStart = y;
        if (event.cancelable && event.deltaMode === WheelEvent.DOM_DELTA_PIXEL &&
            !event.altKey && !event.metaKey && !event.shiftKey && event.composedPath().includes(scroller)) {
          restore.wheelFallback = event.deltaY;
        }
      }
    } else restore.wheelFallback = undefined;
    unsampledScrollInput = true;
  }

  function finishRestoreWheel(restore) {
    restore.y = Math.max(0, Math.min(restore.y + (restore.wheelOffset ?? 0), scroller.scrollHeight - scroller.clientHeight));
    restore.wheelStart = undefined;
    restore.wheelOffset = undefined;
    restore.wheelFallback = undefined;
    restore.wheelAnchorSettled = false;
    clearRestoreFrame();
    releasePagePadding();
    restoreReading(restore);
  }

  scrollEvents.addEventListener('wheel', event => {
    if (!pageRestore && !destination && wrapper.contains(event.target)) interruptNavigation(event);
  }, { ...options, passive: true });
  wrapper.addEventListener('touchstart', interruptNavigation, { ...options, passive: true });
  reduce.addEventListener('change', () => {
    if (!reduce.matches || !destination) return;
    const target = destination;
    interruptNavigation();
    scroller.scrollTo({ top: anchorPosition(target), behavior: 'instant' });
    updateScroll();
  }, options);

  document.addEventListener('keydown', event => {
    if (!['Alt', 'Control', 'Meta', 'Shift'].includes(event.key)) {
      const tab = event.isTrusted && event.key === 'Tab' && !event.defaultPrevented;
      const keepPosition = tab && handoffRestoreFocus();
      const closeRestoredPanel = event.isTrusted && event.key === 'Escape' &&
        pageRestore?.panelTrigger && pageRestore.panelTrigger === open?.trigger;
      if (!keepPosition && !closeRestoredPanel) cancelRestore();
      clearTabRestore();
      if (tab) {
        nativeAnchor = undefined;
        unsampledScrollInput = true;
      }
      const anchor = fragment(location.hash);
      if (tab && anchor === event.target &&
          (keepPosition || traversedKey && traversedKey === navigation.currentEntry?.key)) {
        tabRestore = { anchor };
        // WebKit can revisit the fragment focus after the Tab default action has painted.
        tabRestoreTimer = setTimeout(clearTabRestore, 65);
      }
      traversedKey = undefined;
    }
    if (event.isTrusted && !event.defaultPrevented && !event.altKey && !event.metaKey && !event.ctrlKey &&
        !event.shiftKey && wrapper.contains(event.target) &&
        !event.target.matches('input, textarea, select, button, [contenteditable]') &&
        ['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) interruptNavigation(event);
    if (open && !event.defaultPrevented && event.key === 'Escape') {
      event.preventDefault();
      closePanel(null, true);
    }
  }, options);
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    const target = fragment(link?.hash);
    if (event.isTrusted && wrapper.contains(link) && (headings.includes(target) || target?.id === 'scroll-top') &&
        (!link.target || link.target === '_self') && !link.hasAttribute('download') &&
        !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      interruptNavigation();
      unsampledScrollInput = false;
      if (!location.hash && hit(link)) focusId = link.id;
      const known = !location.hash || headings.includes(fragment(location.hash)) || location.hash === '#scroll-top';
      linkClick = link.href === location.href ? undefined :
        { from: location.href, to: link.href, event, owned: known && history.state === null };
      if (!reduce.matches) {
        // Late styles can restart the fragment in an inner scrollport even after disposal.
        if (embedded) finishFragmentReveal(link);
        destination = target;
        document.adoptedStyleSheets.push(anchorPaint);
        wrapper.addEventListener('wheel', interruptNavigation, { ...options, passive: false });
      } else if (fragment(location.hash) !== target) nativeAnchor = { target };
      cancelAnimationFrame(clickFrame);
      clickFrame = requestAnimationFrame(() => {
        if (event.defaultPrevented || linkClick?.navigation?.defaultPrevented) {
          endAnchor();
          linkClick = nativeAnchor = undefined;
        } else if (destination && Math.abs(anchorPosition(destination) - scroller.scrollTop) <= 1) endAnchor();
      });
    }
    if (open && !open.panel.contains(event.target) && !open.trigger.contains(event.target)) {
      closePanel(event.target.closest('a[href], button:not(:disabled), input:not(:disabled)'));
    }
  }, options);
  navigation?.addEventListener('navigate', event => {
    if (!event.destination.sameDocument) return;
    if (event.navigationType !== 'traverse' && linkClick?.to !== event.destination.url) {
      historyPair = linkClick = undefined;
      return;
    }
    if (event.navigationType === 'traverse' &&
        (!event.destination.key || !readingEntry(event.destination.key, event.destination.url))) return;
    if (linkClick) linkClick.navigation = event;
    const stoppedAnchor = event.navigationType === 'traverse' && !!destination;
    rememberReading(scroller.scrollTop, stoppedAnchor ? destination : undefined);
    if (event.navigationType !== 'traverse') {
      cancelRestore();
      clearTabRestore();
      traversedKey = undefined;
      return;
    }
    const active = document.activeElement === document.body ? lastFocus : document.activeElement;
    const external = active && (header.contains(active) && !nav.contains(active) && active !== top ||
      !wrapper.contains(active)) ? active : undefined;
    interruptNavigation();
    traversal = { external, stoppedAnchor };
  }, options);
  navigation?.addEventListener('currententrychange', event => {
    if (!event.navigationType) return;
    if (event.navigationType === 'traverse') {
      const entry = traversal && readingEntry();
      traversedKey = entry?.key;
      scheduleRestore(entry, traversal);
    } else focusId = fragment(location.hash)?.id;
    traversal = undefined;
  }, options);
  window.addEventListener('popstate', event => {
    if (!event.isTrusted) return;
    if (destination && '#' + destination.id !== location.hash) interruptNavigation();
    // Only the confirmed fragment pair belongs to this fallback. Leave foreign entries alone.
    if (linkClick?.to === location.href) return;
    const pair = historyPair;
    if (!pair || event.state !== null || history.length !== pair.length ||
        location.href !== (pair.forward ? pair.from : pair.to)) {
      historyPair = undefined;
      return;
    }
    pair.forward = !pair.forward;
    if (!pair.forward) pair.atEnd = Math.abs(scroller.scrollTop - anchorPosition(pair.target)) <= 1;
    // Without a saved entry, overlapping smooth traversals can strand the native root offset.
    if (!embedded && !destination && !nativeAnchor && !pendingRestore &&
        initialBehavior === undefined && getComputedStyle(scroller).scrollBehavior === 'smooth') {
      initialBehavior = scroller.style.scrollBehavior;
      scroller.style.scrollBehavior = 'auto';
      // Commit the computed style before the browser chooses the traversal behavior.
      if (getComputedStyle(scroller).scrollBehavior !== 'auto') return clearRestoreFrame();
      // A compositor delta can arrive after the first frame at the correct endpoint.
      restoreFrame = requestAnimationFrame(() => {
        restoreFrame = requestAnimationFrame(() => {
          clearRestoreFrame();
          if (pair !== historyPair || !pair.forward || !pair.atEnd || location.href !== pair.to) return;
          const y = anchorPosition(pair.target);
          if (Math.abs(scroller.scrollTop - y) > 1) scroller.scrollTo({ top: y, behavior: 'instant' });
        });
      });
    }
  }, options);
  window.addEventListener('hashchange', event => {
    const target = fragment(new URL(event.newURL).hash);
    if (event.isTrusted && target && fragment(location.hash) === target) {
      if (linkClick?.owned && linkClick.to === event.newURL && linkClick.from === event.oldURL &&
          !linkClick.event.defaultPrevented) {
        historyPair = { from: event.oldURL, to: event.newURL, target, forward: true, length: history.length };
      }
      linkClick = undefined;
      // The native scroll notification can be missing before WebKit tears down the scrollport.
      if (nativeAnchor?.target === target) {
        nativeAnchor.y = anchorPosition(target);
        if (Math.abs(scroller.scrollTop - nativeAnchor.y) <= 1) readingY = scroller.scrollTop;
      }
    }
    // Let the next frame cancel any remaining compositor scroll after a stopped anchor.
    if (pendingRestore?.stoppedAnchor) restoreReading(pendingRestore);
    else if (pendingRestore) finishRestore();
    updateScroll();
  }, options);
  window.addEventListener('pageshow', event => {
    // A cold root load already owns a restoration. Restarting it here can overwrite a later
    // scroll in the same frame, before the scrollport even delivers its notification.
    if (!embedded && !event.persisted && initialEntry && pageRestore?.entry === initialEntry) return;
    scheduleRestore(readingEntry(), { initial: true });
  }, options);
  window.addEventListener('resize', () => {
    if (pageRestore && (innerWidth !== pageRestore.width || innerHeight !== pageRestore.height)) clearPageRestore();
  }, options);
  window.addEventListener('pagehide', () => {
    // Viewport teardown can move the offset even if the scrollport dimensions are unchanged.
    const live = unsampledScrollInput && scroller.clientWidth === viewportWidth && scroller.clientHeight === viewportHeight;
    rememberReading(live ? scroller.scrollTop : readingY, destination);
    interruptNavigation();
  }, options);
  document.addEventListener('pointerdown', event => {
    lastFocus = undefined;
    nativeAnchor = undefined;
    const trigger = event.isTrusted && triggers.find(button => button.contains(event.target));
    if (trigger && handoffRestoreFocus()) pageRestore.panelTrigger = trigger;
    else cancelRestore();
    clearTabRestore();
    traversedKey = undefined;
  }, options);
  document.addEventListener('focusin', ({ target, relatedTarget }) => {
    if (nativeAnchor?.y !== undefined && nativeAnchor.target !== target) nativeAnchor = undefined;
    const panelTrigger = pageRestore?.panelTrigger;
    const panelFocus = panelTrigger && (target === panelTrigger ||
      open?.trigger === panelTrigger && open.panel.contains(target));
    if (pageRestore && !panelFocus && (header.contains(target) && !nav.contains(target) && target !== top ||
        !wrapper.contains(target)) && hit(target)) cancelRestore();
    const restoring = pageRestore;
    if (restoring?.target === target && !restoring.keepFocus && relatedTarget?.id === restoring.entry.focusId) {
      queueMicrotask(() => {
        if (pageRestore === restoring && document.activeElement === target && hit(relatedTarget)) {
          relatedTarget.focus({ preventScroll: true });
        }
      });
    }
    if (tabRestore && tabRestore.anchor === relatedTarget) tabRestore.next = target;
    else if (tabRestore?.anchor === target && tabRestore.next === relatedTarget) {
      const handoff = tabRestore;
      queueMicrotask(() => {
        if (tabRestore !== handoff) return;
        clearTabRestore();
        if (document.activeElement === target && hit(relatedTarget)) relatedTarget.focus({ preventScroll: true });
      });
    }
    lastFocus = target;
    if (target.id && (insideContent(target) || !location.hash && nav.contains(target))) focusId = target.id;
    if (open && !open.panel.contains(target) && target !== open.trigger) closePanel();
    if (nav.contains(target)) revealFocus(target);
    else if (insideContent(target) && target.tabIndex >= 0 &&
        target.getBoundingClientRect().top < header.getBoundingClientRect().bottom + 5) {
      // Finish the sticky-bar correction after the browser's own Tab scroll.
      deferFocusReveal(target);
    }
    updateScroll();
  }, options);
  function recoverFragmentOffset(event) {
    const restore = pageRestore;
    if (pendingRestore || restore?.y === undefined || !event.isTrusted ||
        event.target !== (embedded ? scroller : document) ||
        restore.entry.key !== navigation.currentEntry?.key || restore.target !== fragment(location.hash)) return;
    const y = scroller.scrollTop;
    if (restore.wheelStart !== undefined) {
      const offset = y - restore.wheelStart;
      if (offset * restore.wheelDirection > 0) restore.wheelOffset = offset;
      if (event.type === 'scrollend') {
        if (restore.wheelOffset !== undefined) finishRestoreWheel(restore);
        else restore.wheelAnchorSettled = Math.abs(y - restore.wheelStart) <= 1;
      }
      return;
    }
    if (restore.wheelDirection && (y - restore.y) * restore.wheelDirection > 0) {
      restore.y = y;
      clearRestoreFrame();
      releasePagePadding();
      return;
    }
    // An earlier scrollend can acknowledge our write before the native offset arrives.
    if (Math.abs(y - restore.y) <= 1 || Math.abs(y - anchorPosition(restore.target)) > 1) return;
    const active = document.activeElement;
    if (restore.keepFocus && !restore.wheelDirection && insideContent(active)) {
      const bounds = active.getBoundingClientRect();
      const center = bounds.top + bounds.height / 2 + y - restore.y;
      if (center < header.getBoundingClientRect().bottom || center >= viewportBottom()) return clearPageRestore();
    }
    restoreReading(restore);
  }

  scrollEvents.addEventListener('scroll', event => {
    recoverFragmentOffset(event);
    readingY = scroller.scrollTop;
    unsampledScrollInput = false;
    updateScroll();
  }, { ...options, passive: true });
  scrollEvents.addEventListener('scrollend', event => {
    if (!event.isTrusted || event.target !== (embedded ? scroller : document)) return;
    const y = scroller.scrollTop;
    if (destination && Math.abs(anchorPosition(destination) - y) <= 1) endAnchor();
    if (nativeAnchor?.y !== undefined && Math.abs(y - nativeAnchor.y) > 1) nativeAnchor = undefined;
    if (pageRestore?.padding !== undefined && Math.abs(y - pageRestore.y) <= 1) releasePagePadding();
    recoverFragmentOffset(event);
  }, options);
  table.addEventListener('scroll', updateFade, { ...options, passive: true });
  // WebKit 27.2 may leave this focused region at the start on ArrowRight. Keep both directions local.
  table.addEventListener('keydown', event => {
    if (event.target !== table || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        table.scrollWidth <= table.clientWidth ||
        !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    table.scrollBy({ left: (event.key === 'ArrowRight' ? 1 : -1) * table.clientWidth / 4, behavior: 'instant' });
  }, options);
  const sizes = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = scroller;
    const bottom = header.getBoundingClientRect().bottom;
    if (clientWidth !== viewportWidth || clientHeight !== viewportHeight || bottom !== barBottom) {
      alignNativeFragment();
      const active = document.activeElement;
      if (nav.contains(active)) revealFocus(active);
      // Let the browser finish scroll anchoring before correcting content focus.
      if (active === visibleContentFocus) deferFocusReveal(active);
      viewportWidth = clientWidth;
      viewportHeight = clientHeight;
      barBottom = bottom;
    }
    updateScroll();
    updateFade();
  });
  for (const element of [header, wrapper.querySelector('main'), ...headings.map(heading => heading.parentElement),
    scroller, table, table.querySelector('table')]) sizes.observe(element);
  if (initialEntry) scheduleRestore(initialEntry, { initial: true });
  // Before the container stylesheet loads, scrollIntoView would move the outer page.
  else if (embedded && location.hash && scroller.scrollTop === 0 && getComputedStyle(scroller).overflowY === 'auto') {
    const initial = document.getElementById(location.hash.slice(1));
    if (initial && wrapper.contains(initial)) {
      initial.scrollIntoView({ block: 'start', behavior: 'instant' });
      if (document.activeElement === document.body) initial.focus({ preventScroll: true });
    }
  }
  updateScroll();
  updateFade();
  const settleReveal = bindReveal(wrapper, embedded ? wrapper : null, header, reduce);
  return () => {
    if (listeners.signal.aborted) return;
    cancelAnimationFrame(clickFrame);
    const y = scroller.scrollTop;
    if (destination && Math.abs(anchorPosition(destination) - y) <= 1) endAnchor();
    interruptNavigation();
    settleReveal?.();
    closePanel();
    triggers.forEach(trigger => { trigger.hidden = true; });
    top.hidden = true;
    listeners.abort();
    sizes.disconnect();
  };
}
