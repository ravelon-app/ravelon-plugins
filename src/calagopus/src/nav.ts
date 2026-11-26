/**
 * Where the Game servers page is: the dashboard scope with its search,
 * filter and scroll position, or a server with its section. Leaving a
 * server restores the list as it was.
 */
import type { StatusFilter } from "./model";
import { createStore } from "./store";

export type DashboardScope =
  | { kind: "all" }
  | { kind: "favorites" }
  | { kind: "panel"; panelId: string }
  | { kind: "nodes" }
  | { kind: "node"; panelId: string; key: string }
  | { kind: "users" };

export type ServerSection = "console" | "overview" | "files" | "backups" | "users" | "network";
export const SECTIONS: ServerSection[] = ["console", "overview", "files", "backups", "users", "network"];

export interface ServerTarget {
  panelId: string;
  server: string;
  name: string;
  uuidShort: string;
}

interface NavState {
  scope: DashboardScope;
  query: string;
  filter: StatusFilter;
  scrollTop: number;
  active: ServerTarget | null;
  section: ServerSection;
}

export const nav = createStore<NavState>({
  scope: { kind: "all" },
  query: "",
  filter: "all",
  scrollTop: 0,
  active: null,
  section: "console",
});

export function enterServer(target: ServerTarget, section: ServerSection = "console") {
  nav.set({ active: target, section });
}

/** Another server, keeping the section (the server switcher). */
export function switchServer(target: ServerTarget) {
  nav.set({ active: target });
}

export function leaveServer() {
  nav.set({ active: null });
}

/** Page params (`workspace.openPage` or a palette item) that name a server. */
export function targetFromParams(params: unknown): ServerTarget | null {
  if (!params || typeof params !== "object") return null;
  const raw = params as Record<string, unknown>;
  if (typeof raw.panelId !== "string" || typeof raw.server !== "string") return null;
  return {
    panelId: raw.panelId,
    server: raw.server,
    name: typeof raw.name === "string" ? raw.name : raw.server.slice(0, 8),
    uuidShort: typeof raw.uuidShort === "string" ? raw.uuidShort : raw.server.slice(0, 8),
  };
}

export function sectionFromParams(params: unknown): ServerSection | null {
  const raw = params && typeof params === "object" ? (params as Record<string, unknown>).section : null;
  return typeof raw === "string" && (SECTIONS as string[]).includes(raw) ? (raw as ServerSection) : null;
}
