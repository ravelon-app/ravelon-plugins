/**
 * Translations for plugin frames: catalogs of `key → ICU message`, the same
 * format as Ravelon's own `src/locales/*.json` (`{name}`, `{n, number}`,
 * `{n, plural, one {# server} other {# servers}}`, `{x, select, …}`).
 *
 * A plugin ships its catalogs as `locales/<lang>.json` and names them in
 * `contributes.locales`. The panel CSP has `connect-src 'none'`, so a frame
 * cannot fetch its own files: a built plugin bundles the same JSON files
 * (`import.meta.glob("../static/locales/*.json", { eager: true })`) and
 * hands them to `createI18n`. The language follows Ravelon's (`init` and
 * `locale` events); a key missing in it falls back to the default catalog,
 * then to the key itself.
 */

export type Catalog = Record<string, string>;
export type Catalogs = Record<string, Catalog>;
export type MessageValues = Record<string, string | number | null | undefined>;

/** The best of `available` for `wanted` (`de-AT` → `de`), else `fallback`. */
export function pickLocale(wanted: string | null | undefined, available: readonly string[], fallback: string): string {
  if (!wanted) return fallback;
  const lower = wanted.toLowerCase().replace("_", "-");
  const exact = available.find((lang) => lang.toLowerCase() === lower);
  if (exact) return exact;
  const base = lower.split("-")[0];
  return (
    available.find((lang) => lang.toLowerCase() === base) ?? available.find((lang) => lang.toLowerCase().split("-")[0] === base) ?? fallback
  );
}

type Node =
  | string
  | { kind: "arg"; name: string; format?: "number" }
  | { kind: "pound" }
  | { kind: "plural"; name: string; ordinal: boolean; offset: number; options: Record<string, Node[]> }
  | { kind: "select"; name: string; options: Record<string, Node[]> };

class Parser {
  index = 0;
  constructor(readonly text: string) {}

  parse(inPlural: boolean, untilBrace: boolean): Node[] {
    const out: Node[] = [];
    let buffer = "";
    const flush = () => {
      if (buffer) out.push(buffer);
      buffer = "";
    };
    const { text } = this;
    while (this.index < text.length) {
      const char = text[this.index];
      if (char === "'") {
        const next = text[this.index + 1];
        if (next === "'") {
          buffer += "'";
          this.index += 2;
          continue;
        }
        if (next === "{" || next === "}" || (inPlural && next === "#")) {
          const end = text.indexOf("'", this.index + 1);
          const stop = end < 0 ? text.length : end;
          buffer += text.slice(this.index + 1, stop);
          this.index = stop + 1;
          continue;
        }
        buffer += char;
        this.index += 1;
        continue;
      }
      if (char === "{") {
        flush();
        this.index += 1;
        out.push(this.argument());
        continue;
      }
      if (char === "}") {
        if (untilBrace) {
          flush();
          return out;
        }
        buffer += char;
        this.index += 1;
        continue;
      }
      if (char === "#" && inPlural) {
        flush();
        out.push({ kind: "pound" });
        this.index += 1;
        continue;
      }
      buffer += char;
      this.index += 1;
    }
    flush();
    return out;
  }

  private skipSpace() {
    while (this.index < this.text.length && /\s/.test(this.text[this.index])) this.index += 1;
  }

  private word(): string {
    this.skipSpace();
    const start = this.index;
    while (this.index < this.text.length && /[^\s,{}]/.test(this.text[this.index])) this.index += 1;
    return this.text.slice(start, this.index);
  }

  private argument(): Node {
    const name = this.word();
    this.skipSpace();
    if (this.text[this.index] === "}") {
      this.index += 1;
      return { kind: "arg", name };
    }
    if (this.text[this.index] !== ",") throw new Error(`bad message near ${this.index}`);
    this.index += 1;
    const type = this.word();
    this.skipSpace();
    if (type === "number" || type === "date" || type === "time") {
      // `{n, number}`; a style after a second comma is ignored.
      while (this.index < this.text.length && this.text[this.index] !== "}") this.index += 1;
      this.index += 1;
      return { kind: "arg", name, format: "number" };
    }
    if (this.text[this.index] !== ",") throw new Error(`bad message near ${this.index}`);
    this.index += 1;
    const options: Record<string, Node[]> = {};
    let offset = 0;
    for (;;) {
      this.skipSpace();
      if (this.text[this.index] === "}") {
        this.index += 1;
        break;
      }
      const key = this.word();
      if (!key) throw new Error(`bad message near ${this.index}`);
      if (key.startsWith("offset:")) {
        offset = Number(key.slice(7)) || 0;
        continue;
      }
      this.skipSpace();
      if (this.text[this.index] !== "{") throw new Error(`bad message near ${this.index}`);
      this.index += 1;
      options[key] = this.parse(type === "plural" || type === "selectordinal", true);
      this.index += 1;
    }
    if (type === "plural" || type === "selectordinal") return { kind: "plural", name, ordinal: type === "selectordinal", offset, options };
    return { kind: "select", name, options };
  }
}

