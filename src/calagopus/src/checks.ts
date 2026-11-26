/**
 * Checks every value from the interface passes before it reaches a panel,
 * and the key approval request: a port of ravelon-app's
 * `src-tauri/src/calagopus/model.rs` and `key.rs`. Ravelon checks origins,
 * schemes and secrets again in Rust; these keep the plugin from asking for
 * anything it should not.
 */
import { CalagopusError, type KeyAccess, type PanelSection } from "./types";

export const MAX_PANELS = 20;
export const MAX_LABEL_CHARS = 80;
export const MAX_FAVORITES = 500;
export const MAX_NODE_LINKS = 200;
export const MAX_PATH_BYTES = 4096;
export const MAX_COMMAND_BYTES = 4096;
export const MAX_BACKUP_NAME_CHARS = 255;
export const MAX_SEARCH_CHARS = 100;
export const MAX_GRANTS = 300;
/** Largest file the editor opens (the panel has its own limit as well). */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

// biome-ignore lint/suspicious/noControlCharactersInRegex: checking for control characters is the point
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const bytes = (text: string) => new TextEncoder().encode(text).length;

export function isLoopbackHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, "");
  return name === "localhost" || name === "::1" || /^127(?:\.\d{1,3}){3}$/.test(name);
}

/**
 * A panel's base URL: `https://`, or `http://` to this computer only (a
 * test panel); a host, no credentials, query or fragment, no trailing
 * slash. A bare host gets `https://`.
 */
export function normalizePanelUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || CONTROL.test(trimmed)) throw new CalagopusError("invalidUrl");
  const withScheme = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new CalagopusError("invalidUrl");
  }
  if (!url.hostname || url.username || url.password || url.search || url.hash || /[?#]/.test(withScheme)) {
    throw new CalagopusError("invalidUrl");
  }
  if (url.protocol === "http:") {
    if (!isLoopbackHost(url.hostname)) throw new CalagopusError("insecureUrl");
  } else if (url.protocol !== "https:") {
    throw new CalagopusError("invalidUrl");
  }
  return url.toString().replace(/\/+$/, "");
}

/** The console socket the panel hands out: `wss://`, or `ws://` only to this computer. */
export function checkSocketUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new CalagopusError("invalidResponse");
  }
  if (!url.hostname || url.username || url.password) throw new CalagopusError("invalidResponse");
  if (url.protocol === "wss:") return url;
  if (url.protocol === "ws:") {
    if (isLoopbackHost(url.hostname)) return url;
    throw new CalagopusError("insecureUrl");
  }
  throw new CalagopusError("invalidResponse");
}

/**
 * The origin a socket URL is granted under: Ravelon grants origins in
 * their `https://` (or loopback `http://`) form, so `wss://node:8080`
 * is asked for as `https://node:8080`.
 */
export function socketGrantOrigin(url: URL): string {
  const scheme = url.protocol === "wss:" ? "https:" : "http:";
  return `${scheme}//${url.host}`;
}

export function cleanLabel(raw: string, fallback: string): string {
  const label = raw.trim() || fallback.trim();
  if (!label || [...label].length > MAX_LABEL_CHARS || CONTROL.test(label)) throw new CalagopusError("invalidInput");
  return label;
}

/** A server or node UUID in its canonical 8-4-4-4-12 form, lower case. */
export function checkUuid(raw: string): string {
  const value = raw.trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)) throw new CalagopusError("invalidInput");
  return value;
}

/** A path inside a server's file system: absolute, no `..` segment, no control characters. */
export function checkPath(raw: string): string {
  const path = raw || "/";
  if (!path.startsWith("/") || bytes(path) > MAX_PATH_BYTES || CONTROL.test(path) || path.split("/").some((segment) => segment === "..")) {
    throw new CalagopusError("invalidInput");
  }
  return path;
}

export function checkEmail(raw: string): string {
  const email = raw.trim();
  const parts = email.split("@");
  if (
    email.length > 254 ||
    parts.length !== 2 ||
    !parts[0] ||
    !parts[1] ||
    !parts[1].includes(".") ||
    /\s/.test(email) ||
    CONTROL.test(email)
  ) {
    throw new CalagopusError("invalidInput");
  }
  return email;
}

/** Server permission keys for a subuser: `group.name` each, no duplicates, bounded. */
export function checkPermissions(raw: readonly string[]): string[] {
  if (raw.length > MAX_GRANTS) throw new CalagopusError("invalidInput");
  const list: string[] = [];
  for (const permission of raw) {
    const ok =
      permission.length <= 128 &&
      permission.split(".").length >= 2 &&
      /^[a-z0-9._-]+$/.test(permission) &&
      !permission.split(".").some((part) => part === "");
    if (!ok) throw new CalagopusError("invalidInput");
    if (!list.includes(permission)) list.push(permission);
  }
  return list;
}

