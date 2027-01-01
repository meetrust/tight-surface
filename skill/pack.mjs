// Build from a fresh staging directory for each version after tools/check-and-pack.sh checks.
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import index from "./contracts.json" with { type: "json" };
import surface from "../tools/surface/manifest.json" with { type: "json" };
import fixtures from "../tools/surface/fixtures.json" with { type: "json" };

const version = process.argv[2];
const tag = version === "3.0.0-rc.1" ? "rc" : version === "3.0.0" ? "latest" : null;
if (!tag && !/^0\.0\.0-local\.[1-9]\d*$/.test(version)) throw new Error("Expected 3.0.0-rc.1, 3.0.0 or 0.0.0-local.N");
const bin = tag ? "tight-surface" : "tight-surface-ui-local";
const install = tag === "latest"
  ? "使用 Node.js 22.12 及以上版本。3.0.0 在 npm 发布后，从项目根目录运行 `npx --yes @meetrust/tight-surface@3.0.0` 安装或从未修改的 RC 升级。确认 latest 指向稳定版后，也可运行 `npx --yes @meetrust/tight-surface`。"
  : `${tag ? "Codex 预发布候选" : "本地试验版"}。从项目根运行 \`npx --offline --yes --package="$TGZ" ${bin}\` 安装或升级，TGZ 指向本地包的绝对路径。`;

const root = join(import.meta.dirname, "..");
const source = readFileSync(join(root, "skill/SKILL.md"), "utf8");
const shared = source.match(/<!-- local:start -->\n([\s\S]+?)<!-- local:end -->/);
if (!shared) throw new Error("Missing local section in skill/SKILL.md");
const files = [
  "LICENSE", "LICENSE-DOCS.md", "design-system/README.md", "design-system/day-theme.md",
  "design-system/tokens.css", "design-system/tokens.json", "design-system/qa.md", "design-system/data-viz.md",
  "design-system/components/StatTile/README.md", "design-system/components/StatTile/preview.html",
  index.contracts.Surface.entry, "tools/surface_engine.py", "tools/surface/requirements.txt",
  "tools/surface/engine.js",
];

const dir = mkdtempSync(join(tmpdir(), "tight-surface-"));
try {
  // Keep the tarball identical across private workspaces and hosted runners.
  process.umask(0o022);
  const skill = join(dir, "skill");
  for (const file of files) {
    const dest = join(skill, file);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(root, file), dest);
    chmodSync(dest, 0o644);
  }
  const guide = readFileSync(join(root, "tools/surface/README.md"), "utf8");
  const rules = guide.match(/## 选项[\s\S]+?(?=`normalize\(result\)`)/);
  const limits = guide.match(/## 限制[\s\S]+$/);
  const example = fixtures.cases.find(c => c.id === "p2-independent-at-floor");
  if (!rules || !limits || !example) throw new Error("Missing Surface rules or example");
  const dirSurface = join(skill, "tools/surface");
  const requirements = join(dirSurface, "requirements.txt");
  writeFileSync(requirements, readFileSync(requirements, "utf8").split("# Markdown parser")[0]);
  writeFileSync(join(dirSurface, "README.md"), "# 相邻表面契约节选\n\n" + rules[0] + limits[0]);
  writeFileSync(join(dirSurface, "fixtures.json"), JSON.stringify({ styles: { base: fixtures.styles.base }, cases: [example] }, null, 2) + "\n");
  const manifest = { ...surface, files: { "engine.js": surface.files["engine.js"] } };
  writeFileSync(join(dirSurface, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  const versions = Object.fromEntries(Object.entries(index.versions).filter(([file]) => files.includes(file) || file === "tools/surface/manifest.json"));
  const Surface = { ...index.contracts.Surface, example: "tools/surface/fixtures.json" };
  writeFileSync(join(skill, "contracts.json"), JSON.stringify({ version, versions, contracts: { Surface } }, null, 2) + "\n");
  writeFileSync(join(skill, "SKILL.md"), `---
name: tight-surface-ui
description: 用原生 HTML 和 CSS 创建或审阅摘要页、数据概览和中文周报。按 Tight Surface 布局，检查并修复相邻面板的间距。
---

# Tight Surface UI · ${version}

${install}
安装后在项目中新开 Codex 任务，核对 \`.agents/skills/tight-surface-ui/contracts.json\` 中的版本。外来目录或本地修改会阻止替换。请保留安装目录原样，页面放在项目中。
${tag === "rc" ? "试用公开原包请核对 rc 标签和完整性，固定用 `npx --yes @meetrust/tight-surface@3.0.0-rc.1`。本地修订请使用本次 TGZ，不能按相同版本号认定内容相同。" : ""}
只随包提供原生摘要页指南、StatTile 结构片段与 Surface 页面检查。Content、Control、Interaction（含 Motion）和 README 检查需在完整同版源码仓运行。
按[本版索引](contracts.json)使用原生页面规范和 Surface 检查。下文链接与检查命令相对此目录，PAGE 用绝对路径。记录实际版本、视口、诊断和复验结果。

说明与规则节选并改编自 © 2026 meetrust 的 [Tight Surface](https://github.com/meetrust/tight-surface)，见[文档许可](LICENSE-DOCS.md)和[代码许可](LICENSE)。

${shared[1].replaceAll("](../", "](")}`);
  copyFileSync(join(import.meta.dirname, "install.mjs"), join(dir, "install.mjs"));
  chmodSync(join(dir, "install.mjs"), 0o755);
  const pkg = {
    name: tag ? "@meetrust/tight-surface" : bin, version, private: !tag,
    bin: { [bin]: "install.mjs" }, engines: { node: ">=22.12" }, license: "(MIT AND CC-BY-4.0)",
  };
  if (tag) pkg.publishConfig = { registry: "https://registry.npmjs.org/", access: "public", tag };
  writeFileSync(join(dir, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
  execFileSync("npm", ["pack", "--offline", "--ignore-scripts", "--json", dir], { stdio: "inherit" });
} finally {
  rmSync(dir, { recursive: true });
}
