import { describe, expect, it } from "vitest";
import { createI18n, formatMessage, pickLocale } from "../src/i18n";

describe("formatMessage", () => {
  it("fills values, numbers, plurals and selects", () => {
    expect(formatMessage("Open {name}", { name: "Survival" })).toBe("Open Survival");
    expect(formatMessage("Loaded {loaded, number} of {total, number}", { loaded: 1200, total: 10000 }, "en")).toBe(
      "Loaded 1,200 of 10,000",
    );
    expect(formatMessage("Loaded {loaded, number}", { loaded: 1200 }, "de")).toBe("Loaded 1.200");
    const servers = "{count, plural, one {# server} other {# servers}}";
    expect(formatMessage(servers, { count: 1 }, "en")).toBe("1 server");
    expect(formatMessage(servers, { count: 1500 }, "en")).toBe("1,500 servers");
    expect(formatMessage("{count, plural, =0 {none} one {# item} other {# items}}", { count: 0 }, "en")).toBe("none");
    // Polish has few/many.
    const pl = "{count, plural, one {# serwer} few {# serwery} many {# serwerów} other {# serwera}}";
    expect(formatMessage(pl, { count: 3 }, "pl")).toBe("3 serwery");
    expect(formatMessage(pl, { count: 5 }, "pl")).toBe("5 serwerów");
    expect(formatMessage("{kind, select, owner {Owner} other {User}}", { kind: "owner" })).toBe("Owner");
    expect(formatMessage("{kind, select, owner {Owner} other {User}}", { kind: "x" })).toBe("User");
    expect(formatMessage("{servers, plural, one {# server} other {# servers}} · RAM {memory}", { servers: 2, memory: "4 GB" })).toBe(
      "2 servers · RAM 4 GB",
    );
  });

  it("keeps apostrophes and missing values readable", () => {
    expect(formatMessage("Couldn't reach the panel")).toBe("Couldn't reach the panel");
    expect(formatMessage("Use '{braces}' literally")).toBe("Use {braces} literally");
    expect(formatMessage("Hello {name}")).toBe("Hello {name}");
    expect(formatMessage("broken {count, plural, one {x}")).toBe("broken {count, plural, one {x}");
  });
});

describe("pickLocale and createI18n", () => {
  it("picks the language, its base, or the default", () => {
    expect(pickLocale("de-AT", ["en", "de"], "en")).toBe("de");
    expect(pickLocale("pt-BR", ["en", "pt"], "en")).toBe("pt");
    expect(pickLocale("ja", ["en", "de"], "en")).toBe("en");
    expect(pickLocale(null, ["en", "de"], "en")).toBe("en");
  });

  it("falls back per key to the default catalog, then to the key, and follows changes", () => {
    const i18n = createI18n({
      catalogs: {
        "../static/locales/en.json": { default: { hello: "Hello {name}", only: "English only" } },
        "../static/locales/de.json": { default: { hello: "Hallo {name}" } },
      },
      defaultLocale: "en",
      locale: "de-DE",
    });
    expect(i18n.locale).toBe("de");
    expect(i18n.t("hello", { name: "Mara" })).toBe("Hallo Mara");
    expect(i18n.t("only")).toBe("English only");
    expect(i18n.t("missing.key")).toBe("missing.key");
    let changes = 0;
    const stop = i18n.subscribe(() => {
      changes += 1;
    });
    i18n.setLocale("en-GB");
    expect(i18n.t("hello", { name: "Mara" })).toBe("Hello Mara");
    i18n.setLocale("en");
    stop();
    i18n.setLocale("de");
    expect(changes).toBe(1);
  });
});
