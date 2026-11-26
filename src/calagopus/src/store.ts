/**
 * The plugin's state in this frame: the connected panels (plugin storage;
 * the keys are secret slots Ravelon keeps), each panel's server list with
 * its paging, and the last known live state of servers. A port of
 * ravelon-app's `src/calagopus/store.ts` onto the bridge.
 *
 * Several frames (the page, workspace panes, the tool panel) each have
 * their own copy; the configuration is read again from storage whenever a
 * frame becomes visible.
 */
import { net, palette, type SavedHost, hosts as savedHosts, secrets, storage } from "@ravelon/plugin-sdk";
import { useSyncExternalStore } from "react";
import { approvalUrl, cleanLabel, keySlot, MAX_FAVORITES, MAX_NODE_LINKS, MAX_PANELS, NO_EXTRA_ACCESS, normalizePanelUrl } from "./checks";
import { PanelClient } from "./client";
import { i18n } from "./i18n";
import { paletteEntries } from "./inventory";
import { CalagopusError, type GameServer, type KeyAccess, type PanelConfig, type Problem, problemOf } from "./types";

export function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  const store = {
    get: () => state,
    set(update: Partial<T> | ((current: T) => Partial<T>)) {
      const patch = typeof update === "function" ? update(state) : update;
      state = { ...state, ...patch };
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return store;
}

export function useStore<T extends object, S>(store: ReturnType<typeof createStore<T>>, select: (state: T) => S): S {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}

export type LoadPhase = "idle" | "loading" | "ready" | "error";

/** One panel's server list (`PanelServers` in the reference store). */
export interface PanelServers {
  phase: LoadPhase;
  servers: GameServer[];
  total: number | null;
  nextPage: number | null;
  fetching: boolean;
  problem: Problem | null;
  error: string | null;
}

export const EMPTY_LIST: PanelServers = {
  phase: "idle",
  servers: [],
  total: null,
  nextPage: null,
  fetching: false,
  problem: null,
  error: null,
};
/** Pages (of 100) read without asking: 20,000 servers per panel. */
export const AUTO_PAGES = 200;
const LIVE_LOOKUPS = 60;
const LIVE_PARALLEL = 4;

interface State {
  phase: LoadPhase;
  panels: PanelConfig[];
  /** A key is stored for the panel. */
  keys: Record<string, boolean>;
  lists: Record<string, PanelServers>;
  /** `panelId/serverUuid` → `running`, `offline` … */
  live: Record<string, string>;
  hosts: SavedHost[] | null;
}

export const store = createStore<State>({ phase: "idle", panels: [], keys: {}, lists: {}, live: {}, hosts: null });
export const liveKey = (panelId: string, server: string) => `${panelId}/${server}`;

const clients = new Map<string, PanelClient>();

export function client(panelId: string): PanelClient {
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (!panel) throw new CalagopusError("panelNotFound");
  let existing = clients.get(panelId);
  if (!existing || existing.base !== panel.url) {
    existing = new PanelClient(panel.id, panel.url, (url, init) => net.fetch(url, init));
    clients.set(panelId, existing);
  }
  return existing;
}

export const panelOrigin = (panel: Pick<PanelConfig, "url">) => new URL(panel.url).origin;

const PANELS_KEY = "panels";
const panelKey = (id: string) => `panel.${id}`;

function normalizeConfig(raw: Partial<PanelConfig> & { id: string; url: string }): PanelConfig {
  return {
    id: raw.id,
    label: raw.label ?? raw.url,
    url: raw.url,
    ...(raw.account ? { account: raw.account } : {}),
    admin: Boolean(raw.admin),
    favorites: Array.isArray(raw.favorites) ? raw.favorites.slice(0, MAX_FAVORITES) : [],
    nodeHosts: raw.nodeHosts && typeof raw.nodeHosts === "object" ? raw.nodeHosts : {},
    access: { ...NO_EXTRA_ACCESS, ...(raw.access ?? {}) },
  };
}

async function savePanel(panel: PanelConfig) {
  await storage.setJSON(panelKey(panel.id), panel);
  store.set((state) => ({ panels: state.panels.map((item) => (item.id === panel.id ? panel : item)) }));
}

async function saveOrder(panels: PanelConfig[]) {
  await storage.setJSON(
    PANELS_KEY,
    panels.map((panel) => panel.id),
  );
}

/** Reads the panels from storage and which have a key. */
export async function loadPanels(): Promise<void> {
  if (store.get().phase === "idle") store.set({ phase: "loading" });
  try {
    const ids = await storage.getJSON<string[]>(PANELS_KEY, []);
    const panels: PanelConfig[] = [];
    for (const id of ids) {
      const raw = await storage.getJSON<(Partial<PanelConfig> & { id: string; url: string }) | null>(panelKey(id), null);
      if (raw?.id === id && typeof raw.url === "string") panels.push(normalizeConfig(raw));
    }
    const keys: Record<string, boolean> = {};
    await Promise.all(
      panels.map(async (panel) => {
        keys[panel.id] = await secrets.has(keySlot(panel.id)).catch(() => false);
      }),
    );
    store.set((state) => {
      const lists = { ...state.lists };
      for (const id of Object.keys(lists)) if (!panels.some((panel) => panel.id === id)) delete lists[id];
      return { phase: "ready", panels, keys, lists };
    });
  } catch {
    store.set({ phase: "error" });
  }
}

function randomId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Asks Ravelon for the panel's origin; `false` when the person said no. */
export async function allowPanelOrigin(url: string): Promise<boolean> {
  const origin = new URL(url).origin;
  const { granted } = await net.requestAccess({ origins: [origin], reason: i18n.t("calagopus.access.panelReason") });
  return granted.includes(origin);
}

export async function addPanel(label: string, rawUrl: string): Promise<PanelConfig> {
  const url = normalizePanelUrl(rawUrl);
  const { panels } = store.get();
  if (panels.length >= MAX_PANELS) throw new CalagopusError("limit");
  const host = new URL(url).host;
  const panel = normalizeConfig({ id: randomId(), label: cleanLabel(label, host), url });
  if (!(await allowPanelOrigin(url))) throw new CalagopusError("cancelled");
  await storage.setJSON(panelKey(panel.id), panel);
  const next = [...store.get().panels, panel];
  await saveOrder(next);
  store.set((state) => ({ panels: next, keys: { ...state.keys, [panel.id]: false } }));
  return panel;
}

export async function renamePanel(panelId: string, label: string): Promise<void> {
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (!panel) throw new CalagopusError("panelNotFound");
  await savePanel({ ...panel, label: cleanLabel(label, new URL(panel.url).host) });
}

const loads = new Map<string, number>();
const nextLoad = (panelId: string) => {
  const id = (loads.get(panelId) ?? 0) + 1;
  loads.set(panelId, id);
  return id;
};

export async function removePanel(panelId: string): Promise<void> {
  nextLoad(panelId);
  cancelKeyRequest(panelId);
  await secrets.delete(keySlot(panelId)).catch(() => {});
  await storage.delete(panelKey(panelId));
  const next = store.get().panels.filter((panel) => panel.id !== panelId);
  await saveOrder(next);
  clients.delete(panelId);
  store.set((state) => {
    const lists = { ...state.lists };
    delete lists[panelId];
    const keys = { ...state.keys };
    delete keys[panelId];
    return { panels: next, lists, keys };
  });
  for (const fn of forgetListeners) fn(panelId);
  updatePalette();
}

/** Called when a panel's key changes or the panel goes: what was read with the old key is dropped. */
const forgetListeners = new Set<(panelId: string) => void>();
export function onForgetPanel(fn: (panelId: string) => void) {
  forgetListeners.add(fn);
  return () => forgetListeners.delete(fn);
}

/** Checks the stored key: the account name and admin flag, or why it does not work. */
export async function verifyKey(panelId: string): Promise<PanelConfig> {
  const account = await client(panelId).account();
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (!panel) throw new CalagopusError("panelNotFound");
  const next = { ...panel, account: account.username, admin: account.admin };
  await savePanel(next);
  return next;
}

/** The panel's approval page in the system browser; the key comes back to Ravelon, never to this frame. */
export async function connectInBrowser(panelId: string, access: KeyAccess = NO_EXTRA_ACCESS): Promise<PanelConfig> {
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (!panel) throw new CalagopusError("panelNotFound");
  const { stored } = await secrets.approveInBrowser(keySlot(panelId), {
    origin: panelOrigin(panel),
    url: approvalUrl(panel.url, access),
    callbackParam: "callback_url",
    valueParam: "key",
  });
  if (!stored) throw new CalagopusError("cancelled");
  return afterNewKey(panelId, access);
}

/** Ravelon's own dialog for a key the person copied. */
export async function connectWithPrompt(panelId: string, access: KeyAccess = NO_EXTRA_ACCESS): Promise<PanelConfig> {
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (!panel) throw new CalagopusError("panelNotFound");
  const { stored } = await secrets.prompt(keySlot(panelId), {
    origin: panelOrigin(panel),
    label: i18n.t("calagopus.key.promptLabel", { panel: panel.label }),
    help: i18n.t("calagopus.key.promptHelp"),
  });
  if (!stored) throw new CalagopusError("cancelled");
  return afterNewKey(panelId, access);
}

async function afterNewKey(panelId: string, access: KeyAccess): Promise<PanelConfig> {
  nextLoad(panelId);
  for (const fn of forgetListeners) fn(panelId);
  store.set((state) => ({ keys: { ...state.keys, [panelId]: true }, lists: { ...state.lists, [panelId]: EMPTY_LIST } }));
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (panel) await savePanel({ ...panel, access });
  const verified = await verifyKey(panelId);
  void refreshServers(panelId);
  return verified;
}

export function cancelKeyRequest(panelId: string) {
  void secrets.cancel(keySlot(panelId)).catch(() => {});
}

export async function forgetKey(panelId: string): Promise<void> {
  nextLoad(panelId);
  await secrets.delete(keySlot(panelId));
  for (const fn of forgetListeners) fn(panelId);
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (panel) await savePanel({ ...panel, account: undefined, admin: false });
  store.set((state) => ({ keys: { ...state.keys, [panelId]: false }, lists: { ...state.lists, [panelId]: EMPTY_LIST } }));
  updatePalette();
}

// ---- Server lists

const putList = (panelId: string, update: (list: PanelServers) => PanelServers) =>
  store.set((state) => ({ lists: { ...state.lists, [panelId]: update(state.lists[panelId] ?? EMPTY_LIST) } }));

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function readPages(panelId: string, load: number, budget: number) {
  const current = () => loads.get(panelId) === load;
  for (let left = budget; left > 0; left -= 1) {
    const page = store.get().lists[panelId]?.nextPage;
    if (!page || !current()) break;
    try {
      const result = await client(panelId).serversPage(page);
      if (!current()) return;
      putList(panelId, (list) => {
        const seen = new Set(list.servers.map((server) => server.uuid));
        // A server created or deleted while paging shifts the pages: never show one twice.
        const fresh = result.servers.filter((server) => !seen.has(server.uuid));
        return {
          ...list,
          servers: fresh.length ? [...list.servers, ...fresh] : list.servers,
          total: result.total,
          nextPage: result.hasMore ? page + 1 : null,
        };
      });
    } catch (error) {
      if (!current()) return;
      putList(panelId, (list) => ({ ...list, fetching: false, problem: problemOf(error), error: errorText(error) }));
      return;
    }
  }
  if (current()) putList(panelId, (list) => ({ ...list, fetching: false }));
  updatePalette();
}

async function lookupLive(panelId: string, servers: GameServer[], load: number) {
  const queue = servers.filter((server) => !server.suspended && !server.status).slice(0, LIVE_LOOKUPS);
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      if (loads.get(panelId) !== load) return;
      try {
        const usage = await client(panelId).resources(next.uuid);
        if (usage.state) setLive(panelId, next.uuid, usage.state);
      } catch {
        // The list still shows the server; its state stays unknown.
      }
    }
  };
  await Promise.all(Array.from({ length: LIVE_PARALLEL }, worker));
}

