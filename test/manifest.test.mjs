// A port of the manifest tests in ravelon-app's src-tauri/src/plugins/manifest.rs,
// plus manifest version 2 (§5 of the plugin platform contract).
import { describe, expect, it } from "vitest";
import { parseManifest, THEME_COLOR_KEYS, validKeybinding, validPluginId, validSemverRange } from "../scripts/lib/manifest.mjs";

const colors = () => Object.fromEntries(THEME_COLOR_KEYS.map((key) => [key, "#112233"]));

const base = () => ({
  manifestVersion: 1,
  id: "dev.example.hello",
  name: "Hello",
  version: "1.2.3",
  description: "Says hello",
  author: "Example",
  engines: { ravelon: ">=0.14.0" },
  contributes: {
    themes: [{ id: "dusk", name: "Dusk", scheme: "dark", colors: colors() }],
    commands: [
      { id: "go-hosts", title: "Go to hosts", runs: "page.hosts", keybinding: "Mod+Alt+H" },
      { id: "open", title: "Open panel", opensPanel: "hello" },
    ],
    panels: [{ id: "hello", title: "Hello", entry: "panel/index.html" }],
  },
  capabilities: ["notifications:show", "storage:own"],
});

const v2 = () => ({
  manifestVersion: 2,
  id: "dev.example.checkmk",
  name: "Checkmk",
  version: "1.0.0",
  engines: { ravelon: ">=0.16.0" },
  contributes: {
    themes: [],
    commands: [],
    panels: [],
    pages: [{ id: "main", title: "Checkmk", icon: "activity", entry: "page.html" }],
    panes: [{ id: "host", title: "Checkmk host", entry: "pane.html" }],
    locales: { default: "en", available: ["en", "de"] },
  },
  network: { hosts: [], userOrigins: true },
  capabilities: ["net:fetch", "secrets", "storage:own", "workspace:open"],
});

const FILES = new Set(["ravelon-plugin.json", "panel/index.html", "page.html", "pane.html"]);
const parse = (value) => parseManifest(Buffer.from(JSON.stringify(value)), FILES);
const errorOf = (value) => {
  try {
    parse(value);
  } catch (error) {
    return error.message;
  }
  throw new Error("expected an error");
};

describe("manifest version 1", () => {
  it("accepts a complete manifest", () => {
    const manifest = parse(base());
    expect(manifest.id).toBe("dev.example.hello");
    expect(manifest.level).toBe("panel");
    expect(manifest.capabilities).toEqual(["notifications:show", "storage:own"]);
    expect(Object.keys(manifest.contributes.themes[0].colors)).toHaveLength(18);
  });

  it("derives the level from contributions", () => {
    const value = base();
    value.contributes.panels = [];
    value.contributes.commands = [{ id: "a", title: "A", runs: "page.hosts" }];
    value.capabilities = [];
    expect(parse(value).level).toBe("declarative");
    value.contributes.commands = [];
    expect(parse(value).level).toBe("data");
  });

  it("checks plugin ids", () => {
    for (const good of ["dev.example", "com.acme.hello-world", "a1.b2.c3", "app.ravelon.nyan-cat"]) expect(validPluginId(good)).toBe(true);
    for (const bad of [
      "hello",
      "Dev.Example",
      "dev..example",
      "dev.-example",
      "dev.example-",
      "dev.ex--ample",
      "dev/example",
      "../etc",
      "dev.exa mple",
      "",
      `dev.${"a".repeat(100)}`,
    ]) {
      expect(validPluginId(bad)).toBe(false);
      expect(errorOf({ ...base(), id: bad })).toContain("is not valid");
    }
  });

  it("checks versions and engine ranges", () => {
    for (const bad of ["1", "1.2", "v1.2.3", "latest"]) expect(errorOf({ ...base(), version: bad })).toContain("not semver");
    expect(parse({ ...base(), version: "2.0.0-beta.1" }).version).toBe("2.0.0-beta.1");
    expect(errorOf({ ...base(), engines: { ravelon: "not a range" } })).toContain("semver range");
    for (const good of [">=0.16.0", "^0.15", "~1.2.3", "*", ">=0.16.0, <1", "0.16.x"]) expect(validSemverRange(good)).toBe(true);
    expect(errorOf({ ...base(), manifestVersion: 3 })).toContain("manifestVersion 3");
  });

  it("refuses unknown fields and capabilities", () => {
    expect(errorOf({ ...base(), main: "index.js" })).toContain("unknown field");
    expect(errorOf({ ...base(), capabilities: ["shell:exec"] })).toContain('capability "shell:exec" is not known');
    expect(errorOf({ ...base(), capabilities: ["storage:own", "storage:own"] })).toContain("listed twice");
    const value = base();
    value.contributes.panels = [];
    value.contributes.commands = [];
    expect(errorOf(value)).toContain("capabilities are for panels");
  });

  it("keeps version 2 additions out of version 1", () => {
    expect(errorOf({ ...base(), network: { hosts: [], userOrigins: true } })).toContain("unknown field `network`");
    expect(errorOf({ ...base(), capabilities: ["net:fetch"] })).toContain('capability "net:fetch" is not known');
    const value = base();
    value.contributes.pages = [];
    expect(errorOf(value)).toContain("unknown field `pages`");
  });

  it("checks commands and keybindings", () => {
    let value = base();
    value.contributes.commands[0].runs = "terminal.paste";
    expect(errorOf(value)).toContain("plugins cannot run");
    value = base();
    value.contributes.commands[1].opensPanel = "missing";
    expect(errorOf(value)).toContain("does not have");
    value = base();
    value.contributes.commands[1].runs = "page.hosts";
    expect(errorOf(value)).toContain("exactly one");
    for (const bad of ["Mod+C", "Ctrl+Alt+H", "Mod+Alt+Shift+Alt+H", "Mod+Alt+Enter", "Alt+H", "Mod+Alt+h"])
      expect(validKeybinding(bad)).toBe(false);
    for (const good of ["Mod+Alt+H", "Mod+Shift+1", "Mod+Alt+Shift+F5"]) expect(validKeybinding(good)).toBe(true);
    value = base();
    value.contributes.commands[1].id = "go-hosts";
    expect(errorOf(value)).toContain("used twice");
  });

  it("checks panel entries", () => {
    for (const bad of ["../outside.html", "/etc/passwd.html", "panel/.hidden.html", "panel\\index.html", "panel/index.js"]) {
      const value = base();
      value.contributes.panels[0].entry = bad;
      expect(errorOf(value)).toContain("must be an .html file");
    }
    const value = base();
    value.contributes.panels[0].entry = "panel/other.html";
    expect(errorOf(value)).toContain("does not exist");
  });

  it("checks theme colours", () => {
    let value = base();
    value.contributes.themes[0].colors.bg = "red; background: url(x)";
    expect(errorOf(value)).toContain("not #rrggbb");
    value = base();
    delete value.contributes.themes[0].colors.accent;
    expect(errorOf(value)).toContain("no colour accent");
    value = base();
    value.contributes.themes[0].colors.shadow = "#000000";
    expect(errorOf(value)).toContain("unknown colour shadow");
    value = base();
    value.contributes.themes[0].terminal = { black: "#000000" };
    expect(errorOf(value)).toContain("terminal palette has no red");
  });

  it("checks text lengths", () => {
    expect(errorOf({ ...base(), name: "x".repeat(65) })).toContain("longer than 64");
    expect(errorOf({ ...base(), name: "  " })).toContain("name is empty");
    expect(errorOf({ ...base(), description: "line\u0007bell" })).toContain("control characters");
    expect(() => parseManifest(Buffer.alloc(64 * 1024 + 1, 32), FILES)).toThrow(/64 KiB/);
  });
});

