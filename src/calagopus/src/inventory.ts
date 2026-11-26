/**
 * The game server inventory as the page shows it, without React: which nodes
 * the key's servers run on, how far each panel's list has loaded, and the
 * hits of a panel-side search merged into what is already loaded.
 *
 * The client API has no node list. A node is known here because at least one
 * server the key can see runs on it; the panel may have more nodes, and a
 * count only covers the servers loaded so far.
 */

import { serverPhase } from "./model";
import type { PanelConfig as CalagopusPanel, GameServer as CalagopusServer, ServerPage as CalagopusServerPage } from "./types";

/** What the inventory needs of one panel's list (`PanelServers` in the store). */
export interface PanelList {
  phase: "idle" | "loading" | "ready" | "error";
  servers: readonly CalagopusServer[];
  /** What the panel reports for the whole list; `null` before the first page. */
  total: number | null;
  /** The next page to ask for; `null` once every page is read. */
  nextPage: number | null;
  /** Later pages are on their way. */
  fetching: boolean;
}

/**
 * A node's identity: the panel plus the node's UUID. Two panels may both
 * have an `eu-node-01`, and a panel may reuse a name; neither merges nodes.
 * An old panel without node UUIDs falls back to the name.
 */
export function nodeKey(panelId: string, server: Pick<CalagopusServer, "nodeUuid" | "nodeName">): string {
  return `${panelId}/${server.nodeUuid ? `id:${server.nodeUuid}` : `name:${server.nodeName}`}`;
}

export interface NodeSummary {
  key: string;
  panelId: string;
  panelLabel: string;
  /** Absent on panels that do not report it; such a node cannot be linked. */
  nodeUuid?: string;
  name: string;
  location: string;
  maintenance: boolean;
  /** The SFTP host of a server on the node, for the SSH suggestion. */
  sftpHost: string;
  /** Servers the key can see on this node, among those loaded. */
  servers: number;
  /** Of those, suspended or failed. */
  problems: number;
  /** The panel's list is not complete: the count may still grow. */
  partial: boolean;
  /** Another known node of the same panel has this name. */
  sameName: boolean;
  /** For a shared name: the shortest id that tells this node apart. */
  shortId: string | null;
  /** Linked SSH host that still exists. */
  hostId: string | null;
  /** A link points to a host that was deleted. */
  linkMissing: boolean;
}

/** The list has every page the panel reported. */
export function listComplete(list: PanelList | undefined): boolean {
  return Boolean(list && list.phase === "ready" && list.nextPage === null);
}

/**
 * A node view is left only when its node is really gone: not found in a
 * complete list. During a refresh the first page replaces the list and the
 * node's servers may still be on a page not read yet.
 */
