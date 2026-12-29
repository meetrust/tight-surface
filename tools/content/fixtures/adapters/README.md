# Content Contract reference adapters

Each reference displays the same run filters, report links, long identifiers and horizontally scrollable table. The fixture manifest pins the same outcome for each case at 320px and 1440px.

| Reference | Components |
| --- | --- |
| Native | HTML form labels, inputs, anchors and table with a JavaScript theme selector |
| Kumo | React with Kumo `Input`, `LinkButton` and `Table`, compiled with Tight Surface’s Kumo stylesheet |
| Base UI | React with Base UI `Field.Root`, `Field.Label` and `Field.Control`, and native anchors and table |

Use the nested lockfile to build the adapters from this directory. Vite writes local production assets into `dist/`.

```sh
npm ci
npm run build
```

Serve `dist/` over a local HTTP server or pass the manifest to the Content Contract fixture runner. `?theme=day` applies `data-theme="day"` and the Day tokens. The default is Night. The pages also set Kumo’s `data-mode`; the browser’s system preference remains independently controllable.

The manifest compares a visible and visually clipped label, resolving and missing links, legal wrapping and clipping, and access to the table’s terminal cell. It scopes rules to the existing semantic field, anchor, paragraph or scroll region by CSS selector. Both framework builds derive their markup from the frameworks’ public component APIs.

The optional measurement probe runs both browser engines with the opposite system preference for each authored theme. For the narrow Day sample, Playwright moves the pointer over the scroll region and sends a wheel event. The probe records browser-generated accessibility names, text and label geometry, computed colors, and trusted input deltas with the terminal cell position before and after the wheel.

```sh
python -m pip install -r ../../../surface/requirements.txt
python -m playwright install chromium webkit
python capture-adapters.py dist /path/to/evidence
```
