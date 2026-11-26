// `ravelon-plugin.json`, checked as Ravelon checks it: a JavaScript port of
// `src-tauri/src/plugins/manifest.rs` (manifest version 1) plus manifest
// version 2 of the plugin platform contract
// (`docs/superpowers/specs/2026-11-26-plugin-platform.md` §5 in ravelon-app).
//
// Parsing is strict: unknown fields are refused, every string and list has
// a limit, ids follow a fixed pattern. `parseManifest` throws a
// `ManifestError` naming the first problem.
import { validRelativePath } from "./files.mjs";

export const MANIFEST_FILE = "ravelon-plugin.json";
export const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_ID_LEN = 100;
const MAX_CONTRIBUTION_ID_LEN = 48;
const MAX_NAME_LEN = 64;
const MAX_DESCRIPTION_LEN = 300;
const MAX_THEMES = 20;
const MAX_COMMANDS = 50;
const MAX_PANELS = 10;
const MAX_PAGES = 3;
const MAX_PANES = 10;
const MAX_NETWORK_HOSTS = 20;
const MAX_LOCALES = 100;

/** The reserved prefix of official plugin ids. */
export const OFFICIAL_PREFIX = "app.ravelon.";

export const RUNNABLE_COMMANDS = [
  "palette.open",
  "help.shortcuts",
  "app.settings",
  "app.sidebar.toggle",
  "page.hosts",
  "page.terminal",
  "page.files",
  "page.tunnels",
  "page.monitoring",
  "page.agents",
  "page.keys",
  "page.snippets",
  "page.settings",
  "tab.new",
  "tab.next",
  "tab.prev",
  "pane.splitRight",
  "pane.splitDown",
  "pane.focusNext",
  "pane.focusPrev",
  "pane.zoom",
  "terminal.find",
  "agents.newThread",
];

export const V1_CAPABILITIES = [
  "notifications:show",
  "commands:run",
  "workspace:read",
  "storage:own",
  "composer:status",
  "composer:band",
  "sound:play",
];

export const V2_CAPABILITIES = [
  ...V1_CAPABILITIES,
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

/** The host's icon set for pages; anything else shows as `puzzle`. */
export const PAGE_ICONS = [
  "activity",
  "gamepad",
  "server",
  "chart",
  "cloud",
  "database",
  "globe",
  "puzzle",
  "terminal",
  "shield",
  "box",
  "bell",
];

export const THEME_COLOR_KEYS = [
  "bg",
  "bgPanel",
  "bgElevated",
  "bgHover",
  "bgActive",
  "line",
  "lineStrong",
  "fg",
  "fgMuted",
  "fgDim",
  "accent",
  "accentFg",
  "accentSoft",
  "ok",
  "warn",
  "err",
  "info",
  "selection",
];

export const TERMINAL_COLOR_KEYS = [
  "black",
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
  "white",
  "brightBlack",
  "brightRed",
  "brightGreen",
  "brightYellow",
  "brightBlue",
  "brightMagenta",
  "brightCyan",
  "brightWhite",
];
const TERMINAL_EXTRA_KEYS = ["background", "foreground", "cursor", "cursorAccent", "selection"];

export class ManifestError extends Error {
  constructor(detail) {
    super(`The plugin manifest is not valid: ${detail}`);
    this.detail = detail;
  }
}

const invalid = (detail) => new ManifestError(detail);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Refuses fields outside `allowed`, as `#[serde(deny_unknown_fields)]`. */
function only(value, allowed, where) {
  if (!isObject(value)) throw invalid(`${where} must be an object`);
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw invalid(`unknown field \`${key}\` in ${where}`);
  }
}

function string(value, where, { optional = false } = {}) {
  if (value === undefined && optional) return "";
  if (typeof value !== "string") throw invalid(`${where} must be a string`);
  return value;
}

function list(value, where) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw invalid(`${where} must be a list`);
  return value;
}

/** Lowercase letters, digits and inner single dashes. */
function validSlug(part, max) {
  return (
    part.length > 0 &&
    part.length <= max &&
    /^[a-z0-9-]+$/.test(part) &&
    !part.startsWith("-") &&
    !part.endsWith("-") &&
    !part.includes("--")
  );
}

export function validPluginId(id) {
  if (typeof id !== "string" || id.length < 3 || id.length > MAX_ID_LEN) return false;
  const parts = id.split(".");
  return parts.length >= 2 && parts.every((part) => validSlug(part, MAX_ID_LEN));
}

const validContributionId = (id) => typeof id === "string" && validSlug(id, MAX_CONTRIBUTION_ID_LEN);
const hexColor = (value) => typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
// biome-ignore lint/suspicious/noControlCharactersInRegex: checking for control characters is the point
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/** Visible text: trimmed, within `max` characters, no control characters. */
function text(field, raw, max, required) {
  const value = string(raw, field, { optional: !required }).trim();
  if (required && !value) throw invalid(`${field} is empty`);
  if ([...value].length > max) throw invalid(`${field} is longer than ${max} characters`);
  if (CONTROL.test(value)) throw invalid(`${field} contains control characters`);
  return value;
}

