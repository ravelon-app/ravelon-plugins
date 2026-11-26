// A plugin's files, read with the limits Ravelon checks
// (`src-tauri/src/plugins/files.rs` in ravelon-app), and its fingerprint.
//
// Entries whose name starts with a dot are not part of a plugin and are
// skipped, exactly as Ravelon skips them; `verify.mjs` refuses them in this
// repository so nothing silently drops out of a published plugin.
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const MAX_FILES = 500;
export const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
export const MAX_DEPTH = 16;
const FINGERPRINT_DOMAIN = Buffer.from("ravelon-plugin-fingerprint-v1\0", "utf8");

/**
 * A relative path of a plugin file: `/`-separated parts of letters, digits,
 * `.`, `_` and `-`, none starting with a dot, at most 16 deep and 512 bytes.
 */
export function validRelativePath(path) {
  if (typeof path !== "string" || path.length > 512) return false;
  const parts = path.split("/");
  return (
    parts.length <= MAX_DEPTH &&
    parts.every((part) => part.length > 0 && part.length <= 128 && !part.startsWith(".") && /^[A-Za-z0-9._-]+$/.test(part))
  );
}

/** Byte-wise order of `/`-separated paths, as Rust's `BTreeMap<String, _>`. */
export function comparePaths(a, b) {
  return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

export class PluginFilesError extends Error {}

/**
 * Every file below `root` as a `Map` of relative path → content, in byte-wise
 * path order. Throws `PluginFilesError` for a link, an unsupported name, too
 * many files, too many bytes or a folder nested too deep. `dotEntries`
 * collects the dot-named entries that were skipped.
 */
export function readTree(root, { dotEntries } = {}) {
  const meta = lstatSync(root, { throwIfNoEntry: false });
  if (!meta || meta.isSymbolicLink()) throw new PluginFilesError(`${root}: not a plugin folder`);
  if (!meta.isDirectory()) throw new PluginFilesError(`${root}: not a folder`);
  const files = new Map();
  let total = 0;
  const walk = (dir, prefix, depth) => {
    if (depth > MAX_DEPTH) throw new PluginFilesError(`This plugin contains a file that is not supported: ${prefix}`);
    const names = readdirSync(dir).sort(comparePaths);
    for (const name of names) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (name.startsWith(".")) {
        dotEntries?.push(rel);
        continue;
      }
      const path = join(dir, name);
      const entry = lstatSync(path);
      if (entry.isSymbolicLink()) throw new PluginFilesError(`This plugin contains a link to another location: ${rel}`);
      if (!validRelativePath(rel)) throw new PluginFilesError(`This plugin contains a file that is not supported: ${rel}`);
      if (entry.isDirectory()) {
        walk(path, rel, depth + 1);
      } else if (entry.isFile()) {
        if (files.size >= MAX_FILES) throw new PluginFilesError("This plugin has too many files");
        const content = readFileSync(path);
        total += content.length;
        if (total > MAX_TOTAL_BYTES) throw new PluginFilesError("This plugin is too large");
        files.set(rel, content);
      } else {
        throw new PluginFilesError(`This plugin contains a file that is not supported: ${rel}`);
      }
    }
  };
  walk(root, "", 0);
  return new Map([...files.entries()].sort(([a], [b]) => comparePaths(a, b)));
}

function u64le(value) {
  const out = Buffer.alloc(8);
  out.writeBigUInt64LE(BigInt(value));
  return out;
}

/**
 * `sha256:<hex>` over `ravelon-plugin-fingerprint-v1\0` and, for every file in
 * byte-wise path order, `u64 LE path length`, the path, `u64 LE content
 * length` and the content. Equal to `files.rs::fingerprint` in ravelon-app.
 */
export function fingerprint(files) {
  const hash = createHash("sha256");
  hash.update(FINGERPRINT_DOMAIN);
  const entries = [...files.entries()].sort(([a], [b]) => comparePaths(a, b));
  for (const [path, content] of entries) {
    const pathBytes = Buffer.from(path, "utf8");
    const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
    hash.update(u64le(pathBytes.length));
    hash.update(pathBytes);
    hash.update(u64le(bytes.length));
    hash.update(bytes);
  }
  return `sha256:${hash.digest("hex")}`;
}

export function sha256Hex(content) {
  return createHash("sha256").update(content).digest("hex");
}