/** Reads the list again from the first page. */
export async function refreshServers(panelId: string, options: { live?: boolean } = {}): Promise<void> {
  if (!store.get().keys[panelId]) return;
  const load = nextLoad(panelId);
  const before = store.get().lists[panelId] ?? EMPTY_LIST;
  putList(panelId, () => ({ ...before, phase: "loading", fetching: false, problem: null, error: null }));
  try {
    const first = await client(panelId).serversPage(1);
    if (loads.get(panelId) !== load) return;
    putList(panelId, () => ({
      phase: "ready",
      servers: first.servers,
      total: first.total,
      nextPage: first.hasMore ? 2 : null,
      fetching: first.hasMore,
      problem: null,
      error: null,
    }));
    updatePalette();
    if (options.live !== false) void lookupLive(panelId, first.servers, load);
    if (first.hasMore) await readPages(panelId, load, AUTO_PAGES - 1);
  } catch (error) {
    if (loads.get(panelId) !== load) return;
    putList(panelId, () => ({ ...before, phase: "error", fetching: false, problem: problemOf(error), error: errorText(error) }));
  }
}

/** Goes on after a stop, a failed page or the page limit. */
export async function loadMoreServers(panelId: string): Promise<void> {
  const list = store.get().lists[panelId];
  if (list?.phase !== "ready" || list.fetching || list.nextPage === null) return;
  const load = nextLoad(panelId);
  putList(panelId, (current) => ({ ...current, fetching: true, problem: null, error: null }));
  await readPages(panelId, load, AUTO_PAGES);
}

