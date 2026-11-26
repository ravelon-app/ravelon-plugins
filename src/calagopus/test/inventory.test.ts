import { describe, expect, it } from "vitest";
import { hosterServers } from "../src/fixtures";
import {
  coverage,
  createPanelSearch,
  nodeGone,
  nodeKey,
  PALETTE_ALL_UP_TO,
  PALETTE_LIMIT,
  type PanelHits,
  type PanelList,
  paletteEntries,
  paletteServers,
  summarizeNodes,
  withHits,
} from "../src/inventory";
import type { PanelConfig as CalagopusPanel, GameServer as CalagopusServer, ServerPage as CalagopusServerPage } from "../src/types";

const panel = (id: string, extra: Partial<CalagopusPanel> = {}): CalagopusPanel => ({
  id,
  label: id.toUpperCase(),
  url: `https://${id}.example.com`,
  access: { manageUsers: false, admin: false, changeOwners: false },
  admin: false,
  favorites: [],
  nodeHosts: {},
  ...extra,
});

const server = (uuid: string, nodeName: string, nodeUuid?: string, extra: Partial<CalagopusServer> = {}): CalagopusServer => ({
  uuid,
  uuidShort: uuid.slice(0, 8),
  name: `srv-${uuid.slice(0, 4)}`,
  owner: true,
  suspended: false,
  transferring: false,
  permissions: ["*"],
  nodeUuid,
  nodeName,
  nodeMaintenance: false,
  location: "Vienna",
  egg: "Paper",
  sftpHost: `${nodeName}.example.com`,
  sftpPort: 2022,
  limits: { cpu: 0, memory: 0, swap: 0, disk: 0 },
  ...extra,
});

const done = (servers: CalagopusServer[]): PanelList => ({
  phase: "ready",
  servers,
  total: servers.length,
  nextPage: null,
  fetching: false,
});

describe("node identity", () => {
  it("keeps nodes of different panels and same-named nodes of one panel apart", () => {
    const a = panel("a", { nodeHosts: { "n-1": "host-1", "n-2": "deleted" } });
    const b = panel("b");
    const nodes = summarizeNodes(
      [a, b],
      {
        a: done([
          server("1111", "eu-node-01", "n-1"),
          server("2222", "eu-node-01", "n-1"),
          server("3333", "game-node", "n-2", { suspended: true }),
          server("4444", "game-node", "n-3"),
        ]),
        b: done([server("5555", "eu-node-01", "n-9")]),
      },
      (id) => id === "host-1",
    );
    expect(nodes.map((node) => [node.panelId, node.name, node.servers])).toEqual([
      ["a", "eu-node-01", 2],
      ["a", "game-node", 1],
      ["a", "game-node", 1],
      ["b", "eu-node-01", 1],
    ]);
    // Same name in one panel is flagged for the short id; across panels it is not.
    expect(nodes.map((node) => node.sameName)).toEqual([false, true, true, false]);
    expect(nodes.map((node) => node.shortId)).toEqual([null, "n-2", "n-3", null]);
    expect(new Set(nodes.map((node) => node.key)).size).toBe(4);
    // A link to an existing host, a link to a deleted one, none.
    expect(nodes[0]).toMatchObject({ hostId: "host-1", linkMissing: false, partial: false });
    expect(nodes[1]).toMatchObject({ hostId: null, linkMissing: true, problems: 1 });
    expect(nodes[3]).toMatchObject({ hostId: null, linkMissing: false, panelLabel: "B" });
  });

  it("falls back to the node name when the panel does not report a UUID", () => {
    expect(nodeKey("a", { nodeName: "old-node" })).toBe("a/name:old-node");
    expect(nodeKey("a", { nodeName: "old-node", nodeUuid: "n-1" })).toBe("a/id:n-1");
    const [node] = summarizeNodes([panel("a")], { a: done([server("1111", "old-node")]) }, () => true);
    expect(node.nodeUuid).toBeUndefined();
  });

  it("marks counts of a list still loading or stopped as partial", () => {
    const loading: PanelList = { phase: "ready", servers: [server("1111", "n", "n-1")], total: 500, nextPage: 2, fetching: true };
    const [node] = summarizeNodes([panel("a")], { a: loading }, () => true);
    expect(node.partial).toBe(true);
    // A panel that failed or has no list yet has no known nodes.
    expect(summarizeNodes([panel("a")], {}, () => true)).toEqual([]);
  });

  it("summarizes 10,000 servers on 26 nodes of the synthetic hoster", () => {
    const servers = hosterServers();
    const started = performance.now();
    const nodes = summarizeNodes([panel("h")], { h: done(servers) }, () => false);
    expect(performance.now() - started).toBeLessThan(500);
    expect(nodes).toHaveLength(26);
    expect(nodes.reduce((sum, node) => sum + node.servers, 0)).toBe(10_000);
    const shared = nodes.filter((node) => node.name === "game-node");
    expect(shared.map((node) => node.location)).toEqual(["Helsinki", "Falkenstein"]);
    // Their UUIDs share the first eight characters: the whole UUID tells them apart.
    expect(shared.map((node) => node.shortId)).toEqual(["c0000000-0000-4000-8000-000000000001", "c0000000-0000-4000-8000-000000000002"]);
  });
});