export function validKeybinding(binding) {
  if (typeof binding !== "string") return false;
  const parts = binding.split("+");
  const key = parts.pop();
  const seen = new Set();
  for (const modifier of parts) {
    if (!["Mod", "Alt", "Shift"].includes(modifier) || seen.has(modifier)) return false;
    seen.add(modifier);
  }
  const fKey = /^F(\d{1,2})$/.exec(key ?? "");
  const keyOk = /^[A-Z0-9]$/.test(key ?? "") || (fKey !== null && Number(fKey[1]) >= 1 && Number(fKey[1]) <= 12);
  return keyOk && seen.has("Mod") && (seen.has("Alt") || seen.has("Shift"));
}

const NUMBER = "(?:0|[1-9]\\d*)";
const IDENT = "(?:0|[1-9]\\d*|\\d*[A-Za-z-][0-9A-Za-z-]*)";
const PRERELEASE = `(?:-${IDENT}(?:\\.${IDENT})*)?`;
const BUILD = "(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?";
const SEMVER = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}${PRERELEASE}${BUILD}$`);
const COMPARATOR = new RegExp(
  `^(?:=|>=|<=|>|<|~|\\^)?\\s*(?:${NUMBER}|[*xX])(?:\\.(?:${NUMBER}|[*xX])(?:\\.(?:${NUMBER}|[*xX])${PRERELEASE})?)?$`,
);

export function validSemver(version) {
  return typeof version === "string" && SEMVER.test(version);
}

/** A semver range as Rust's `semver::VersionReq` reads it: comma-separated comparators, or `*`. */
export function validSemverRange(range) {
  if (typeof range !== "string") return false;
  const trimmed = range.trim();
  if (!trimmed || trimmed.length > 64) return false;
  if (trimmed === "*") return true;
  return trimmed.split(",").every((part) => COMPARATOR.test(part.trim()));
}

function checkTheme(theme) {
  only(theme, ["id", "name", "scheme", "colors", "terminal"], "theme");
  if (!validContributionId(theme.id)) throw invalid(`theme id "${theme.id}" is not valid`);
  const name = text("theme name", theme.name, MAX_NAME_LEN, true);
  if (theme.scheme !== "dark" && theme.scheme !== "light") throw invalid(`theme "${theme.id}" scheme must be dark or light`);
  if (!isObject(theme.colors)) throw invalid(`theme "${theme.id}" has no colors`);
  const colors = {};
  for (const key of THEME_COLOR_KEYS) {
    const value = theme.colors[key];
    if (value === undefined) throw invalid(`theme "${theme.id}" has no colour ${key}`);
    if (!hexColor(value)) throw invalid(`theme "${theme.id}" colour ${key} is not #rrggbb`);
    colors[key] = value.toLowerCase();
  }
  for (const key of Object.keys(theme.colors)) {
    if (!(key in colors)) throw invalid(`theme "${theme.id}" has an unknown colour ${key}`);
  }
  let terminal;
  if (theme.terminal !== undefined) {
    if (!isObject(theme.terminal)) throw invalid(`theme "${theme.id}" terminal must be an object`);
    terminal = {};
    for (const key of TERMINAL_COLOR_KEYS) {
      const value = theme.terminal[key];
      if (value === undefined) throw invalid(`theme "${theme.id}" terminal palette has no ${key}`);
      if (!hexColor(value)) throw invalid(`theme "${theme.id}" terminal colour ${key} is not #rrggbb`);
      terminal[key] = value.toLowerCase();
    }
    for (const [key, value] of Object.entries(theme.terminal)) {
      if (key in terminal) continue;
      if (!TERMINAL_EXTRA_KEYS.includes(key)) throw invalid(`theme "${theme.id}" terminal palette has an unknown colour ${key}`);
      if (!hexColor(value)) throw invalid(`theme "${theme.id}" terminal colour ${key} is not #rrggbb`);
      terminal[key] = value.toLowerCase();
    }
  }
  return { id: theme.id, name, scheme: theme.scheme, colors, ...(terminal ? { terminal } : {}) };
}

function unique(kind, ids) {
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) throw invalid(`${kind} id "${id}" is used twice`);
    seen.add(id);
  }
}

/** An `.html` entry inside the plugin that exists. */
function checkEntry(kind, id, raw, files) {
  const entry = string(raw, `${kind} "${id}" entry`).trim();
  if (!validRelativePath(entry) || !(entry.endsWith(".html") || entry.endsWith(".htm"))) {
    throw invalid(`${kind} "${id}" entry must be an .html file inside the plugin`);
  }
  if (!files.has(entry)) throw invalid(`${kind} "${id}" entry ${entry} does not exist`);
  return entry;
}