/** Stops reading further pages; what is loaded stays. */
export function stopServers(panelId: string) {
  if (!store.get().lists[panelId]?.fetching) return;
  nextLoad(panelId);
  putList(panelId, (list) => ({ ...list, fetching: false }));
}

export function setLive(panelId: string, server: string, state: string) {
  const key = liveKey(panelId, server);
  if (store.get().live[key] === state) return;
  store.set((current) => ({ live: { ...current.live, [key]: state } }));
}

/** Loads every panel that has a key and has no list yet. */
export function ensureLists() {
  const { panels, keys, lists } = store.get();
  for (const panel of panels) if (keys[panel.id] && (lists[panel.id]?.phase ?? "idle") === "idle") void refreshServers(panel.id);
}

export async function setFavorite(panelId: string, server: string, favorite: boolean): Promise<void> {
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (!panel) throw new CalagopusError("panelNotFound");
  const rest = panel.favorites.filter((uuid) => uuid !== server);
  if (favorite && rest.length >= MAX_FAVORITES) throw new CalagopusError("limit");
  await savePanel({ ...panel, favorites: favorite ? [...rest, server] : rest });
  updatePalette();
}

/** Links a node to a saved SSH host (`hosts.list` id), or unlinks it with `null`. */
export async function linkNode(panelId: string, node: string, hostId: string | null): Promise<void> {
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (!panel) throw new CalagopusError("panelNotFound");
  const nodeHosts = { ...panel.nodeHosts };
  if (hostId) nodeHosts[node] = hostId;
  else delete nodeHosts[node];
  if (Object.keys(nodeHosts).length > MAX_NODE_LINKS) throw new CalagopusError("limit");
  await savePanel({ ...panel, nodeHosts });
}

