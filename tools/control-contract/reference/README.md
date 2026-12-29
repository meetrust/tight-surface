# Control Contract reference adapters

Build the Native HTML, React + Kumo and React + Base UI reference pages using Node 22.12 or later.

```sh
npm ci --prefix tools/control-contract/reference
npm run build --prefix tools/control-contract/reference
```

The Control runner serves the built routes at `/references/native.html`, `/references/kumo.html` and `/references/base-ui.html`. All three pages expose `data-fixture-ready` on the document root when controls are available. `?theme=day` and `?theme=night` load Tight Surface product tokens. `?layout=separated` exercises a synthetic gutter layout. The default grid changes columns between 459 and 460 CSS px. Coarse-pointer CSS increases the applicable fixture surfaces. The runner records the actual capabilities of each browser context.

Fixtures expose the operative identity through `data-control`, with separate `data-control-shell`, `data-control-content`, `data-control-icon` and `data-control-arrow` attributes where applicable. Form participation in React libraries may have a separate hidden input. Select the operative node for control geometry, hit and semantic observations. The React references include a native Select with an independent decorative arrow case and a distinct widget-library Select trigger. Chromium and Playwright WebKit can observe the native Select's page-level input events and selected value in the covered cases. The native system menu itself sits outside the DOM observation.

The fixtures demonstrate representative current states and evidence across component implementations. Screen-reader and voice-control sessions, mobile hardware, application WebViews and full interaction sequences have individual evidence boundaries in the candidate specification.

The action toolbar declares `data-density="regular"` by default (36 CSS px for Apply, Filter help and Archived). The explicit `?density=compact` toolbar variant declares 26 CSS px. Coarse-pointer CSS increases the controls' minimum target size. The adapter regression plan measures the three toolbar controls at both densities in Day and Night on both engines.

The reference-authored arrows and help icon use Lucide 1.71.0. Native uses the design-system sprite symbols and React uses `lucide-react`. The unmodified Kumo widgets still provide their bundled icons, including the Select trigger and option indicator. Kumo 2.18.1 supplies these through its component implementation. The design system allows Phosphor icons only inside unmodified Kumo widgets. In this reference fixture, the exception applies only to the trigger icon and the selected-option indicator supplied by the unmodified Kumo 2.18.1 Select. Use Lucide for icons added by the page. Do not import Phosphor directly.
