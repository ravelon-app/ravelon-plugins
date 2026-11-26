// The signed catalog's content (`catalog/index.json`), as Ravelon reads it
// (`src-tauri/src/plugins/catalog.rs` in ravelon-app). Unknown fields are
// an error on Ravelon's side, so this writes exactly the documented ones.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { comparePaths, fingerprint, readTree, sha256Hex } from "./files.mjs";
import { MANIFEST_FILE, OFFICIAL_PREFIX, parseManifest } from "./manifest.mjs";

export const CATALOG_VERSION = 1;
export const REPOSITORY = "https://github.com/ravelon-app/ravelon-plugins";
export const MAX_PLUGINS = 200;
export const MAX_CATALOG_BYTES = 2 * 1024 * 1024;
const CATEGORY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** `2026-11-26T12:00:00Z`: UTC, whole seconds. */
export function timestamp(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** The catalog metadata that is not in a manifest (`catalog-meta.json`). */
export function readMeta(root) {
  const path = join(root, "catalog-meta.json");
  const meta = JSON.parse(readFileSync(path, "utf8"));
  for (const [id, entry] of Object.entries(meta)) {
    const keys = Object.keys(entry);
    if (keys.some((key) => key !== "categories" && key !== "homepage")) throw new Error(`catalog-meta.json: ${id} has an unknown field`);
    if (!Array.isArray(entry.categories) || !entry.categories.length || entry.categories.some((c) => !CATEGORY.test(c))) {
      throw new Error(`catalog-meta.json: ${id} needs categories like "game-servers"`);
    }
    if (entry.homepage !== undefined && !String(entry.homepage).startsWith(`${REPOSITORY}/`)) {
      throw new Error(`catalog-meta.json: ${id} homepage must be in ${REPOSITORY}`);
    }
  }
  return meta;
}

/** The plugin folders under `plugins/`, by id. */
export function pluginFolders(root) {
  const dir = join(root, "plugins");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort(comparePaths);
}

/** One catalog entry for the plugin in `plugins/<folder>`. */
export function catalogEntry(root, folder, meta) {
  const files = readTree(join(root, "plugins", folder));
  const manifestBytes = files.get(MANIFEST_FILE);
  if (!manifestBytes) throw new Error(`plugins/${folder}: no ${MANIFEST_FILE}`);
  const manifest = parseManifest(manifestBytes, files);
  if (manifest.id !== folder) throw new Error(`plugins/${folder}: the folder must be named after the id ${manifest.id}`);
  if (!manifest.id.startsWith(OFFICIAL_PREFIX)) throw new Error(`plugins/${folder}: ids in this repository start with ${OFFICIAL_PREFIX}`);
  const extra = meta[manifest.id];
  if (!extra) throw new Error(`catalog-meta.json has no entry for ${manifest.id}`);
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    author: manifest.author,
    homepage: extra.homepage ?? `${REPOSITORY}/tree/main/plugins/${manifest.id}`,
    engines: { ravelon: manifest.engines.ravelon },
    level: manifest.level,
    capabilities: manifest.capabilities,
    categories: [...extra.categories],
    path: `plugins/${manifest.id}`,
    fingerprint: fingerprint(files),
    files: [...files.entries()].map(([path, content]) => ({ path, size: content.length, sha256: sha256Hex(content) })),
  };
}

/** The whole catalog for `commit` (40 lowercase hex). */
export function buildCatalog(root, { commit, generatedAt = timestamp() }) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("commit must be 40 lowercase hex characters");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(generatedAt)) throw new Error("generatedAt must look like 2026-11-26T12:00:00Z");
  const meta = readMeta(root);
  const plugins = pluginFolders(root).map((folder) => catalogEntry(root, folder, meta));
  if (plugins.length > MAX_PLUGINS) throw new Error(`at most ${MAX_PLUGINS} plugins`);
  const stale = Object.keys(meta).filter((id) => !plugins.some((plugin) => plugin.id === id));
  if (stale.length) throw new Error(`catalog-meta.json lists plugins that do not exist: ${stale.join(", ")}`);
  return { catalogVersion: CATALOG_VERSION, generatedAt, repository: REPOSITORY, commit, plugins };
}

/** The exact bytes written to `index.json` (and signed). */
export function serializeCatalog(catalog) {
  const text = `${JSON.stringify(catalog, null, 2)}\n`;
  if (Buffer.byteLength(text) > MAX_CATALOG_BYTES) throw new Error("index.json would be larger than 2 MiB");
  return text;
}