/** `https://host[:port]`: lowercase, no path, query, fragment or credentials. */
export function normalizeOrigin(raw) {
  if (typeof raw !== "string" || raw.length > 300) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname || url.username || url.password || /[?#@]/.test(raw)) return null;
  if (url.pathname !== "/") return null;
  return url.origin;
}

function checkLocales(raw) {
  only(raw, ["default", "available"], "contributes.locales");
  const tag = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
  const available = list(raw.available, "contributes.locales.available");
  if (!available.length || available.length > MAX_LOCALES) throw invalid("contributes.locales.available must list 1 to 100 languages");
  for (const lang of available) {
    if (typeof lang !== "string" || !tag.test(lang)) throw invalid(`locale "${lang}" is not a language tag`);
  }
  unique("locale", available);
  if (typeof raw.default !== "string" || !available.includes(raw.default)) {
    throw invalid("contributes.locales.default must be one of the available locales");
  }
  return { default: raw.default, available: [...available] };
}

/**
 * Parse and check a manifest. `files` is the set (or Map) of the plugin's
 * relative file paths, so entries can be checked against them.
 */
export function parseManifest(bytes, files) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes), "utf8");
  if (buffer.length > MAX_MANIFEST_BYTES) throw invalid("the file is larger than 64 KiB");
  let raw;
  try {
    raw = JSON.parse(buffer.toString("utf8"));
  } catch (error) {
    throw invalid(error instanceof Error ? error.message : "not JSON");
  }
  const has = files instanceof Map ? (path) => files.has(path) : (path) => files.has(path);
  const fileSet = { has };
  if (!isObject(raw)) throw invalid("the manifest must be an object");
  const version = raw.manifestVersion;
  if (version !== 1 && version !== 2) throw invalid(`manifestVersion ${JSON.stringify(version)} is not supported`);
  const v2 = version === 2;
  only(
    raw,
    [
      "manifestVersion",
      "id",
      "name",
      "version",
      "description",
      "author",
      "engines",
      "contributes",
      "capabilities",
      ...(v2 ? ["network"] : []),
    ],
    "the manifest",
  );
  for (const field of ["id", "name", "version", "engines"]) {
    if (raw[field] === undefined) throw invalid(`missing field \`${field}\``);
  }
  if (!validPluginId(raw.id)) throw invalid(`id "${raw.id}" is not valid`);
  const name = text("name", raw.name, MAX_NAME_LEN, true);
  const description = text("description", raw.description, MAX_DESCRIPTION_LEN, false);
  const author = text("author", raw.author, MAX_NAME_LEN, false);
  const pluginVersion = string(raw.version, "version").trim();
  if (!validSemver(pluginVersion)) throw invalid(`version "${raw.version}" is not semver`);
  only(raw.engines, ["ravelon"], "engines");
  const range = string(raw.engines.ravelon, "engines.ravelon").trim();
  if (range.length > 64) throw invalid("engines.ravelon is too long");
  if (!validSemverRange(range)) throw invalid(`engines.ravelon "${raw.engines.ravelon}" is not a semver range`);

  const c = raw.contributes ?? {};
  only(c, ["themes", "commands", "panels", ...(v2 ? ["pages", "panes", "locales"] : [])], "contributes");
  const themesRaw = list(c.themes, "contributes.themes");
  const commandsRaw = list(c.commands, "contributes.commands");
  const panelsRaw = list(c.panels, "contributes.panels");
  const pagesRaw = list(c.pages, "contributes.pages");
  const panesRaw = list(c.panes, "contributes.panes");
  if (themesRaw.length > MAX_THEMES || commandsRaw.length > MAX_COMMANDS || panelsRaw.length > MAX_PANELS) {
    throw invalid("it contributes too many themes, commands or panels");
  }
  if (pagesRaw.length > MAX_PAGES) throw invalid("it contributes more than 3 pages");
  if (panesRaw.length > MAX_PANES) throw invalid("it contributes more than 10 panes");
  for (const item of [...themesRaw, ...commandsRaw, ...panelsRaw, ...pagesRaw, ...panesRaw]) {
    if (!isObject(item)) throw invalid("every contribution must be an object");
  }
  unique(
    "theme",
    themesRaw.map((t) => t.id),
  );
  unique(
    "command",
    commandsRaw.map((t) => t.id),
  );
  unique(
    "panel",
    panelsRaw.map((t) => t.id),
  );
  unique(
    "page",
    pagesRaw.map((t) => t.id),
  );
  unique(
    "pane",
    panesRaw.map((t) => t.id),
  );
  const themes = themesRaw.map(checkTheme);

  const panels = panelsRaw.map((panel) => {
    only(panel, ["id", "title", "entry"], "panel");
    if (!validContributionId(panel.id)) throw invalid(`panel id "${panel.id}" is not valid`);
    return {
      id: panel.id,
      title: text("panel title", panel.title, MAX_NAME_LEN, true),
      entry: checkEntry("panel", panel.id, panel.entry, fileSet),
    };
  });
  const pages = pagesRaw.map((page) => {
    only(page, ["id", "title", "icon", "entry"], "page");
    if (!validContributionId(page.id)) throw invalid(`page id "${page.id}" is not valid`);
    const icon = page.icon === undefined ? "puzzle" : string(page.icon, `page "${page.id}" icon`);
    return {
      id: page.id,
      title: text("page title", page.title, MAX_NAME_LEN, true),
      icon: PAGE_ICONS.includes(icon) ? icon : "puzzle",
      requestedIcon: icon,
      entry: checkEntry("page", page.id, page.entry, fileSet),
    };
  });
  const panes = panesRaw.map((pane) => {
    only(pane, ["id", "title", "entry"], "pane");
    if (!validContributionId(pane.id)) throw invalid(`pane id "${pane.id}" is not valid`);
    return {
      id: pane.id,
      title: text("pane title", pane.title, MAX_NAME_LEN, true),
      entry: checkEntry("pane", pane.id, pane.entry, fileSet),
    };
  });
  const locales = v2 && c.locales !== undefined ? checkLocales(c.locales) : undefined;

  const commands = commandsRaw.map((command) => {
    only(command, ["id", "title", "runs", "opensPanel", "keybinding"], "command");
    if (!validContributionId(command.id)) throw invalid(`command id "${command.id}" is not valid`);
    const title = text("command title", command.title, MAX_NAME_LEN, true);
    const runs = command.runs;
    const opensPanel = command.opensPanel;
    if (runs !== undefined && opensPanel === undefined) {
      if (!RUNNABLE_COMMANDS.includes(runs)) throw invalid(`command "${command.id}" runs "${runs}", which plugins cannot run`);
    } else if (runs === undefined && opensPanel !== undefined) {
      if (!panels.some((panel) => panel.id === opensPanel)) {
        throw invalid(`command "${command.id}" opens panel "${opensPanel}", which the plugin does not have`);
      }
    } else {
      throw invalid(`command "${command.id}" needs exactly one of runs or opensPanel`);
    }
    if (command.keybinding !== undefined && !validKeybinding(command.keybinding)) {
      throw invalid(
        `command "${command.id}" keybinding "${command.keybinding}" must be Mod with Alt or Shift and a letter, digit or F-key`,
      );
    }
    return {
      id: command.id,
      title,
      ...(runs !== undefined ? { runs } : {}),
      ...(opensPanel !== undefined ? { opensPanel } : {}),
      ...(command.keybinding !== undefined ? { keybinding: command.keybinding } : {}),
    };
  });

  let network;
  if (v2 && raw.network !== undefined) {
    only(raw.network, ["hosts", "userOrigins"], "network");
    const hosts = list(raw.network.hosts, "network.hosts");
    if (hosts.length > MAX_NETWORK_HOSTS) throw invalid("network.hosts lists more than 20 origins");
    const origins = hosts.map((host) => {
      const origin = normalizeOrigin(host);
      if (!origin) throw invalid(`network host "${host}" must be https://host[:port]`);
      return origin;
    });
    unique("network host", origins);
    if (raw.network.userOrigins !== undefined && typeof raw.network.userOrigins !== "boolean") {
      throw invalid("network.userOrigins must be true or false");
    }
    network = { hosts: origins, userOrigins: raw.network.userOrigins === true };
  }

  const known = v2 ? V2_CAPABILITIES : V1_CAPABILITIES;
  const capabilities = [];
  for (const capability of list(raw.capabilities, "capabilities")) {
    if (!known.includes(capability)) throw invalid(`capability "${capability}" is not known`);
    if (capabilities.includes(capability)) throw invalid(`capability "${capability}" is listed twice`);
    capabilities.push(capability);
  }
  const frames = panels.length + pages.length + panes.length;
  if (capabilities.length && !frames) throw invalid("capabilities are for panels, and it has none");
  if (capabilities.some((capability) => capability.startsWith("net:")) && !(network && (network.hosts.length || network.userOrigins))) {
    throw invalid("net capabilities need network.hosts or network.userOrigins");
  }

  const level = frames ? "panel" : commands.length ? "declarative" : "data";
  return {
    manifestVersion: version,
    id: raw.id,
    name,
    version: pluginVersion,
    description,
    author,
    engines: { ravelon: range },
    contributes: { themes, commands, panels, pages, panes, ...(locales ? { locales } : {}) },
    ...(network ? { network } : {}),
    capabilities: [...capabilities].sort(),
    level,
  };
}