export function nodeGone(found: boolean, list: PanelList | undefined): boolean {
  return !found && listComplete(list);
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Known nodes of the panels, sorted by panel then name. */
export function summarizeNodes(
  panels: readonly CalagopusPanel[],
  lists: Readonly<Record<string, PanelList | undefined>>,
  hostExists: (hostId: string) => boolean,
): NodeSummary[] {
  const nodes: NodeSummary[] = [];
  for (const panel of panels) {
    const list = lists[panel.id];
    if (!list) continue;
    const partial = !listComplete(list);
    const byKey = new Map<string, NodeSummary>();
    for (const server of list.servers) {
      const key = nodeKey(panel.id, server);
      let node = byKey.get(key);
      if (!node) {
        const linked = server.nodeUuid ? panel.nodeHosts[server.nodeUuid] : undefined;
        const exists = linked ? hostExists(linked) : false;
        node = {
          key,
          panelId: panel.id,
          panelLabel: panel.label,
          nodeUuid: server.nodeUuid,
          name: server.nodeName,
          location: server.location,
          maintenance: server.nodeMaintenance,
          sftpHost: server.sftpHost,
          servers: 0,
          problems: 0,
          partial,
          sameName: false,
          shortId: null,
          hostId: exists ? (linked ?? null) : null,
          linkMissing: Boolean(linked && !exists),
        };
        byKey.set(key, node);
      }
      node.servers += 1;
      node.maintenance ||= server.nodeMaintenance;
      const phase = serverPhase(server, null);
      if (phase === "suspended" || phase === "installFailed" || phase === "restoreFailed") node.problems += 1;
    }
    const byName = new Map<string, NodeSummary[]>();
    for (const node of byKey.values()) byName.set(node.name.toLowerCase(), [...(byName.get(node.name.toLowerCase()) ?? []), node]);
    for (const same of byName.values()) {
      if (same.length < 2) continue;
      // The first eight characters of the UUID, as the panel shows ids; the
      // whole UUID where those do not tell the nodes apart.
      const shorts = same.map((node) => node.nodeUuid?.slice(0, 8) ?? "");
      for (const [index, node] of same.entries()) {
        node.sameName = true;
        const short = shorts[index];
        node.shortId = short && shorts.filter((other) => other === short).length === 1 ? short : (node.nodeUuid ?? null);
      }
    }
    nodes.push(...[...byKey.values()].sort((a, b) => collator.compare(a.name, b.name) || a.key.localeCompare(b.key)));
  }
  return nodes;
}

export interface Coverage {
  /** Servers loaded so far over the panels in view. */
  loaded: number;
  /** What the panels report, where they reported it. */
  total: number;
  /** Every panel in view has every page. */
  complete: boolean;
  /** Pages are still coming for at least one panel. */
  fetching: boolean;
  /** Panels that stopped before the end (limit, a failed page, stopped by hand). */
  paused: string[];
}

export function coverage(panelIds: readonly string[], lists: Readonly<Record<string, PanelList | undefined>>): Coverage {
  let loaded = 0;
  let total = 0;
  let complete = true;
  let fetching = false;
  const paused: string[] = [];
  for (const id of panelIds) {
    const list = lists[id];
    // A panel that failed has its own notice; it does not make the others partial.
    if (!list || list.phase === "error" || list.phase === "idle") continue;
    loaded += list.servers.length;
    total += Math.max(list.total ?? 0, list.servers.length);
    if (list.phase === "loading") {
      complete = false;
      fetching = true;
      continue;
    }
    if (!listComplete(list)) complete = false;
    if (list.fetching) fetching = true;
    else if (list.phase === "ready" && list.nextPage !== null) paused.push(id);
  }
  return { loaded, total, complete, fetching, paused };
}

/** Panel-side search hits for one panel. */
export interface PanelHits {
  phase: "loading" | "ready" | "error";
  servers: CalagopusServer[];
  /** The panel has more matches than the first page. */
  more: boolean;
}

/**
 * Loaded servers plus the hits of a panel-side search that are not loaded
 * yet; a hit never duplicates a loaded server.
 */
export function withHits(loaded: readonly CalagopusServer[], hits: PanelHits | undefined): { servers: CalagopusServer[]; added: number } {
  if (!hits?.servers.length) return { servers: loaded as CalagopusServer[], added: 0 };
  const known = new Set(loaded.map((server) => server.uuid));
  const extra = hits.servers.filter((server) => !known.has(server.uuid));
  return extra.length ? { servers: [...loaded, ...extra], added: extra.length } : { servers: loaded as CalagopusServer[], added: 0 };
}

/**
 * A panel-side search across the pages not loaded yet. Each `run` replaces
 * the last one: answers to an earlier query are dropped, so a slow first
 * request never overwrites the hits of the query typed after it. Bridge calls
 * cannot be aborted, only ignored.
 */
export function createPanelSearch(
  fetchFirstPage: (panelId: string, query: string) => Promise<CalagopusServerPage>,
  onChange: (query: string, hits: Record<string, PanelHits>) => void,
) {
  let current = 0;
  return {
    run(query: string, panelIds: readonly string[]) {
      const id = ++current;
      const hits: Record<string, PanelHits> = {};
      for (const panelId of panelIds) hits[panelId] = { phase: "loading", servers: [], more: false };
      onChange(query, { ...hits });
      for (const panelId of panelIds) {
        fetchFirstPage(panelId, query).then(
          (page) => {
            if (id !== current) return;
            hits[panelId] = { phase: "ready", servers: page.servers, more: page.hasMore };
            onChange(query, { ...hits });
          },
          () => {
            if (id !== current) return;
            hits[panelId] = { phase: "error", servers: [], more: false };
            onChange(query, { ...hits });
          },
        );
      }
    },
    /** Drops every answer still on its way. */
    cancel() {
      current += 1;
    },
  };
}

/** Up to this many loaded servers, the command palette lists every one. */
export const PALETTE_ALL_UP_TO = 500;
const PALETTE_MATCHES = 30;

/**
 * Game servers for the command palette. A small inventory lists every
 * server; a large one lists its favourites, and with a query also the first
 * matches by name, short id or node, so the palette never renders thousands.
 */
export function paletteServers(
  panels: readonly CalagopusPanel[],
  lists: Readonly<Record<string, { servers: readonly CalagopusServer[] } | undefined>>,
  query: string,
): { all: boolean; entries: { panelId: string; server: CalagopusServer }[] } {
  const count = panels.reduce((sum, panel) => sum + (lists[panel.id]?.servers.length ?? 0), 0);
  const entries: { panelId: string; server: CalagopusServer }[] = [];
  if (count <= PALETTE_ALL_UP_TO) {
    for (const panel of panels) for (const server of lists[panel.id]?.servers ?? []) entries.push({ panelId: panel.id, server });
    return { all: true, entries };
  }
  const q = query.trim().toLowerCase();
  let matches = 0;
  for (const panel of panels) {
    const favorites = new Set(panel.favorites);
    for (const server of lists[panel.id]?.servers ?? []) {
      if (favorites.has(server.uuid)) entries.push({ panelId: panel.id, server });
      else if (
        q &&
        matches < PALETTE_MATCHES &&
        [server.name, server.uuidShort, server.nodeName].some((field) => field.toLowerCase().includes(q))
      ) {
        matches += 1;
        entries.push({ panelId: panel.id, server });
      }
    }
  }
  return { all: false, entries };
}

/** Most entries a plugin may give the command palette (`palette.setItems`). */
export const PALETTE_LIMIT = 500;

/**
 * Game servers for Ravelon's command palette, which a plugin fills once
 * rather than per typed query: every server of a small inventory; for a
 * large one the favourites of every panel first, then the others in list
 * order, up to `PALETTE_LIMIT`.
 */
export function paletteEntries(
  panels: readonly CalagopusPanel[],
  lists: Readonly<Record<string, { servers: readonly CalagopusServer[] } | undefined>>,
): { panelId: string; server: CalagopusServer }[] {
  const { all, entries } = paletteServers(panels, lists, "");
  if (all) return entries.slice(0, PALETTE_LIMIT);
  const out = entries.slice(0, PALETTE_LIMIT);
  const taken = new Set(out.map((entry) => `${entry.panelId}/${entry.server.uuid}`));
  for (const panel of panels) {
    for (const server of lists[panel.id]?.servers ?? []) {
      if (out.length >= PALETTE_LIMIT) return out;
      if (!taken.has(`${panel.id}/${server.uuid}`)) out.push({ panelId: panel.id, server });
    }
  }
  return out;
}
