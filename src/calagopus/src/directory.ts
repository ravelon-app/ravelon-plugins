/**
 * Who has access to the game servers, and what an administrator's key may
 * read about the panel: each server's subusers, its owner, the panel's
 * accounts and nodes. Everything loads on demand, one request after
 * another, and a refusal stays a refusal: a view shows "not allowed", never
 * a made-up value. A port of ravelon-app's `src/calagopus/directory.ts`.
 */
import { client, createStore, onForgetPanel } from "./store";
import { type NodeCapacity, type OwnedServer, type PanelNode, type PanelUser, type Problem, problemOf, type Subuser } from "./types";

export type Loaded<T> =
  | { phase: "loading"; value?: T }
  | { phase: "ready"; value: T }
  | { phase: "error"; problem: Problem | null; message: string; value?: T };

export interface AdminList<T> {
  items: T[];
  total: number;
  nextPage: number | null;
}

/** Servers whose users the users view reads in one go, one request at a time. */
export const SUBUSER_BATCH = 40;
/** Admin pages read without asking (100 rows each). */
export const ADMIN_AUTO_PAGES = 20;

interface DirectoryState {
  subusers: Record<string, Loaded<Subuser[]>>;
  owners: Record<string, Loaded<AdminList<OwnedServer>>>;
  users: Record<string, Loaded<AdminList<PanelUser>> & { search: string }>;
  nodes: Record<string, Loaded<PanelNode[]>>;
  capacity: Record<string, Loaded<NodeCapacity>>;
}

export const directory = createStore<DirectoryState>({ subusers: {}, owners: {}, users: {}, nodes: {}, capacity: {} });

const generations = new Map<string, number>();
const generation = (panelId: string) => generations.get(panelId) ?? 0;

const failed = <T>(error: unknown, value?: T): Loaded<T> => ({
  phase: "error",
  problem: problemOf(error),
  message: error instanceof Error ? error.message : String(error),
  ...(value !== undefined ? { value } : {}),
});

const inflight = new Map<string, Promise<void>>();
function once(panelId: string, operation: string, work: () => Promise<void>): Promise<void> {
  const key = `${panelId}:${generation(panelId)}:${operation}`;
  const running = inflight.get(key);
  if (running) return running;
  const next = work().finally(() => inflight.delete(key));
  inflight.set(key, next);
  return next;
}

function owner(panelId: string) {
  const id = generation(panelId);
  return () => generation(panelId) === id;
}

export function loadSubusers(panelId: string, server: string, force = false): Promise<void> {
  const key = `${panelId}/${server}`;
  if (!force && directory.get().subusers[key]?.phase === "ready") return Promise.resolve();
  return once(panelId, `subusers:${key}:${force}`, async () => {
    const current = owner(panelId);
    directory.set((state) => ({ subusers: { ...state.subusers, [key]: { phase: "loading", value: state.subusers[key]?.value } } }));
    try {
      const list: Subuser[] = [];
      for (let page = 1; page <= 10; page += 1) {
        const result = await client(panelId).subusers(server, page);
        if (!current()) return;
        list.push(...result.subusers);
        if (!result.hasMore) break;
      }
      if (current()) directory.set((state) => ({ subusers: { ...state.subusers, [key]: { phase: "ready", value: list } } }));
    } catch (error) {
      if (current()) directory.set((state) => ({ subusers: { ...state.subusers, [key]: failed(error, state.subusers[key]?.value) } }));
    }
  });
}

/** Reads the users of up to `SUBUSER_BATCH` servers not read yet. */
export async function scanSubusers(panelId: string, servers: readonly string[]): Promise<void> {
  const current = owner(panelId);
  const todo = servers.filter((server) => !directory.get().subusers[`${panelId}/${server}`]).slice(0, SUBUSER_BATCH);
  for (const server of todo) {
    if (!current()) return;
    await loadSubusers(panelId, server);
    // A revoked key or a missing grant on the key refuses every server alike: stop asking.
    const state = directory.get().subusers[`${panelId}/${server}`];
    if (state?.phase === "error" && (state.problem === "keyRejected" || state.problem === "noKey")) return;
  }
}

export function putSubusers(panelId: string, server: string, list: Subuser[]) {
  directory.set((state) => ({ subusers: { ...state.subusers, [`${panelId}/${server}`]: { phase: "ready", value: list } } }));
}

