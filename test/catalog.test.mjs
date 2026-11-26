import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCatalog, MAX_CATALOG_BYTES, serializeCatalog } from "../scripts/lib/catalog.mjs";
import { fingerprint, readTree } from "../scripts/lib/files.mjs";
import { put, tempDir } from "./helpers.mjs";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";

function repo(plugins, meta) {
  const root = tempDir("catalog");
  for (const [id, files] of Object.entries(plugins))
    for (const [path, content] of Object.entries(files)) put(root, `plugins/${id}/${path}`, content);
  put(root, "catalog-meta.json", JSON.stringify(meta));
  return root;
}

const manifest = (id, extra = {}) =>
  JSON.stringify({ manifestVersion: 1, id, name: "Demo", version: "1.2.0", author: "Ravelon", engines: { ravelon: ">=0.16.0" }, ...extra });

describe("catalog", () => {
  it("lists every plugin with its files, their hashes and the fingerprint", () => {
    const root = repo(
      {
        "app.ravelon.b": { "ravelon-plugin.json": manifest("app.ravelon.b", { description: "B" }) },
        "app.ravelon.a": { "ravelon-plugin.json": manifest("app.ravelon.a"), "docs/readme.txt": "hello\n" },
      },
      {
        "app.ravelon.a": { categories: ["examples"] },
        "app.ravelon.b": { categories: ["fun"], homepage: "https://github.com/ravelon-app/ravelon-plugins/tree/main/src/b" },
      },
    );
    const catalog = buildCatalog(root, { commit: COMMIT, generatedAt: "2026-11-26T12:00:00Z" });
    expect(Object.keys(catalog)).toEqual(["catalogVersion", "generatedAt", "repository", "commit", "plugins"]);
    expect(catalog.catalogVersion).toBe(1);
    expect(catalog.plugins.map((plugin) => plugin.id)).toEqual(["app.ravelon.a", "app.ravelon.b"]);
    const [a, b] = catalog.plugins;
    expect(Object.keys(a)).toEqual([
      "id",
      "name",
      "version",
      "description",
      "author",
      "homepage",
      "engines",
      "level",
      "capabilities",
      "categories",
      "path",
      "fingerprint",
      "files",
    ]);
    expect(a.path).toBe("plugins/app.ravelon.a");
    expect(a.level).toBe("data");
    expect(a.homepage).toBe("https://github.com/ravelon-app/ravelon-plugins/tree/main/plugins/app.ravelon.a");
    expect(b.homepage).toContain("/src/b");
    expect(a.files.map((file) => file.path)).toEqual(["docs/readme.txt", "ravelon-plugin.json"]);
    expect(a.files[0]).toEqual({
      path: "docs/readme.txt",
      size: 6,
      sha256: "5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03",
    });
    expect(a.fingerprint).toBe(fingerprint(readTree(`${root}/plugins/app.ravelon.a`)));
    const text = serializeCatalog(catalog);
    expect(text.endsWith("}\n")).toBe(true);
    expect(JSON.parse(text)).toEqual(catalog);
  });

  it("refuses foreign ids, a wrong folder name, missing metadata and bad commits", () => {
    const meta = { "dev.example.x": { categories: ["x"] } };
    expect(() =>
      buildCatalog(repo({ "dev.example.x": { "ravelon-plugin.json": manifest("dev.example.x") } }, meta), { commit: COMMIT }),
    ).toThrow(/start with app\.ravelon\./);
    expect(() =>
      buildCatalog(
        repo({ "app.ravelon.y": { "ravelon-plugin.json": manifest("app.ravelon.z") } }, { "app.ravelon.z": { categories: ["x"] } }),
        {
          commit: COMMIT,
        },
      ),
    ).toThrow(/named after the id/);
    expect(() =>
      buildCatalog(repo({ "app.ravelon.a": { "ravelon-plugin.json": manifest("app.ravelon.a") } }, {}), { commit: COMMIT }),
    ).toThrow(/no entry for app\.ravelon\.a/);
    const ok = repo({ "app.ravelon.a": { "ravelon-plugin.json": manifest("app.ravelon.a") } }, { "app.ravelon.a": { categories: ["x"] } });
    expect(() => buildCatalog(ok, { commit: "HEAD" })).toThrow(/40 lowercase hex/);
    expect(() => buildCatalog(ok, { commit: COMMIT.toUpperCase() })).toThrow(/40 lowercase hex/);
    expect(() => buildCatalog(ok, { commit: COMMIT, generatedAt: "yesterday" })).toThrow(/generatedAt/);
  });

  it("describes the real plugins of this repository", () => {
    const root = new URL("..", import.meta.url).pathname;
    const catalog = buildCatalog(root, { commit: COMMIT, generatedAt: "2026-11-26T12:00:00Z" });
    const ids = catalog.plugins.map((plugin) => plugin.id);
    expect(ids).toEqual(["app.ravelon.calagopus", "app.ravelon.checkmk", "app.ravelon.hello", "app.ravelon.nyan-cat"]);
    for (const plugin of catalog.plugins) {
      expect(plugin.engines.ravelon).toBe(">=0.16.0");
      expect(plugin.files.length).toBeLessThanOrEqual(500);
      const manifest = JSON.parse(readFileSync(`${root}/${plugin.path}/ravelon-plugin.json`, "utf8"));
      expect(manifest.version).toBe(plugin.version);
    }
    expect(Buffer.byteLength(serializeCatalog(catalog))).toBeLessThan(MAX_CATALOG_BYTES);
  });
});
