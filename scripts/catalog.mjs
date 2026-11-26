#!/usr/bin/env node
// Writes catalog/index.json: every plugin under plugins/ with its files,
// their SHA-256 and the plugin's fingerprint, for the commit given.
//
//   node scripts/catalog.mjs --commit <40-hex sha> [--out catalog/index.json] [--generated-at 2026-11-26T12:00:00Z]
//
// Without --commit it uses `git rev-parse HEAD`. Run scripts/verify.mjs first.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCatalog, serializeCatalog } from "./lib/catalog.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function option(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

export function main(args = process.argv.slice(2)) {
  const commit = option(args, "--commit") ?? execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const out = resolve(ROOT, option(args, "--out") ?? "catalog/index.json");
  const generatedAt = option(args, "--generated-at");
  const catalog = buildCatalog(ROOT, { commit, ...(generatedAt ? { generatedAt } : {}) });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, serializeCatalog(catalog));
  for (const plugin of catalog.plugins) console.log(`${plugin.id} ${plugin.version} ${plugin.fingerprint}`);
  console.log(`wrote ${out} (${catalog.plugins.length} plugins, commit ${commit})`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