describe("manifest version 2", () => {
  it("accepts pages, panes, locales and network", () => {
    const manifest = parse(v2());
    expect(manifest.level).toBe("panel");
    expect(manifest.contributes.pages[0]).toMatchObject({ id: "main", icon: "activity", entry: "page.html" });
    expect(manifest.contributes.panes[0].id).toBe("host");
    expect(manifest.network).toEqual({ hosts: [], userOrigins: true });
    expect(manifest.contributes.locales).toEqual({ default: "en", available: ["en", "de"] });
  });

  it("shows an unknown page icon as puzzle", () => {
    const value = v2();
    value.contributes.pages[0].icon = "rocket";
    expect(parse(value).contributes.pages[0].icon).toBe("puzzle");
  });

  it("limits pages and panes", () => {
    let value = v2();
    value.contributes.pages = ["a", "b", "c", "d"].map((id) => ({ id, title: id, entry: "page.html" }));
    expect(errorOf(value)).toContain("more than 3 pages");
    value = v2();
    value.contributes.panes = Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, title: "P", entry: "pane.html" }));
    expect(errorOf(value)).toContain("more than 10 panes");
    value = v2();
    value.contributes.panes[0].entry = "missing.html";
    expect(errorOf(value)).toContain("does not exist");
  });

  it("needs network for net capabilities", () => {
    let value = v2();
    value.network = { hosts: [], userOrigins: false };
    expect(errorOf(value)).toContain("net capabilities need");
    value = v2();
    delete value.network;
    expect(errorOf(value)).toContain("net capabilities need");
    value = v2();
    value.network = { hosts: ["https://api.example.com"] };
    expect(parse(value).network).toEqual({ hosts: ["https://api.example.com"], userOrigins: false });
  });

  it("accepts only https origins as network hosts", () => {
    for (const bad of [
      "http://api.example.com",
      "https://api.example.com/path",
      "https://u:p@api.example.com",
      "api.example.com",
      "https://a.example.com?x",
    ]) {
      const value = v2();
      value.network = { hosts: [bad] };
      expect(errorOf(value)).toContain("must be https://host[:port]");
    }
    const value = v2();
    value.network = { hosts: Array.from({ length: 21 }, (_, i) => `https://h${i}.example.com`) };
    expect(errorOf(value)).toContain("more than 20");
  });

  it("knows the new capabilities and refuses others", () => {
    const value = v2();
    value.capabilities = [
      "net:fetch",
      "net:socket",
      "secrets",
      "workspace:open",
      "editor:open",
      "browser:open",
      "links:open",
      "clipboard:write",
      "hosts:read",
      "hosts:open",
      "palette:items",
    ];
    expect(parse(value).capabilities).toHaveLength(11);
    value.capabilities = ["clipboard:read"];
    expect(errorOf(value)).toContain("is not known");
  });

  it("checks locales", () => {
    let value = v2();
    value.contributes.locales = { default: "fr", available: ["en", "de"] };
    expect(errorOf(value)).toContain("default must be one of");
    value = v2();
    value.contributes.locales = { default: "en", available: ["en", "../x"] };
    expect(errorOf(value)).toContain("not a language tag");
    value = v2();
    value.contributes.locales.extra = true;
    expect(errorOf(value)).toContain("unknown field `extra`");
  });
});