/** A console command: one line, not empty, bounded. */
export function checkCommand(raw: string): string {
  const command = raw.replace(/[\r\n]+$/, "");
  if (!command.trim() || bytes(command) > MAX_COMMAND_BYTES || /[\r\n\0]/.test(command)) throw new CalagopusError("invalidInput");
  return command;
}

export function checkBackupName(raw: string | null | undefined): string | null {
  const name = raw?.trim();
  if (!name) return null;
  if ([...name].length > MAX_BACKUP_NAME_CHARS || CONTROL.test(name)) throw new CalagopusError("invalidInput");
  return name;
}

export function checkSearch(raw: string | null | undefined): string | null {
  const search = raw?.trim();
  if (!search) return null;
  if ([...search].length > MAX_SEARCH_CHARS || CONTROL.test(search)) throw new CalagopusError("invalidInput");
  return search;
}

// ---- Key approval (`key.rs`)

/** What Ravelon asks the key to allow. The panel shows the list and the person can narrow it. */
export const USER_PERMISSIONS = ["servers.read"];
export const SERVER_PERMISSIONS = [
  "control.read-console",
  "control.console",
  "control.start",
  "control.stop",
  "control.restart",
  "files.read",
  "files.read-content",
  "files.create",
  "files.update",
  "backups.read",
  "backups.create",
  "allocations.read",
  "subusers.read",
];
/** Only when the person ticks "Manage server users". */
export const SUBUSER_PERMISSIONS = ["subusers.create", "subusers.update", "subusers.delete"];
/** Only when the person ticks panel administration; the panel drops them for a non-administrator. */
export const ADMIN_READ_PERMISSIONS = ["users.read", "servers.read", "nodes.read"];
/** Changing a server's owner needs the admin `servers.update`: its own tick, off by default. */
export const ADMIN_OWNER_PERMISSIONS = ["servers.update"];
export const KEY_NAME = "Ravelon";
export const NO_EXTRA_ACCESS: KeyAccess = { manageUsers: false, admin: false, changeOwners: false };

export function serverPermissions(access: KeyAccess): string[] {
  return [...SERVER_PERMISSIONS, ...(access.manageUsers ? SUBUSER_PERMISSIONS : [])];
}

export function adminPermissions(access: KeyAccess): string[] {
  return [...(access.admin || access.changeOwners ? ADMIN_READ_PERMISSIONS : []), ...(access.changeOwners ? ADMIN_OWNER_PERMISSIONS : [])];
}

/**
 * The panel page that creates the key. Ravelon appends
 * `callback_url=<one-use loopback URL>` (`secrets.approveInBrowser` with
 * `callbackParam: "callback_url"`) and stores what comes back in `key`.
 */
export function approvalUrl(panel: string, access: KeyAccess): string {
  const url = new URL(`${panel}/account/api-keys/create`);
  url.searchParams.append("name", KEY_NAME);
  url.searchParams.append("user_permissions", USER_PERMISSIONS.join(","));
  url.searchParams.append("server_permissions", serverPermissions(access).join(","));
  url.searchParams.append("admin_permissions", adminPermissions(access).join(","));
  return url.toString();
}

/** The secret slot of a panel's key. */
export function keySlot(panelId: string): string {
  return `panel.${panelId}`;
}

// ---- Web panel links (`panelUrl.ts`)

const SHORT_ID = /^[A-Za-z0-9-]{1,64}$/;
const SECTION_TAIL: Record<Exclude<PanelSection, "dashboard" | "apiKeys">, string> = {
  server: "",
  files: "/files",
  backups: "/backups",
  schedules: "/schedules",
  databases: "/databases",
  subusers: "/subusers",
  network: "/network",
  startup: "/startup",
  settings: "/settings",
  activity: "/activity",
};

/**
 * The panel page for `section`, or null when the panel URL or short id is
 * not safe. Never carries a key, token, query or fragment.
 */
export function panelWebUrl(panelUrl: string, serverShort: string | null, section: PanelSection = "dashboard"): string | null {
  const trimmed = panelUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  let base: URL;
  try {
    base = new URL(trimmed);
  } catch {
    return null;
  }
  if (base.username || base.password || base.search || base.hash) return null;
  if (base.protocol === "http:") {
    if (!isLoopbackHost(base.hostname)) return null;
  } else if (base.protocol !== "https:") {
    return null;
  }
  const root = `${base.origin}${base.pathname.replace(/\/+$/, "")}`;
  if (section === "dashboard") return root;
  if (section === "apiKeys") return `${root}/account/api-keys`;
  if (!serverShort || !SHORT_ID.test(serverShort)) return null;
  return `${root}/server/${serverShort}${SECTION_TAIL[section]}`;
}