/** Saved SSH hosts (`hosts:read`), read once per frame and again on demand. */
export async function loadHosts(force = false): Promise<SavedHost[]> {
  const known = store.get().hosts;
  if (known && !force) return known;
  try {
    const list = await savedHosts.list();
    store.set({ hosts: list });
    return list;
  } catch {
    store.set({ hosts: [] });
    return [];
  }
}

// ---- Palette

let paletteTimer: ReturnType<typeof setTimeout> | null = null;
let paletteEnabled = false;

/** Only one kind of frame keeps the palette current (the page, else the tool panel). */
export function enablePalette() {
  paletteEnabled = true;
  updatePalette();
}

/** The command palette's game servers: all of a small inventory, favourites of a large one. */
export function updatePalette() {
  if (!paletteEnabled) return;
  if (paletteTimer) clearTimeout(paletteTimer);
  paletteTimer = setTimeout(() => {
    paletteTimer = null;
    const { panels, lists } = store.get();
    const entries = paletteEntries(panels, lists);
    const many = panels.length > 1;
    const items = entries.slice(0, 500).map(({ panelId, server }) => ({
      id: `${panelId}.${server.uuid}`,
      title: i18n.t("commandPalette.openGameServer", { name: server.name }),
      subtitle: [server.nodeName, many ? panels.find((panel) => panel.id === panelId)?.label : ""].filter(Boolean).join(" · "),
      keywords: [server.uuidShort, server.egg, server.nodeName].filter(Boolean),
      action: {
        openPane: "server",
        params: { panelId, server: server.uuid, name: server.name, uuidShort: server.uuidShort },
        title: server.name,
      },
    }));
    void palette.setItems(items).catch(() => {});
  }, 400);
}

export function hasKey(panelId: string) {
  return Boolean(store.get().keys[panelId]);
}
