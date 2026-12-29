// Independent expectations for the runner and its four scenario factories.
// Keep names explicit, including handlers with no screenshot or axe checkpoint.
const contracts = new Map();
const labels = text => text ? text.split(' ') : [];
function define(names, screenshots, records, { axe, aria, snapshots } = {}) {
  for (const name of labels(names)) {
    if (contracts.has(name)) throw new Error('Duplicate checkpoint contract: ' + name);
    contracts.set(name, { screenshots: labels(screenshots), axe: labels(axe), aria: labels(aria),
      snapshots: labels(snapshots), required: ['final', ...labels(records)] });
  }
}

const revealAudit = { axe: 'ir10-reading', snapshots: 'revealAX' };
define('reveal-natural', 'terminal', 'reveal.terminal action', revealAudit);
define('reveal-leave', 'returned', 'reveal.returned action', revealAudit);
define('reveal-occluded', 'returned', 'reveal.returned action');
define('reveal-reduce', 'reduced-terminal terminal returned', 'reveal.returned action');
define('reveal-skip-root reveal-skip-container reveal-below-fold', 'static first-visible', 'reveal.initial action');
define('reveal-early-wheel-root reveal-early-wheel-container reveal-early-reduce reveal-early-reduce-toggle',
  'after-adapter static', 'reveal.afterEntry action');
define('reveal-initial-reduce reveal-observer-missing reveal-no-script reveal-script-failure', 'static', 'reveal.initial action');
define('reveal-pending-resize', 'static', 'reveal.invalidated action');
define('reveal-golden', 'golden-initial golden-midpoint golden-end', 'reveal.end action');

define('pr06-alternate-trigger pr06-alternate-trigger-motion', 'next-tab', 'steps.next-tab steps.escape steps.external-link');
define('drawer-motion', 'entered', 'steps.entering steps.entered steps.exiting steps.exited');
define('drawer-interrupted', '', 'steps.reentered steps.escape');
define('drawer-reduced', '', 'steps.reduce-entry steps.reduce-exit steps.resume-closed');
define('drawer-golden', ['enter', 'exit'].flatMap(phase => [0, 175, 350].map(t => 'golden-' + phase + '-' + t)).join(' '),
  'steps.enter350 steps.exit350');
define('drawer-fixed', 'fixed', 'steps.fixed steps.navigate', { axe: 'fixed', snapshots: 'accessibility.fixed accessibility.closed' });
define('drawer-modal drawer-modal-container', 'modal', 'steps.modal steps.navigate',
  { axe: 'modal', snapshots: 'accessibility.modal accessibility.closed' });
define('drawer-resize-root drawer-resize-container', 'width-1025 width-1024', 'steps.1025-1 steps.1024-2 steps.final');
define('drawer-touch', 'touch', 'steps.tap-navigate', { axe: 'modal-touch', snapshots: 'accessibility.modal' });
define('drawer-escape-trigger drawer-escape-fallback', 'recovered-focus', 'steps.escaped');
define('drawer-forced', 'forced', 'steps.returned');

for (const width of [1440, 390, 320]) {
  define(`context-${width}-night context-${width}-day`, 'hover touch-details',
    'steps.keyboard-unpin steps.axe-pinned', { axe: 'initial mouse-preview keyboard-preview pinned', snapshots: 'roleSnapshot' });
  define(`chart-${width}-night chart-${width}-day`, 'selected empty', 'steps.rapid-toggle-terminal steps.axe-empty',
    { axe: 'initial selected empty', snapshots: 'accessibility.initial accessibility.selected accessibility.empty' });
  define('chart-static-' + width, 'static', 'steps.static-table', { snapshots: 'accessibility.static' });
}
define('context-desktop-night context-desktop-day', 'desktop-pinned', 'steps.desktop-details');
define('context-static-1440 context-static-320', 'no-script', 'steps.static-details');
define('context-forced-night context-forced-day', 'forced-focus forced-pinned', 'steps.forced-pinned');
define('context-legacy-night context-legacy-day', 'foreign-object-initial foreign-object-focused foreign-object-unsafe-control',
  'legacy.cycles legacy.unsafeControl');