const parsed = new Map<string, Node[] | null>();

function parse(message: string): Node[] | null {
  let nodes = parsed.get(message);
  if (nodes === undefined) {
    try {
      nodes = new Parser(message).parse(false, false);
    } catch {
      nodes = null;
    }
    parsed.set(message, nodes);
  }
  return nodes;
}

function render(nodes: Node[], values: MessageValues, locale: string, pound: number | null): string {
  let out = "";
  for (const node of nodes) {
    if (typeof node === "string") {
      out += node;
      continue;
    }
    switch (node.kind) {
      case "pound":
        out += pound === null ? "#" : new Intl.NumberFormat(locale).format(pound);
        break;
      case "arg": {
        const value = values[node.name];
        if (value === undefined || value === null) out += `{${node.name}}`;
        else if (node.format === "number" && Number.isFinite(Number(value))) out += new Intl.NumberFormat(locale).format(Number(value));
        else out += String(value);
        break;
      }
      case "plural": {
        const number = Number(values[node.name] ?? 0);
        const exact = node.options[`=${number}`];
        const shown = number - node.offset;
        let category = "other";
        try {
          category = new Intl.PluralRules(locale, { type: node.ordinal ? "ordinal" : "cardinal" }).select(shown);
        } catch {
          category = shown === 1 ? "one" : "other";
        }
        const branch = exact ?? node.options[category] ?? node.options.other ?? [];
        out += render(branch, values, locale, shown);
        break;
      }
      case "select": {
        const key = String(values[node.name] ?? "other");
        out += render(node.options[key] ?? node.options.other ?? [], values, locale, pound);
        break;
      }
    }
  }
  return out;
}

/** One message with its values, in `locale`'s number and plural rules. */
export function formatMessage(message: string, values: MessageValues = {}, locale = "en"): string {
  const nodes = parse(message);
  if (!nodes) return message;
  return render(nodes, values, locale, null);
}

export interface I18n {
  /** The language in use, one of the catalogs' keys. */
  readonly locale: string;
  t(key: string, values?: MessageValues): string;
  /** Has a translation in the current or the default catalog. */
  has(key: string): boolean;
  setLocale(wanted: string | null | undefined): void;
  /** Called after every language change; returns the unsubscribe function. */
  subscribe(fn: () => void): () => void;
}

/**
 * Catalogs by language. `catalogs` may come from `import.meta.glob` (keys
 * like `../static/locales/de.json`, values JSON modules); the file name is
 * the language.
 */
export function createI18n(options: { catalogs: Record<string, unknown>; defaultLocale: string; locale?: string | null }): I18n {
  const catalogs: Catalogs = {};
  for (const [key, value] of Object.entries(options.catalogs)) {
    const lang = key.replace(/^.*\//, "").replace(/\.json$/, "");
    const module = value as { default?: Catalog } & Catalog;
    catalogs[lang] = (module && typeof module.default === "object" ? module.default : module) as Catalog;
  }
  const available = Object.keys(catalogs);
  const fallback = catalogs[options.defaultLocale] ?? {};
  const listeners = new Set<() => void>();
  let locale = pickLocale(options.locale, available, options.defaultLocale);
  const intlLocale = () => (locale === "nb" ? "nb-NO" : locale);
  return {
    get locale() {
      return locale;
    },
    t(key, values) {
      const message = catalogs[locale]?.[key] ?? fallback[key];
      if (message === undefined) return key;
      return formatMessage(message, values, intlLocale());
    },
    has(key) {
      return catalogs[locale]?.[key] !== undefined || fallback[key] !== undefined;
    },
    setLocale(wanted) {
      const next = pickLocale(wanted, available, options.defaultLocale);
      if (next === locale) return;
      locale = next;
      for (const fn of listeners) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
