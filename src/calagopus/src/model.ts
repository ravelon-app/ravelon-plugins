/**
 * Rules of the Calagopus extension that do not need React: what state a
 * game server is in, which power actions make sense and are granted, how
 * the list sorts and filters, which SSH host may be a node. The panel
 * decides every request itself; these only shape what the interface offers.
 */
import type { SavedHost } from "@ravelon/plugin-sdk";
import type { GameServer as CalagopusServer } from "./types";

/** What the list and the pane show for a server, one state at a time. */
export type ServerPhase =
  | "running"
  | "starting"
  | "stopping"
  | "offline"
  | "installing"
  | "installFailed"
  | "restoring"
  | "restoreFailed"
  | "transferring"
  | "suspended"
  | "unknown";

const LIVE_STATES = new Set(["running", "starting", "stopping", "offline"]);

/**
 * The server's phase: what the panel says about the server itself first
 * (suspended, installing, restoring, transferring), then the live state from
 * Wings, `unknown` until one is known.
 */
export function serverPhase(
  server: Pick<CalagopusServer, "status" | "suspended" | "transferring">,
  live: string | null | undefined,
): ServerPhase {
  if (server.suspended) return "suspended";
  if (server.transferring) return "transferring";
  switch (server.status) {
    case "installing":
      return "installing";
    case "install_failed":
      return "installFailed";
    case "restoring_backup":
      return "restoring";
    case "backup_restore_failed":
      return "restoreFailed";
  }
  return live && LIVE_STATES.has(live) ? (live as ServerPhase) : "unknown";
}

export type DotTone = "success" | "warning" | "danger" | "info" | "idle";

export function phaseTone(phase: ServerPhase): DotTone {
  switch (phase) {
    case "running":
      return "success";
    case "starting":
    case "stopping":
      return "warning";
    case "installing":
    case "restoring":
    case "transferring":
      return "info";
    case "suspended":
    case "installFailed":
    case "restoreFailed":
      return "danger";
    default:
      return "idle";
  }
}

/** The grant `permission` is among the account's, `*` granting all. */
export function hasPermission(permissions: readonly string[], permission: string): boolean {
  return permissions.includes("*") || permissions.includes(permission);
}

export type PowerAction = "start" | "stop" | "restart" | "kill";

export interface PowerChoice {
  action: PowerAction;
  /** Shown but not usable: the phase does not allow it or the grant is missing. */
  disabled: boolean;
  /** The grant is missing (for the tooltip). */
  denied: boolean;
}

const POWER_PERMISSION: Record<PowerAction, string> = {
  start: "control.start",
  stop: "control.stop",
  restart: "control.restart",
  kill: "control.stop",
};

/** Which actions each phase offers (`docs/superpowers/specs/calagopus-ux.md` §4.3). */
const OFFERED: Record<ServerPhase, PowerAction[]> = {
  running: ["restart", "stop", "kill"],
  starting: ["stop", "kill"],
  stopping: ["kill"],
  offline: ["start"],
  unknown: ["start", "restart", "stop"],
  installing: [],
  installFailed: [],
  restoring: [],
  restoreFailed: [],
  transferring: [],
  suspended: [],
};

/** The power actions for the pane's header, with their disabled state. */
export function powerChoices(phase: ServerPhase, permissions: readonly string[], busy: boolean): PowerChoice[] {
  return OFFERED[phase].map((action) => {
    const denied = !hasPermission(permissions, POWER_PERMISSION[action]);
    return { action, denied, disabled: busy || denied };
  });
}

/** Whether the console takes commands now. */
export function consoleInput(
  phase: ServerPhase,
  permissions: readonly string[],
  connected: boolean,
): "ready" | "offline" | "readOnly" | "disconnected" {
  if (!hasPermission(permissions, "control.console")) return "readOnly";
  if (!connected) return "disconnected";
  if (phase !== "running" && phase !== "starting" && phase !== "unknown") return "offline";
  return "ready";
}

