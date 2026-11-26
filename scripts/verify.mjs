#!/usr/bin/env node
// Checks every plugin in plugins/ the way Ravelon will, plus this
// repository's own rules, and that each built plugin equals a fresh build.
//
//   node scripts/verify.mjs [--no-build]
//
// Exits 1 and lists every problem when anything is wrong.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pluginFolders, readMeta } from "./lib/catalog.mjs";
import { readTree } from "./lib/files.mjs";
import { MANIFEST_FILE, OFFICIAL_PREFIX, PAGE_ICONS, parseManifest } from "./lib/manifest.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const ENGINE_RANGE = ">=0.16.0";
export const AUTHOR = "Ravelon";

/** Problems of one plugin folder against Ravelon's rules and this repository's. */
export function checkPlugin(dir, folder, meta) {
  const problems = [];
  const dotEntries = [];
  let files;
  try {
    files = readTree(dir, { dotEntries });
  } catch (error) {
    return [`${folder}: ${error.message}`];
  }
  for (const entry of dotEntries) problems.push(`${folder}: ${entry} starts with a dot; Ravelon would not install it`);
  const manifestBytes = files.get(MANIFEST_FILE);
  if (!manifestBytes) return [...problems, `${folder}: no ${MANIFEST_FILE}`];
  let manifest;
  try {
    manifest = parseManifest(manifestBytes, files);
  } catch (error) {
    return [...problems, `${folder}: ${error.message}`];
  }
  const say = (text) => problems.push(`${folder}: ${text}`);
  if (manifest.id !== folder) say(`the folder must be named after the id ${manifest.id}`);
  if (!manifest.id.startsWith(OFFICIAL_PREFIX)) say(`the id must start with ${OFFICIAL_PREFIX}`);
  if (manifest.engines.ravelon !== ENGINE_RANGE) say(`engines.ravelon must be "${ENGINE_RANGE}"`);
  if (manifest.author !== AUTHOR) say(`author must be "${AUTHOR}"`);
  if (meta && !meta[manifest.id]) say("catalog-meta.json has no entry for it");
  for (const page of manifest.contributes.pages) {
    if (!PAGE_ICONS.includes(page.requestedIcon)) say(`page "${page.id}" icon "${page.requestedIcon}" is not in the host icon set`);
  }
  const locales = manifest.contributes.locales;
  if (locales) {
    for (const lang of ["en", "de"]) if (!locales.available.includes(lang)) say(`locales must include ${lang}`);
    for (const lang of locales.available) {
      const bytes = files.get(`locales/${lang}.json`);
      if (!bytes) {
        say(`locales/${lang}.json is missing`);
        continue;
      }
      try {
        const catalog = JSON.parse(bytes.toString("utf8"));
        if (!catalog || typeof catalog !== "object" || Object.values(catalog).some((value) => typeof value !== "string")) {
          say(`locales/${lang}.json must map keys to strings`);
        }
      } catch {
        say(`locales/${lang}.json is not JSON`);
      }
    }
  }
  for (const [path, content] of files) {
    if (path.endsWith(".map")) say(`${path}: no source maps in a plugin`);
    if (/\.(js|css)$/.test(path) && /[#@]\s*sourceMappingURL=/.test(content.toString("utf8"))) say(`${path}: remove the sourceMappingURL`);
    if (/\.(html?|css)$/.test(path)) {
      const text = content.toString("utf8");
      if (/(?:src|href)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(text) || /url\(\s*["']?\s*(?:https?:)?\/\//i.test(text)) {
        say(`${path}: loads something from the network; plugins use their own files only`);
      }
    }
  }
  return problems;
}

/** Differences between two plugin folders, by path. */
export function compareTrees(expectedDir, actualDir, label) {
  const problems = [];
  let expected;
  let actual;
  try {
    expected = readTree(expectedDir);
    actual = existsSync(actualDir) ? readTree(actualDir) : new Map();
  } catch (error) {
    return [`${label}: ${error.message}`];
  }
  for (const [path, content] of expected) {
    const other = actual.get(path);
    if (!other) problems.push(`${label}: ${path} is missing; run npm run build and commit plugins/`);
    else if (!other.equals(content)) problems.push(`${label}: ${path} differs from a fresh build; run npm run build and commit plugins/`);
  }
  for (const path of actual.keys()) {
    if (!expected.has(path)) problems.push(`${label}: ${path} is not part of a fresh build`);
  }
  return problems;
}

export async function main(args = process.argv.slice(2)) {
  const problems = [];
  let meta = null;
  try {
    meta = readMeta(ROOT);
  } catch (error) {
    problems.push(error.message);
  }
  const folders = pluginFolders(ROOT);
  for (const folder of folders) problems.push(...checkPlugin(join(ROOT, "plugins", folder), folder, meta));
  if (meta) {
    for (const id of Object.keys(meta)) if (!folders.includes(id)) problems.push(`catalog-meta.json lists ${id}, which is not in plugins/`);
  }
  const { sources, buildPlugin } = await import("./build.mjs");
  for (const source of sources(ROOT)) {
    if (!folders.includes(source.id)) problems.push(`src/${source.name} builds ${source.id}, which is not in plugins/; run npm run build`);
  }
  if (!args.includes("--no-build")) {
    const out = mkdtempSync(join(tmpdir(), "ravelon-plugins-verify-"));
    try {
      for (const source of sources(ROOT)) {
        await buildPlugin(source, out, ROOT);
        problems.push(...compareTrees(join(out, source.id), join(ROOT, "plugins", source.id), `plugins/${source.id}`));
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }
  if (problems.length) {
    for (const problem of problems) console.error(`✗ ${problem}`);
    process.exit(1);
  }
  const ids = folders.map((folder) => JSON.parse(readFileSync(join(ROOT, "plugins", folder, MANIFEST_FILE), "utf8")).id);
  console.log(`✓ ${ids.length} plugins valid${args.includes("--no-build") ? "" : " and equal to a fresh build"}: ${ids.join(", ")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
