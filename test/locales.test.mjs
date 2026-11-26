// Every message key the plugins' code uses exists in English; German has
// every English key; no translation invents a placeholder.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

/** Literal message keys in the code (not in the dev mock and fixtures). */
function usedKeys(dir) {
  const keys = new Set();
  for (const file of sources(dir)) {
    if (/(mock|fixtures|dev)\.tsx?$/.test(file)) continue;
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/"((?:calagopus|checkmkPage|checkmk|backend|commandPalette|filesLeaf)\.[A-Za-z0-9_.]+)"/g))
      keys.add(match[1]);
  }
  return keys;
}

const placeholders = (message) => [...message.matchAll(/\{\s*([A-Za-z0-9_]+)\s*[,}]/g)].map((match) => match[1]);

const PROBLEMS = [
  "disabled",
  "vaultUnavailable",
  "panelNotFound",
  "invalidUrl",
  "insecureUrl",
  "noKey",
  "keyRejected",
  "forbidden",
  "notFound",
  "unavailable",
  "tooLarge",
  "notText",
  "changed",
  "rateLimited",
  "rejected",
  "panelError",
  "unreachable",
  "invalidResponse",
  "cancelled",
  "timedOut",
  "invalidKey",
  "limit",
  "invalidInput",
  "nodeNotAllowed",
];

const DYNAMIC = {
  calagopus: [
    ...["start", "stop", "restart", "kill"].map((action) => `calagopus.power.${action}`),
    ...PROBLEMS.map((problem) => `calagopus.problem.${problem}`),
  ],
  checkmk: ["historyLast", "historyMin", "historyAvg", "historyMax"].map((key) => `checkmkPage.${key}`),
};

for (const plugin of ["calagopus", "checkmk"]) {
  describe(`${plugin} locales`, () => {
    const dir = join(ROOT, "src", plugin, "static", "locales");
    const en = JSON.parse(readFileSync(join(dir, "en.json"), "utf8"));
    const de = JSON.parse(readFileSync(join(dir, "de.json"), "utf8"));

    it("have every key the code uses", () => {
      const used = [...usedKeys(join(ROOT, "src", plugin, "src")), ...DYNAMIC[plugin]];
      expect(used.filter((key) => !(key in en))).toEqual([]);
    });

    it("are complete in German", () => {
      expect(Object.keys(en).filter((key) => !(key in de))).toEqual([]);
    });

    it("use no placeholder the English message does not have", () => {
      for (const file of readdirSync(dir)) {
        const catalog = JSON.parse(readFileSync(join(dir, file), "utf8"));
        for (const [key, message] of Object.entries(catalog)) {
          expect(typeof message, `${file} ${key}`).toBe("string");
          if (!(key in en)) continue;
          const known = new Set(placeholders(en[key]));
          expect(
            placeholders(message).filter((name) => !known.has(name)),
            `${file} ${key}`,
          ).toEqual([]);
        }
      }
    });
  });
}