export type StatusFilter = "all" | "running" | "stopped" | "problem";

const PROBLEM_PHASES = new Set<ServerPhase>(["suspended", "installFailed", "restoreFailed"]);

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/**
 * The list after the search and the status filter; favourites first, then by
 * name. A collator and a set keep this fast for tens of thousands of servers.
 */
export function visibleServers<T extends CalagopusServer>(
  servers: readonly T[],
  options: { query: string; filter: StatusFilter; favorites: readonly string[]; live: (server: T) => string | null },
): T[] {
  const query = options.query.trim().toLowerCase();
  const matches = (server: T) =>
    !query ||
    [server.name, server.uuidShort, server.uuid, server.nodeName, server.egg, server.description ?? ""].some((field) =>
      field.toLowerCase().includes(query),
    );
  const inFilter = (server: T) => {
    if (options.filter === "all") return true;
    const phase = serverPhase(server, options.live(server));
    if (options.filter === "running") return phase === "running" || phase === "starting";
    if (options.filter === "stopped") return phase === "offline" || phase === "stopping";
    return PROBLEM_PHASES.has(phase);
  };
  const favorite = new Set(options.favorites);
  return servers
    .filter((server) => matches(server) && inFilter(server))
    .sort(
      (a, b) =>
        Number(favorite.has(b.uuid)) - Number(favorite.has(a.uuid)) || byName.compare(a.name, b.name) || a.uuid.localeCompare(b.uuid),
    );
}

/** Lower-case host name of an address, without a port or brackets. */
function hostOf(address: string): string {
  const trimmed = address.trim().toLowerCase();
  if (trimmed.startsWith("[")) return trimmed.slice(1, trimmed.indexOf("]"));
  return trimmed.split(":").length === 2 ? trimmed.split(":")[0] : trimmed;
}

/**
 * Saved SSH hosts that look like the server's node: the same address as its
 * SFTP host, or a name equal to the node name. Only a suggestion; the
 * person links it. `hosts.list` returns SSH hosts only.
 */
export function suggestedNodeHosts(server: Pick<CalagopusServer, "sftpHost" | "nodeName">, hosts: readonly SavedHost[]): SavedHost[] {
  const address = hostOf(server.sftpHost);
  const node = server.nodeName.trim().toLowerCase();
  return hosts.filter((host) => (address && hostOf(host.hostname) === address) || (node && host.name.trim().toLowerCase() === node));
}

/** The folder above `path` ("/" stays "/"). */
export function parentPath(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  const cut = trimmed.lastIndexOf("/");
  return cut <= 0 ? "/" : trimmed.slice(0, cut);
}

export function childPath(directory: string, name: string): string {
  return `${directory.replace(/\/+$/, "")}/${name}`;
}

/** The segments of a path for the breadcrumb, each with the path it opens. */
export function breadcrumb(path: string): { name: string; path: string }[] {
  const parts = path.split("/").filter(Boolean);
  return parts.map((name, index) => ({ name, path: `/${parts.slice(0, index + 1).join("/")}` }));
}

/** Share of a limit in percent, `null` when there is no limit. */
export function percentOf(value: number, limit: number): number | null {
  if (!limit || limit <= 0) return null;
  return Math.min(100, Math.max(0, (value / limit) * 100));
}

/** `warning` at 85 %, `danger` at 95 %. */
export function usageTone(percent: number | null): "normal" | "warning" | "danger" {
  if (percent === null) return "normal";
  if (percent >= 95) return "danger";
  if (percent >= 85) return "warning";
  return "normal";
}

/** A backup's state from its fields. */
export function backupState(backup: { completed?: string | null; isSuccessful: boolean; deletionStatus?: string | null }) {
  if (backup.deletionStatus === "deleting") return "deleting" as const;
  if (!backup.completed) return "running" as const;
  return backup.isSuccessful ? ("done" as const) : ("failed" as const);
}