describe("list coverage", () => {
  it("adds up loaded and reported servers and names the panels that stopped", () => {
    const lists: Record<string, PanelList> = {
      a: { phase: "ready", servers: hosterServers(300), total: 10_000, nextPage: 4, fetching: true },
      b: { phase: "ready", servers: hosterServers(200), total: 900, nextPage: 3, fetching: false },
      c: done(hosterServers(5)),
    };
    expect(coverage(["a", "b", "c"], lists)).toEqual({ loaded: 505, total: 10_905, complete: false, fetching: true, paused: ["b"] });
    expect(coverage(["c"], lists)).toEqual({ loaded: 5, total: 5, complete: true, fetching: false, paused: [] });
    // A failed panel has its own notice and leaves the others complete; one on its first page is not complete.
    const failed: PanelList = { phase: "error", servers: [], total: null, nextPage: null, fetching: false };
    const first: PanelList = { phase: "loading", servers: [], total: null, nextPage: null, fetching: false };
    expect(coverage(["c", "x"], { ...lists, x: failed })).toMatchObject({ complete: true, loaded: 5 });
    expect(coverage(["c", "y"], { ...lists, y: first })).toMatchObject({ complete: false, fetching: true });
  });
});

describe("leaving a node view", () => {
  it("waits for every page before calling a missing node gone", () => {
    // A refresh: page 1 is in, the node's servers are on a later page.
    const paging: PanelList = { phase: "ready", servers: hosterServers(100), total: 1_000, nextPage: 2, fetching: true };
    const paused: PanelList = { ...paging, fetching: false };
    const loading: PanelList = { phase: "loading", servers: hosterServers(100), total: 1_000, nextPage: null, fetching: false };
    expect(nodeGone(false, paging)).toBe(false);
    expect(nodeGone(false, paused)).toBe(false);
    expect(nodeGone(false, loading)).toBe(false);
    expect(nodeGone(false, undefined)).toBe(false);
    expect(nodeGone(false, done(hosterServers(5)))).toBe(true);
    expect(nodeGone(true, done(hosterServers(5)))).toBe(false);
  });
});

describe("panel-side search", () => {
  it("adds hits that are not loaded, never twice", () => {
    const loaded = [server("1111", "n", "n-1"), server("2222", "n", "n-1")];
    const hits: PanelHits = { phase: "ready", servers: [server("2222", "n", "n-1"), server("9999", "n", "n-1")], more: false };
    const merged = withHits(loaded, hits);
    expect(merged.servers.map((item) => item.uuid)).toEqual(["1111", "2222", "9999"]);
    expect(merged.added).toBe(1);
    expect(withHits(loaded, undefined).servers).toBe(loaded);
  });

  it("drops the answer to an earlier query that arrives late", async () => {
    const pending: Record<string, (page: CalagopusServerPage) => void> = {};
    const seen: { query: string; hits: Record<string, PanelHits> }[] = [];
    const search = createPanelSearch(
      (panelId, query) => new Promise((resolve) => (pending[`${panelId}:${query}`] = resolve)),
      (query, hits) => seen.push({ query, hits }),
    );
    const page = (name: string): CalagopusServerPage => ({
      servers: [server("abcd", "n", "n-1", { name })],
      total: 1,
      page: 1,
      perPage: 100,
      hasMore: name === "mc-09",
    });
    search.run("mc-0", ["a"]);
    search.run("mc-09", ["a"]);
    pending["a:mc-09"](page("mc-09"));
    pending["a:mc-0"](page("mc-0"));
    await Promise.resolve();
    await Promise.resolve();
    const last = seen[seen.length - 1];
    expect(last.query).toBe("mc-09");
    expect(last.hits.a).toMatchObject({ phase: "ready", more: true });
    expect(last.hits.a.servers[0].name).toBe("mc-09");
    // Cancelled: nothing more is reported.
    const before = seen.length;
    search.run("x", ["a"]);
    search.cancel();
    pending["a:x"](page("x"));
    await Promise.resolve();
    expect(seen.length).toBe(before + 1);
    expect(seen[seen.length - 1].hits.a.phase).toBe("loading");
  });

  it("reports a panel whose search fails without hiding the others", async () => {
    const seen: Record<string, PanelHits>[] = [];
    const search = createPanelSearch(
      (panelId) =>
        panelId === "down"
          ? Promise.reject(new Error("unreachable"))
          : Promise.resolve({ servers: [], total: 0, page: 1, perPage: 100, hasMore: false }),
      (_, hits) => seen.push(hits),
    );
    search.run("q", ["up", "down"]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen[seen.length - 1]).toMatchObject({ up: { phase: "ready" }, down: { phase: "error" } });
  });
});

describe("command palette entries", () => {
  it("lists a small inventory whole and a large one by favourites and the first matches", () => {
    const small = paletteServers([panel("a")], { a: { servers: hosterServers(3) } }, "");
    expect(small).toMatchObject({ all: true });
    expect(small.entries).toHaveLength(3);
    const servers = hosterServers();
    const big = panel("h", { favorites: [servers[9_000].uuid] });
    expect(paletteServers([big], { h: { servers } }, "").entries.map((entry) => entry.server.name)).toEqual(["mc-09001"]);
    const found = paletteServers([big], { h: { servers } }, "mc-099");
    expect(found.all).toBe(false);
    expect(found.entries.length).toBeLessThanOrEqual(31);
    expect(found.entries.some((entry) => entry.server.name === "mc-09901")).toBe(true);
    expect(servers.length).toBeGreaterThan(PALETTE_ALL_UP_TO);
  });
});

describe("paletteEntries", () => {
  it("fills the palette with favourites first and stays within the limit", () => {
    const servers = hosterServers(2_000);
    const favorite = servers[1_500].uuid;
    const entries = paletteEntries([panel("a", { favorites: [favorite] })], { a: { servers } });
    expect(entries).toHaveLength(PALETTE_LIMIT);
    expect(entries[0].server.uuid).toBe(favorite);
    expect(new Set(entries.map((entry) => entry.server.uuid)).size).toBe(PALETTE_LIMIT);
    expect(paletteEntries([panel("a")], { a: { servers: hosterServers(3) } })).toHaveLength(3);
  });
});