define('chart-forced-night chart-forced-day', 'forced-selected', 'steps.axe-forced-selected', { axe: 'forced-selected' });

define('scroll-motion', 'returned', 'motion.interrupted returned motion.afterHistoryReduce');
define('scroll-reduced', 'anchor', 'steps.anchor steps.bottom steps.history steps.boundary steps.threshold');
define('scroll-touch', 'bottom resized', 'bottom resized containerDeepLink');
define('scroll-horizontal', '', 'horizontal', { axe: 'reading' });
define('panel-night panel-day', 'open keyboard-recovery', 'recovery.afterWheel manualPanel.baseContrast',
  { aria: 'panel', axe: 'nonmodal-open' });
define('scroll-forced', 'forced-panel', 'panel returned');
for (const scope of ['root', 'container']) {
  define('pr04-resize-' + scope, 'nav-320 heading-320', 'steps.nav steps.headingAfter steps.next');
  define(`a18-05-no-navigation-${scope} a18-05-no-storage-${scope}`, '',
    'steps.anchor steps.next steps.forward steps.reloaded beforeReloadEvents sectionSamples.anchor.frames sectionSamples.forward.frames sectionSamples.reloaded.frames');
  define('a18-07-short-resize-' + scope, 'short-heading', 'steps.resized steps.afterWheelResize steps.handoffResize');
  define('pr05-history-' + scope, 'history-back', 'steps.back steps.backTab steps.forward steps.forwardTab steps.restored');
  define('pr05-reload-' + scope, 'forward-tab', 'steps.reloaded steps.back steps.backTab steps.forward steps.forwardTab steps.adjustedReload');
  define('pr05-pending-reload-' + scope, '', 'steps.reloaded steps.back steps.backTab steps.forward steps.forwardTab steps.interruptedReload');
  define('pr05-stale-sample-' + scope, '', 'steps.reloaded steps.next');
  define(`pr05-late-scroll-${scope} pr05-late-focus-${scope}`, '', 'steps.settled steps.next steps.userReload');
}
define('pr01-hover-focus pr01-hover-focus-flipped', '', 'confirmed switched');
define('pr02-held-sibling pr02-held-sibling-flipped', '', 'early expired');
define('pr01-mouse-ownership pr01-keyboard-trigger', '', 'before held');
define('pr03-touch-cancel pr03-touch-cancel-disabled', '', 'gestures returns');
define('mouse-right mouse-flipped', 'submenu', 'geometry rapidSwitch', { aria: 'openMenu', axe: 'open-menu' });
define('keyboard-menu', '', 'chartEntry', { aria: 'afterSwitch' });
define('disclosure-night disclosure-day', 'disclosure', 'moreKeyboard', { aria: 'visibleActions', axe: 'visible-actions' });
define('mobile-touch', 'touch-actions', 'moreTouch');
define('mixed-touch', 'touch-actions', 'sameRow moreTouch');
define('disabled', '', 'geometry');
define('motion', 'motion-0 motion-0.5 motion-1', 'frames afterPreferenceChange naturalEnd');
define('forced', 'forced-focus', 'focusOutline');

export function checkpointPlan(expected) {
  return Object.fromEntries(expected.map(id => {
    const [engine, , ...parts] = id.split('-');
    const name = parts.join('-');
    const contract = contracts.get(name);
    if (!contract) throw new Error('Missing checkpoint contract: ' + id);
    const engineAX = engine === 'chromium' && name.startsWith('drawer-')
      ? contract.snapshots.map(path => path + 'EngineAX') : [];
    const errors = name === 'reveal-script-failure' ? ['Error: IR-10 fixture script failure'] : [];
    return [id, { ...contract, engineAX, errors, completion: id, onFailure: ['failure'] }];
  }));
}
