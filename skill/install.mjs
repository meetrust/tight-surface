#!/usr/bin/env node
import { hash } from "node:crypto";
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const parent = ".agents/skills";
const target = join(parent, "tight-surface-ui");
const marker = ".tight-surface-local";

// An upgrade replaces the whole skill. Preserve foreign directories and local edits.
function fingerprint(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    const name = relative(dir, path);
    if (name === marker) continue;
    if (entry.isDirectory()) files.push(name + "/");
    else if (entry.isFile()) files.push(name + ":" + hash("sha256", readFileSync(path)));
    else throw new Error(`Unexpected file: ${path}`);
  }
  return hash("sha256", JSON.stringify(files.sort()));
}

for (const dir of [".agents", parent]) {
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) mkdirSync(dir);
  else if (!stat.isDirectory()) throw new Error(`Expected a project directory: ${dir}`);
}
const old = lstatSync(target, { throwIfNoEntry: false });
const stamp = join(target, marker);
if (old && (!old.isDirectory() || !lstatSync(stamp, { throwIfNoEntry: false })?.isFile()
    || readFileSync(stamp, "utf8") !== fingerprint(target))) {
  throw new Error(`Existing or modified skill, left untouched: ${target}`);
}

const tmp = mkdtempSync(".agents/.tight-surface-");
const next = join(tmp, "next");
const previous = join(tmp, "previous");
let restore = false;
try {
  cpSync(join(import.meta.dirname, "skill"), next, { recursive: true });
  writeFileSync(join(next, marker), fingerprint(next));
  if (old) {
    renameSync(target, previous);
    restore = true;
  }
  renameSync(next, target);
  restore = false;
} finally {
  if (restore) renameSync(previous, target);
  rmSync(tmp, { recursive: true });
}
const { version } = JSON.parse(readFileSync(join(target, "contracts.json"), "utf8"));
console.log(`Installed ${target}/SKILL.md (${version})`);
