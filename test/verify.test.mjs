import { describe, expect, it } from "vitest";
import { checkPlugin, compareTrees } from "../scripts/verify.mjs";
import { put, tempDir } from "./helpers.mjs";

const manifest = (extra = {}) =>
  JSON.stringify({
    manifestVersion: 2,
    id: "app.ravelon.demo",
    name: "Demo",
    version: "1.0.0",
    author: "Ravelon",
    engines: { ravelon: ">=0.16.0" },
    contributes: {
      pages: [{ id: "main", title: "Demo", icon: "gamepad", entry: "page.html" }],
      locales: { default: "en", available: ["en", "de"] },
    },
    capabilities: ["storage:own"],
    ...extra,
  });

function plugin(files) {
  const root = tempDir("verify");
  for (const [path, content] of Object.entries(files)) put(root, path, content);
  return root;
}

const META = { "app.ravelon.demo": { categories: ["examples"] } };
const GOOD = {
  "ravelon-plugin.json": manifest(),
  "page.html": "<p>hi</p>",
  "locales/en.json": '{"a":"A"}',
  "locales/de.json": '{"a":"A"}',
};

describe("verify", () => {
  it("accepts a plugin that follows Ravelon's and this repository's rules", () => {
    expect(checkPlugin(plugin(GOOD), "app.ravelon.demo", META)).toEqual([]);
  });

  it("refuses dot files, a wrong folder, foreign ids, other engines and authors", () => {
    expect(checkPlugin(plugin({ ...GOOD, ".DS_Store": "x" }), "app.ravelon.demo", META)).toEqual([
      "app.ravelon.demo: .DS_Store starts with a dot; Ravelon would not install it",
    ]);
    expect(checkPlugin(plugin(GOOD), "app.ravelon.other", META)[0]).toContain("named after the id");
    const foreign = checkPlugin(plugin({ ...GOOD, "ravelon-plugin.json": manifest({ id: "dev.example.demo" }) }), "dev.example.demo", {});
    expect(foreign.join("\n")).toContain("must start with app.ravelon.");
    expect(
      checkPlugin(plugin({ ...GOOD, "ravelon-plugin.json": manifest({ engines: { ravelon: ">=0.15.0" } }) }), "app.ravelon.demo", META)[0],
    ).toContain('engines.ravelon must be ">=0.16.0"');
    expect(checkPlugin(plugin({ ...GOOD, "ravelon-plugin.json": manifest({ author: "Someone" }) }), "app.ravelon.demo", META)[0]).toContain(
      "author",
    );
    expect(checkPlugin(plugin(GOOD), "app.ravelon.demo", {})[0]).toContain("catalog-meta.json");
  });

  it("refuses invalid manifests, missing locales, source maps and network loads", () => {
    expect(checkPlugin(plugin({ ...GOOD, "ravelon-plugin.json": manifest({ extra: 1 }) }), "app.ravelon.demo", META)[0]).toContain(
      "unknown field",
    );
    const { "locales/de.json": _, ...noGerman } = GOOD;
    expect(checkPlugin(plugin(noGerman), "app.ravelon.demo", META)).toEqual(["app.ravelon.demo: locales/de.json is missing"]);
    expect(checkPlugin(plugin({ ...GOOD, "app.js.map": "{}" }), "app.ravelon.demo", META)[0]).toContain("no source maps");
    expect(checkPlugin(plugin({ ...GOOD, "app.js": "x\n//# sourceMappingURL=app.js.map" }), "app.ravelon.demo", META)[0]).toContain(
      "sourceMappingURL",
    );
    expect(
      checkPlugin(plugin({ ...GOOD, "page.html": '<script src="https://cdn.example/x.js"></script>' }), "app.ravelon.demo", META)[0],
    ).toContain("loads something from the network");
    expect(checkPlugin(plugin({ ...GOOD, "a.css": "body{background:url(//cdn.example/x.png)}" }), "app.ravelon.demo", META)[0]).toContain(
      "network",
    );
    const icon = JSON.parse(manifest());
    icon.contributes.pages[0].icon = "rocket";
    expect(checkPlugin(plugin({ ...GOOD, "ravelon-plugin.json": JSON.stringify(icon) }), "app.ravelon.demo", META)[0]).toContain("icon");
  });

  it("finds every difference to a fresh build", () => {
    const built = plugin({ "a.txt": "1", "b.txt": "2" });
    const committed = plugin({ "a.txt": "1", "b.txt": "changed", "c.txt": "3" });
    expect(compareTrees(built, committed, "x")).toEqual([
      "x: b.txt differs from a fresh build; run npm run build and commit plugins/",
      "x: c.txt is not part of a fresh build",
    ]);
    expect(compareTrees(built, plugin({ "a.txt": "1" }), "x")).toEqual(["x: b.txt is missing; run npm run build and commit plugins/"]);
    expect(compareTrees(built, plugin({ "a.txt": "1", "b.txt": "2" }), "x")).toEqual([]);
  });
});
