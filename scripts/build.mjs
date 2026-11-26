#!/usr/bin/env node
// Builds every plugin source under src/<name>/ into plugins/<id>/.
//
//   node scripts/build.mjs [--out <dir>] [name …]
//
// A source folder has a package.json with `"ravelonPlugin": { "id": … }`,
// its code in src/ (entry src/main.tsx) and the files copied as they are in
// static/ (the manifest, locales, images). The HTML entries the manifest
// names (pages, panes, panels) are written here from one template. The
// previous output folder is replaced, so plugins/<id>/ is exactly a build.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { readTree } from "./lib/files.mjs";
import { MANIFEST_FILE, parseManifest } from "./lib/manifest.mjs";
import { pluginViteConfig } from "./lib/vite.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The built plugins' sources: `{ name, dir, id }`. */
export function sources(root = ROOT) {
  const dir = join(root, "src");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, "package.json")))
    .map((entry) => {
      const pkg = JSON.parse(readFileSync(join(dir, entry.name, "package.json"), "utf8"));
      const id = pkg.ravelonPlugin?.id;
      if (typeof id !== "string") throw new Error(`src/${entry.name}/package.json has no ravelonPlugin.id`);
      return { name: entry.name, dir: join(dir, entry.name), id };
    })
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The HTML of one frame. Ravelon puts its lockdown and bridge scripts at the
 * top of <head>; the inline script right after them keeps the `init` event
 * (and early `params`/`locale`) until app.js, deferred, subscribes.
 */
export function frameHtml({ title, surface, surfaceId, early }) {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<script>${early}</script>`,
    '<link rel="stylesheet" href="app.css">',
    '<script src="app.js" defer></script>',
    "</head>",
    `<body data-surface="${surface}" data-surface-id="${escapeHtml(surfaceId)}"><div id="root"></div></body>`,
    "</html>",
    "",
  ].join("\n");
}

export function earlyScript(root = ROOT) {
  return readFileSync(join(root, "packages/sdk/early-capture.js"), "utf8")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .map((line) => line.trim())
    .join("");
}

/** Builds one source into `<outRoot>/<id>/`, replacing what was there. */
export async function buildPlugin(source, outRoot, root = ROOT) {
  const target = join(outRoot, source.id);
  const staging = join(outRoot, `.${source.id}.building`);
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  await build(pluginViteConfig(source.dir, { outDir: staging }));
  cpSync(join(source.dir, "static"), staging, { recursive: true });
  const manifestBytes = readFileSync(join(staging, MANIFEST_FILE));
  const declared = JSON.parse(manifestBytes.toString("utf8"));
  const early = earlyScript(root);
  const frames = [
    ...(declared.contributes?.pages ?? []).map((item) => ({ ...item, surface: "page" })),
    ...(declared.contributes?.panes ?? []).map((item) => ({ ...item, surface: "pane" })),
    ...(declared.contributes?.panels ?? []).map((item) => ({ ...item, surface: "panel" })),
  ];
  for (const frame of frames) {
    const path = join(staging, frame.entry);
    if (existsSync(path)) throw new Error(`${source.id}: ${frame.entry} is generated; remove it from static/`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, frameHtml({ title: frame.title, surface: frame.surface, surfaceId: frame.id, early }));
  }
  // The result must be a valid plugin before it replaces the old one.
  const files = readTree(staging);
  parseManifest(files.get(MANIFEST_FILE), files);
  rmSync(target, { recursive: true, force: true });
  renameSync(staging, target);
  return target;
}

export async function main(args = process.argv.slice(2)) {
  const at = args.indexOf("--out");
  const outRoot = resolve(ROOT, at >= 0 ? args[at + 1] : "plugins");
  const names = args.filter((arg, index) => !arg.startsWith("--") && args[index - 1] !== "--out");
  const chosen = sources().filter((source) => !names.length || names.includes(source.name) || names.includes(source.id));
  mkdirSync(outRoot, { recursive: true });
  for (const source of chosen) {
    const target = await buildPlugin(source, outRoot);
    console.log(`built ${source.id} → ${target}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