export function loadOwners(panelId: string, more = false): Promise<void> {
  return once(panelId, `owners:${more}`, async () => {
    const current = owner(panelId);
    const before = directory.get().owners[panelId];
    if (!more && before?.phase === "ready") return;
    const start = more && before?.phase === "ready" && before.value.nextPage ? before.value.nextPage : 1;
    let list: AdminList<OwnedServer> = start > 1 && before?.value ? before.value : { items: [], total: 0, nextPage: 1 };
    directory.set((state) => ({ owners: { ...state.owners, [panelId]: { phase: "loading", value: before?.value } } }));
    try {
      for (let page = start, read = 0; page && read < ADMIN_AUTO_PAGES; read += 1) {
        const result = await client(panelId).adminServers(page);
        if (!current()) return;
        const seen = new Set(list.items.map((item) => item.uuid));
        list = {
          items: [...list.items, ...result.servers.filter((item) => !seen.has(item.uuid))],
          total: result.total,
          nextPage: result.hasMore ? page + 1 : null,
        };
        const value = list;
        directory.set((state) => ({ owners: { ...state.owners, [panelId]: { phase: "loading", value } } }));
        page = list.nextPage ?? 0;
      }
      const value = list;
      directory.set((state) => ({ owners: { ...state.owners, [panelId]: { phase: "ready", value } } }));
    } catch (error) {
      const value = list.items.length ? list : undefined;
      if (current()) directory.set((state) => ({ owners: { ...state.owners, [panelId]: failed(error, value) } }));
    }
  });
}

export async function setOwner(panelId: string, server: string, user: PanelUser): Promise<void> {
  const current = owner(panelId);
  await client(panelId).adminSetOwner(server, user.uuid);
  if (!current()) return;
  directory.set((state) => {
    const list = state.owners[panelId];
    if (!list?.value) return {};
    const items = list.value.items.map((item) =>
      item.uuid === server ? { ...item, ownerUuid: user.uuid, ownerName: user.username } : item,
    );
    return { owners: { ...state.owners, [panelId]: { ...list, value: { ...list.value, items } } as Loaded<AdminList<OwnedServer>> } };
  });
}

export function loadUsers(panelId: string, search: string, more = false): Promise<void> {
  return once(panelId, `users:${search}:${more}`, async () => {
    const current = owner(panelId);
    const before = directory.get().users[panelId];
    const page = more && before?.search === search && before.value?.nextPage ? before.value.nextPage : 1;
    const base: AdminList<PanelUser> = page > 1 && before?.value ? before.value : { items: [], total: 0, nextPage: 1 };
    directory.set((state) => ({
      users: { ...state.users, [panelId]: { phase: "loading", ...(page > 1 ? { value: base } : {}), search } },
    }));
    try {
      const result = await client(panelId).adminUsers(page, search.trim() || null);
      if (!current() || directory.get().users[panelId]?.search !== search) return;
      const value = { items: [...base.items, ...result.users], total: result.total, nextPage: result.hasMore ? page + 1 : null };
      directory.set((state) => ({ users: { ...state.users, [panelId]: { phase: "ready", value, search } } }));
    } catch (error) {
      if (current() && directory.get().users[panelId]?.search === search) {
        directory.set((state) => ({ users: { ...state.users, [panelId]: { ...failed(error, page > 1 ? base : undefined), search } } }));
      }
    }
  });
}

export function loadNodes(panelId: string): Promise<void> {
  return once(panelId, "nodes", async () => {
    const current = owner(panelId);
    if (directory.get().nodes[panelId]?.phase === "ready") return;
    directory.set((state) => ({ nodes: { ...state.nodes, [panelId]: { phase: "loading" } } }));
    try {
      const nodes: PanelNode[] = [];
      for (let page = 1; page <= ADMIN_AUTO_PAGES; page += 1) {
        const result = await client(panelId).adminNodes(page);
        if (!current()) return;
        nodes.push(...result.nodes);
        if (!result.hasMore) break;
      }
      if (current()) directory.set((state) => ({ nodes: { ...state.nodes, [panelId]: { phase: "ready", value: nodes } } }));
    } catch (error) {
      if (current()) directory.set((state) => ({ nodes: { ...state.nodes, [panelId]: failed(error) } }));
    }
  });
}

export function loadCapacity(panelId: string, node: string): Promise<void> {
  const key = `${panelId}/${node}`;
  if (directory.get().capacity[key]?.phase === "ready") return Promise.resolve();
  return once(panelId, `capacity:${key}`, async () => {
    const current = owner(panelId);
    directory.set((state) => ({ capacity: { ...state.capacity, [key]: { phase: "loading" } } }));
    try {
      const value = await client(panelId).adminNodeCapacity(node);
      if (current()) directory.set((state) => ({ capacity: { ...state.capacity, [key]: { phase: "ready", value } } }));
    } catch (error) {
      if (current()) directory.set((state) => ({ capacity: { ...state.capacity, [key]: failed(error) } }));
    }
  });
}

/** Drops what was read for a panel: its key changed or it was removed. */
export function forgetPanel(panelId: string) {
  generations.set(panelId, generation(panelId) + 1);
  directory.set((state) => {
    const keep = <T>(record: Record<string, T>) =>
      Object.fromEntries(Object.entries(record).filter(([key]) => key !== panelId && !key.startsWith(`${panelId}/`)));
    return {
      subusers: keep(state.subusers),
      owners: keep(state.owners),
      users: keep(state.users),
      nodes: keep(state.nodes),
      capacity: keep(state.capacity),
    };
  });
}

onForgetPanel(forgetPanel);

/** Whether a refusal means the key (not the account) lacks the permission. */
export const refused = (state: { phase: string; problem?: Problem | null } | undefined) =>
  state?.phase === "error" && state.problem === "forbidden";
