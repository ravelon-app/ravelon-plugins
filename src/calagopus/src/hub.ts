/**
 * The consoles this frame shows, outside React: one `ConsoleSession` per
 * server, shared by the console, overview and backups views and kept for a
 * moment after the last view goes so switching sections keeps the stream
 * and its scrollback. Across frames the socket itself is shared by Ravelon
 * (`share: <server uuid>`).
 */
import { net } from "@ravelon/plugin-sdk";
import { useSyncExternalStore } from "react";
import { type ConsoleEvent, type ConsoleProblem, ConsoleSession } from "./console";
import { i18n } from "./i18n";
import { client, setLive } from "./store";
import type { Resources } from "./types";

export type ConsolePhase = "connecting" | "connected" | "reconnecting" | "closed";

export interface ConsoleSnapshot {
  phase: ConsolePhase;
  problem: ConsoleProblem | null;
  /** Live state from Wings. */
  state: string | null;
  stats: Resources | null;
  /** Counts refused commands, so a view can show a notice for each. */
  denied: number;
  /** Bumped on every output, so views can follow the lines. */
  revision: number;
}

type BackupEvent = Extract<ConsoleEvent, { kind: "backup" }>;

interface Live {
  key: string;
  panelId: string;
  server: string;
  session: ConsoleSession | null;
  users: number;
  snapshot: ConsoleSnapshot;
  lines: string[];
  listeners: Set<() => void>;
  backups: Set<(event: BackupEvent) => void>;
  linger: ReturnType<typeof setTimeout> | null;
}

const MAX_LINES = 5_000;
const LINGER_MS = 15_000;
const consoles = new Map<string, Live>();
const INITIAL: ConsoleSnapshot = { phase: "connecting", problem: null, state: null, stats: null, denied: 0, revision: 0 };

const keyOf = (panelId: string, server: string) => `${panelId}/${server}`;

let granted: Set<string> | null = null;

/** Grants the node's origin, asking the person once; batch grants come from `allowNodeOrigins`. */
export async function allowOrigin(origin: string): Promise<boolean> {
  if (!granted) granted = new Set(await net.origins().catch(() => []));
  if (granted.has(origin)) return true;
  const answer = await net.requestAccess({ origins: [origin], reason: i18n.t("calagopus.access.nodeReason") });
  for (const item of answer.granted) granted.add(item);
  return granted.has(origin);
}

/** Asks once for several node origins (≤ 20 per dialog). Resolves the ones granted. */
export async function allowNodeOrigins(origins: string[]): Promise<string[]> {
  if (!granted) granted = new Set(await net.origins().catch(() => []));
  const missing = [...new Set(origins)].filter((origin) => !granted?.has(origin));
  for (let index = 0; index < missing.length; index += 20) {
    const answer = await net.requestAccess({ origins: missing.slice(index, index + 20), reason: i18n.t("calagopus.access.nodeReason") });
    for (const item of answer.granted) granted.add(item);
  }
  return origins.filter((origin) => granted?.has(origin));
}

export function forgetGrants() {
  granted = null;
}

function patch(live: Live, change: Partial<ConsoleSnapshot>) {
  live.snapshot = { ...live.snapshot, ...change };
  for (const listener of live.listeners) listener();
}

function handle(live: Live, event: ConsoleEvent) {
  switch (event.kind) {
    case "connection":
      patch(live, { phase: event.state, problem: null });
      return;
    case "output":
      live.lines.push(...event.lines);
      if (live.lines.length > MAX_LINES) live.lines.splice(0, live.lines.length - MAX_LINES);
      patch(live, { revision: live.snapshot.revision + 1 });
      return;
    case "status":
      setLive(live.panelId, live.server, event.state);
      patch(live, { state: event.state });
      return;
    case "stats":
      if (event.stats.state) setLive(live.panelId, live.server, event.stats.state);
      patch(live, { stats: event.stats, state: event.stats.state || live.snapshot.state });
      return;
    case "backup":
      for (const listener of live.backups) listener(event);
      return;
    case "denied":
      patch(live, { denied: live.snapshot.denied + 1 });
      return;
    case "closed":
      live.session = null;
      patch(live, { phase: "closed", problem: event.problem ?? null });
  }
}

function start(live: Live) {
  const session = new ConsoleSession({ client: client(live.panelId), server: live.server, allowOrigin }, (event) => {
    if (live.session === session) handle(live, event);
  });
  live.session = session;
  patch(live, { phase: "connecting", problem: null });
  session.start();
}

function entry(panelId: string, server: string): Live {
  const key = keyOf(panelId, server);
  let live = consoles.get(key);
  if (!live) {
    live = {
      key,
      panelId,
      server,
      session: null,
      users: 0,
      snapshot: INITIAL,
      lines: [],
      listeners: new Set(),
      backups: new Set(),
      linger: null,
    };
    consoles.set(key, live);
  }
  return live;
}

function acquire(panelId: string, server: string): Live {
  const live = entry(panelId, server);
  if (live.linger) {
    clearTimeout(live.linger);
    live.linger = null;
  }
  live.users += 1;
  if (!live.session && live.snapshot.phase !== "closed") start(live);
  return live;
}

function release(live: Live) {
  live.users -= 1;
  if (live.users > 0) return;
  live.linger = setTimeout(() => {
    if (live.users > 0) return;
    void live.session?.stop();
    live.session = null;
    consoles.delete(live.key);
  }, LINGER_MS);
}

/** Keeps the server's console open while the caller holds it. */
export function hold(panelId: string, server: string): () => void {
  const live = acquire(panelId, server);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    release(live);
  };
}

export function snapshot(panelId: string, server: string): ConsoleSnapshot {
  return consoles.get(keyOf(panelId, server))?.snapshot ?? INITIAL;
}

export function lines(panelId: string, server: string): readonly string[] {
  return consoles.get(keyOf(panelId, server))?.lines ?? [];
}

export function clearLines(panelId: string, server: string) {
  const live = consoles.get(keyOf(panelId, server));
  if (!live) return;
  live.lines = [];
  patch(live, { revision: live.snapshot.revision + 1 });
}

export async function sendCommand(panelId: string, server: string, command: string): Promise<void> {
  const live = consoles.get(keyOf(panelId, server));
  if (!live?.session) throw new Error(i18n.t("calagopus.console.disconnected"));
  await live.session.send(command);
}

/** Connects again after the console ended. */
export function reconnect(panelId: string, server: string) {
  const live = consoles.get(keyOf(panelId, server));
  if (!live || live.session) return;
  start(live);
}

export function onBackup(panelId: string, server: string, listener: (event: BackupEvent) => void): () => void {
  const live = acquire(panelId, server);
  live.backups.add(listener);
  return () => {
    live.backups.delete(listener);
    release(live);
  };
}

/** Closes every console of a panel: its key changed or it was removed. */
export function closePanel(panelId: string) {
  for (const live of [...consoles.values()]) {
    if (live.panelId !== panelId) continue;
    void live.session?.stop();
    live.session = null;
    patch(live, { phase: "closed", problem: null });
  }
}

/** The console's snapshot, re-rendering on every change. */
export function useConsole(panelId: string, server: string): ConsoleSnapshot {
  return useSyncExternalStore(
    (listener) => {
      const live = entry(panelId, server);
      live.listeners.add(listener);
      return () => live.listeners.delete(listener);
    },
    () => snapshot(panelId, server),
  );
}
