// Tight Surface class check.  node tools/class_check.mjs   (exit 1 on a collision)
//
// In a Kumo project bundle.css sits next to Tailwind (kumo.md). A bundle.css class that is also a
// Tailwind utility breaks both ways: Kumo's own markup carries the utility (v2.6.0's StatusRing
// `.ring` gave Kumo's segmented Tabs, whose wrapper has Tailwind's `ring`, a 15px width), and
// Tailwind compiles the utility for our markup too. So every class selector in bundle.css is
// asked against Tailwind's own class list (tailwindcss, pinned to the version kumo.md uses).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { __unstable__loadDesignSystem } from "tailwindcss";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TW = path.dirname(createRequire(import.meta.url).resolve("tailwindcss/package.json"));
// Same name, same declarations in Tailwind: harmless where both load.
const SAME = { "sr-only": "visually hidden, as in Tailwind", fixed: "only as .totop.fixed, position: fixed like Tailwind" };

const css = fs.readFileSync(path.join(ROOT, "design-system/components/bundle.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const classes = new Set();
for (const [, sel] of css.matchAll(/([^{}]+)\{/g)) {
  if (sel.trim().startsWith("@")) continue;
  for (const [, c] of sel.matchAll(/\.([A-Za-z_][\w-]*)/g)) classes.add(c);
}
const ds = await __unstable__loadDesignSystem(fs.readFileSync(path.join(TW, "index.css"), "utf8"), { base: TW });
const names = [...classes].sort();
const hits = names.filter((c, i) => ds.candidatesToCss(names)[i] && !(c in SAME));
console.log(`bundle.css: ${names.length} classes · Tailwind utilities among them: ${hits.length ? hits.join(", ") : "none"}`);
if (hits.length) {
  console.log("rename these classes: Kumo's markup uses Tailwind utilities, and Tailwind compiles them for ours");
  process.exit(1);
}
