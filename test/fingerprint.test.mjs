import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { comparePaths, fingerprint, MAX_FILES, readTree, validRelativePath } from "../scripts/lib/files.mjs";
import { put, tempDir } from "./helpers.mjs";

const FIXTURE = join(import.meta.dirname, "fixtures/fingerprint");

describe("fingerprint", () => {
  it("matches the cross-check fixture shared with ravelon-app", () => {
    // ravelon-plugin.json = {"a":1} (no newline), b/c.txt = "hi\n".
    // The same value is asserted by the Rust test of files.rs::fingerprint.
    const files = readTree(FIXTURE);
    expect([...files.keys()]).toEqual(["b/c.txt", "ravelon-plugin.json"]);
    expect(fingerprint(files)).toBe("sha256:a00814da5bf3dfd90536a92a0b652b7185943d771744bea80befd24ae6e1b1e9");
  });

  it("is stable and sees every change", () => {
    const files = new Map([
      ["ravelon-plugin.json", Buffer.from("{}")],
      ["panel/index.html", Buffer.from("<p>hi</p>")],
    ]);
    const first = fingerprint(files);
    expect(first).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(fingerprint(new Map([...files].reverse()))).toBe(first);
    expect(fingerprint(new Map([...files, ["panel/index.html", Buffer.from("<p>ho</p>")]]))).not.toBe(first);
    expect(fingerprint(new Map([...files, ["panel/extra.js", Buffer.alloc(0)]]))).not.toBe(first);
    // Moving bytes between a path and its content is a different plugin.
    expect(fingerprint(new Map([["ab", Buffer.from("c")]]))).not.toBe(fingerprint(new Map([["a", Buffer.from("bc")]])));
  });

  it("orders paths byte-wise, not folder by folder", () => {
    // "-" (0x2d) sorts before "/" (0x2f): a-c comes before a/b.
    expect(["a/b", "a-c", "B", "a"].sort(comparePaths)).toEqual(["B", "a", "a-c", "a/b"]);
    const root = tempDir("order");
    put(root, "a/b", "1");
    put(root, "a-c", "2");
    expect([...readTree(root).keys()]).toEqual(["a-c", "a/b"]);
  });

  it("skips dot entries and reports them", () => {
    const root = tempDir("dots");
    put(root, "b.txt", "b");
    put(root, "a/c.txt", "c");
    put(root, ".git/config", "[core]");
    put(root, ".DS_Store", "x");
    const dotEntries = [];
    const files = readTree(root, { dotEntries });
    expect([...files.keys()]).toEqual(["a/c.txt", "b.txt"]);
    expect(dotEntries.sort()).toEqual([".DS_Store", ".git"]);
  });

  it("refuses links, unsupported names and too many files", () => {
    const root = tempDir("links");
    put(root, "index.html", "x");
    symlinkSync(join(root, "index.html"), join(root, "again.html"));
    expect(() => readTree(root)).toThrow(/link to another location/);
    const names = tempDir("names");
    put(names, "my file.html", "x");
    expect(() => readTree(names)).toThrow(/not supported: my file.html/);
    const many = tempDir("many");
    for (let i = 0; i <= MAX_FILES; i += 1) put(many, `f${i}.txt`, "x");
    expect(() => readTree(many)).toThrow(/too many files/);
  });

  it("checks relative paths like Ravelon", () => {
    for (const good of ["index.html", "panel/app.js", "a/b_c-d.1.css"]) expect(validRelativePath(good)).toBe(true);
    for (const bad of ["", "/abs", "a//b", "../x", "./x", ".git/config", "a/../b", "a b", "a\\b", "ä.html"]) {
      expect(validRelativePath(bad)).toBe(false);
    }
  });
});
