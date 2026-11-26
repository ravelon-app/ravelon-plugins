/**
 * A fake Calagopus panel and Wings for `npm run dev` (and the client tests):
 * the panel's JSON shapes of 1.2.11, three panels (`panel.example.com` with
 * three servers, `hoster.example.com` with 10,000, `game.example.net` with
 * eight) and a console that answers. Never part of a built plugin.
 */
import type { MockRoute, MockSocketServer } from "@ravelon/plugin-sdk/mock";
import { FILES, gameServers, hosterServers, ownerOf, PANEL_USERS, PERMISSION_GROUPS, SERVERS } from "./fixtures";
import type { GameServer } from "./types";

/** A server as the panel sends it (`ApiServer`). */
export function wireServer(server: GameServer) {
  return {
    uuid: server.uuid,
    uuid_short: server.uuidShort,
    name: server.name,
    description: server.description ?? "",
    status: server.status ?? null,
    is_owner: server.owner,
    is_suspended: server.suspended,
    is_transferring: server.transferring,
    permissions: server.permissions,
    node_uuid: server.nodeUuid ?? null,
    node_name: server.nodeName,
    node_maintenance_enabled: server.nodeMaintenance,
    location_name: server.location,
    egg: { uuid: "egg", name: server.egg },
    sftp_host: server.sftpHost,
    sftp_port: server.sftpPort,
    limits: { ...server.limits, io_weight: null },
    allocation: server.allocation
      ? {
          uuid: server.allocation.uuid,
          ip: server.allocation.ip,
          ip_alias: server.allocation.ipAlias ?? null,
          port: server.allocation.port,
          notes: server.allocation.notes ?? null,
          is_primary: server.allocation.primary,
        }
      : null,
  };
}

let hoster: GameServer[] | null = null;
function serversOf(host: string): GameServer[] {
  if (host.startsWith("hoster.")) {
    if (!hoster) hoster = hosterServers();
    return hoster;
  }
  if (host.startsWith("game.")) return gameServers();
  return SERVERS;
}

const page = <T>(items: T[], query: URLSearchParams) => {
  const number = Math.max(1, Number(query.get("page") ?? 1));
  const per = Math.max(1, Math.min(100, Number(query.get("per_page") ?? 100)));
  return { total: items.length, per_page: per, page: number, data: items.slice((number - 1) * per, number * per) };
};

const files: Record<string, string> = { ...FILES };
type MockBackup = { uuid: string; name: string; created: string; completed: string | null; bytes: number };
const backups: Record<string, MockBackup[]> = {};

/** The list under `key`, created with `initial` on first use. */
function listOf<T>(record: Record<string, T[]>, key: string, initial: () => T[]): T[] {
  if (!record[key]) record[key] = initial();
  return record[key];
}
const subusers: Record<string, { uuid: string; username: string; permissions: string[] }[]> = {};

function entries(directory: string) {
  const prefix = directory === "/" ? "/" : `${directory.replace(/\/+$/, "")}/`;
  const names = new Map<string, boolean>();
  for (const path of Object.keys(files)) {
    if (!path.startsWith(prefix)) continue;
    const [first, ...more] = path.slice(prefix.length).split("/");
    if (first) names.set(first, more.length > 0 || names.get(first) === true);
  }
  return [...names.entries()].map(([name, folder]) => ({
    name,
    mode: folder ? "drwxr-xr-x" : "-rw-r--r--",
    size: folder ? 0 : (files[`${prefix}${name}`]?.length ?? 0),
    editable: !folder,
    directory: folder,
    file: !folder,
    symlink: false,
    mime: folder ? "inode/directory" : "text/plain",
    modified: "2026-11-24T12:00:00Z",
  }));
}

const usage = (state: string) => ({
  state,
  memory_bytes: state === "offline" ? 0 : 2_400_000_000 + Math.round(Math.random() * 1e8),
  memory_limit_bytes: 8_589_934_592,
  disk_bytes: 5_300_000_000,
  cpu_absolute: state === "offline" ? 0 : 20 + Math.random() * 30,
  network: { rx_bytes: 123_456_789, tx_bytes: 98_765_432 },
  uptime: state === "offline" ? 0 : 3_723_000,
});

const findServer = (host: string, uuid: string) => serversOf(host).find((server) => server.uuid === uuid);

export function mockRoutes(): MockRoute[] {
  const server = /^\/api\/client\/servers\/([0-9a-f-]{36})/;
  return [
    { match: /^\/api\/client\/account$/, respond: () => ({ body: { user: { username: "alex", admin: true } } }) },
    {
      match: /^\/api\/client\/permissions$/,
      respond: () => ({
        body: {
          server_permissions: Object.fromEntries(
            PERMISSION_GROUPS.map((group) => [
              group.key,
              {
                description: group.description,
                permissions: Object.fromEntries(group.permissions.map((p) => [p.key.split(".")[1], p.description])),
              },
            ]),
          ),
        },
      }),
    },
    {
      method: "GET",
      match: /^\/api\/client\/servers(\?.*)?$/,
      respond: ({ url }) => {
        const search = url.searchParams.get("search")?.toLowerCase();
        const all = serversOf(url.hostname).filter((item) => !search || item.name.toLowerCase().includes(search));
        return { body: { servers: { ...page(all, url.searchParams), data: page(all, url.searchParams).data.map(wireServer) } } };
      },
    },
    {
      match: new RegExp(`${server.source}/resources$`),
      respond: ({ url }, [uuid]) => {
        const item = findServer(url.hostname, uuid);
        return item ? { body: { resources: usage(item.name.includes("Creative") ? "offline" : "running") } } : { status: 404 };
      },
    },
    { method: "POST", match: new RegExp(`${server.source}/power$`), respond: () => ({ status: 204 }) },
    {
      match: new RegExp(`${server.source}/websocket$`),
      respond: ({ url }, [uuid]) => {
        const item = findServer(url.hostname, uuid);
        if (!item) return { status: 404 };
        const node = item.sftpHost.split(".")[0] || "node";
        return { body: { token: `ticket-${Date.now()}`, url: `wss://${node}.wings.example.com:8080/api/servers/${uuid}/ws` } };
      },
    },
    {
      match: new RegExp(`${server.source}/files/list`),
      respond: ({ url }) => ({
        body: { is_filesystem_writable: true, entries: page(entries(url.searchParams.get("directory") ?? "/"), url.searchParams) },
      }),
    },
    {
      match: new RegExp(`${server.source}/files/contents`),
      respond: ({ url }) => {
        const file = url.searchParams.get("file") ?? "";
        return file in files ? { body: files[file], headers: { "content-type": "text/plain" } } : { status: 404 };
      },
    },
    {
      method: "POST",
      match: new RegExp(`${server.source}/files/write`),
      respond: ({ url, body }) => {
        files[url.searchParams.get("file") ?? "/new.txt"] = body ?? "";
        return { status: 204 };
      },
    },
    {
      method: "GET",
      match: new RegExp(`${server.source}/backups`),
      respond: (_, [uuid]) => ({
        body: {
          backups: page(
            listOf(backups, uuid, () => [
              {
                uuid: "5a5a5a5a-0000-4000-8000-000000000001",
                name: "Nightly",
                created: "2026-11-25T02:00:00Z",
                completed: "2026-11-25T02:03:00Z",
                bytes: 1_234_567_890,
              },
            ]).map((item) => ({ ...item, is_successful: Boolean(item.completed), is_locked: false, files: 1200, deletion_status: null })),
            new URLSearchParams(),
          ),
        },
      }),
    },
    {
      method: "POST",
      match: new RegExp(`${server.source}/backups`),
      respond: ({ body }, [uuid]) => {
        const name = (JSON.parse(body ?? "{}") as { name?: string }).name ?? "Backup";
        const item: MockBackup = { uuid: crypto.randomUUID(), name, created: new Date().toISOString(), completed: null, bytes: 0 };
        listOf(backups, uuid, () => []).unshift(item);
        setTimeout(() => {
          item.completed = new Date().toISOString();
          item.bytes = 987_654_321;
        }, 6000);
        return { body: { backup: { ...item, is_successful: false, is_locked: false, files: 0 } } };
      },
    },
    {
      match: new RegExp(`${server.source}/allocations`),
      respond: ({ url }, [uuid]) => {
        const item = findServer(url.hostname, uuid);
        const main = item?.allocation;
        return {
          body: {
            allocations: page(
              main
                ? [
                    { uuid: main.uuid, ip: main.ip, ip_alias: main.ipAlias ?? null, port: main.port, notes: "Game", is_primary: true },
                    { uuid: `${main.uuid}-q`, ip: main.ip, ip_alias: null, port: main.port + 1, notes: "Query", is_primary: false },
                  ]
                : [],
              url.searchParams,
            ),
          },
        };
      },
    },
    {
      method: "GET",
      match: new RegExp(`${server.source}/subusers`),
      respond: ({ url }, [uuid]) => {
        const list = listOf(subusers, uuid, () => [
          { uuid: PANEL_USERS[1].uuid, username: "mara", permissions: ["control.console", "control.start", "files.read"] },
        ]);
        return {
          body: {
            subusers: page(
              list.map((item) => ({
                user: { uuid: item.uuid, username: item.username, totp_enabled: true },
                permissions: item.permissions,
                created: "2026-01-01T00:00:00Z",
              })),
              url.searchParams,
            ),
          },
        };
      },
    },
    {
      method: "POST",
      match: new RegExp(`${server.source}/subusers$`),
      respond: ({ body }, [uuid]) => {
        const input = JSON.parse(body ?? "{}") as { email: string; permissions: string[] };
        const user = PANEL_USERS.find((item) => item.email === input.email) ?? {
          uuid: crypto.randomUUID(),
          username: input.email.split("@")[0],
        };
        listOf(subusers, uuid, () => []).push({ uuid: user.uuid, username: user.username, permissions: input.permissions });
        return {
          body: {
            subuser: {
              user: { uuid: user.uuid, username: user.username, totp_enabled: false },
              permissions: input.permissions,
              created: new Date().toISOString(),
            },
          },
        };
      },
    },
    {
      method: "PATCH",
      match: new RegExp(`${server.source}/subusers/([0-9a-f-]{36})$`),
      respond: ({ body }, [uuid, user]) => {
        const item = subusers[uuid]?.find((entry) => entry.uuid === user);
        if (item) item.permissions = (JSON.parse(body ?? "{}") as { permissions: string[] }).permissions;
        return { status: 204 };
      },
    },
    {
      method: "DELETE",
      match: new RegExp(`${server.source}/subusers/([0-9a-f-]{36})$`),
      respond: (_, [uuid, user]) => {
        subusers[uuid] = (subusers[uuid] ?? []).filter((entry) => entry.uuid !== user);
        return { status: 204 };
      },
    },
    {
      method: "GET",
      match: new RegExp(`${server.source}(\\?.*)?$`),
      respond: ({ url }, [uuid]) => {
        const item = findServer(url.hostname, uuid);
        return item ? { body: { server: wireServer(item) } } : { status: 404 };
      },
    },
    {
      match: /^\/api\/admin\/users(\?.*)?$/,
      respond: ({ url }) => {
        const search = url.searchParams.get("search")?.toLowerCase();
        const users = PANEL_USERS.filter((user) => !search || `${user.username} ${user.email}`.includes(search)).map((user) => ({
          uuid: user.uuid,
          username: user.username,
          email: user.email,
          admin: user.admin,
          suspended: user.suspended,
          totp_enabled: user.twoFactor,
        }));
        return { body: { users: page(users, url.searchParams) } };
      },
    },
    {
      method: "GET",
      match: /^\/api\/admin\/servers(\?.*)?$/,
      respond: ({ url }) => {
        const list = serversOf(url.hostname).map((item, index) => {
          const owner = ownerOf(item, index);
          return {
            uuid: item.uuid,
            uuid_short: item.uuidShort,
            name: item.name,
            owner: { uuid: owner.uuid, username: owner.username },
            node: { uuid: item.nodeUuid, name: item.nodeName },
          };
        });
        return { body: { servers: page(list, url.searchParams) } };
      },
    },
    { method: "PATCH", match: /^\/api\/admin\/servers\/[0-9a-f-]{36}$/, respond: () => ({ status: 204 }) },
    {
      match: /^\/api\/admin\/nodes\/[0-9a-f-]{36}\/capacity$/,
      respond: () => ({
        body: { limits: { memory: 65536, disk: 512000 }, allocated: { servers: 12, cpu: 2400, memory: 40960, disk: 250000 } },
      }),
    },
  ];
}

/** Wings: answers `auth`, `send logs`, `send stats` and `send command`, and asks for a new ticket after a while. */
export function mockSockets(): MockSocketServer[] {
  return [
    {
      match: /^\/api\/servers\/[0-9a-f-]{36}\/ws$/,
      connect(connection) {
        const send = (event: string, ...args: string[]) => connection.send(JSON.stringify({ event, args }));
        const timers: ReturnType<typeof setTimeout>[] = [];
        let state = "running";
        connection.onMessage((text) => {
          const message = JSON.parse(text) as { event: string; args: string[] };
          if (message.event === "auth") {
            send("auth success");
            send("status", state);
            timers.push(setTimeout(() => send("token expiring"), 45_000));
          } else if (message.event === "send logs") {
            send("console output", "\u001b[32m[12:00:00] [Server thread/INFO]:\u001b[0m Starting minecraft server version 1.21");
            send("console output", '\u001b[32m[12:00:04] [Server thread/INFO]:\u001b[0m Done (4.21s)! For help, type "help"');
          } else if (message.event === "send stats") {
            send("stats", JSON.stringify(usage(state)));
          } else if (message.event === "send command") {
            send("console output", `> ${message.args[0]}`);
            send("console output", `\u001b[33m[12:01:00] [Server thread/INFO]:\u001b[0m Executed ${message.args[0]}`);
            if (message.args[0] === "stop") {
              state = "stopping";
              send("status", state);
              timers.push(
                setTimeout(() => {
                  state = "offline";
                  send("status", state);
                }, 1500),
              );
            }
          }
        });
        timers.push(
          setInterval(() => send("stats", JSON.stringify(usage(state))), 4000) as unknown as ReturnType<typeof setTimeout>,
          setInterval(
            () => send("console output", `[${new Date().toLocaleTimeString()}] [Server thread/INFO]: Saving the game`),
            9000,
          ) as unknown as ReturnType<typeof setTimeout>,
        );
        connection.onClose(() => {
          for (const timer of timers) clearInterval(timer);
        });
      },
    },
  ];
}

export const mockHosts = [
  { id: "h1", name: "eu-node-01", hostname: "node-01.example.com", group: "Game nodes" },
  { id: "h2", name: "game01", hostname: "game01.example.net", group: "Game nodes" },
  { id: "h3", name: "Office NAS", hostname: "nas.local", group: "" },
];

/** First run of `npm run dev`: three connected panels in the mock's storage. */
export function seedMockPanels() {
  const prefix = "ravelon-mock:app.ravelon.calagopus:";
  try {
    if (localStorage.getItem(`${prefix}store:panels`)) return;
    const panels = [
      { id: "demo", label: "Home panel", url: "https://panel.example.com" },
      { id: "hoster", label: "Hoster", url: "https://hoster.example.com" },
      { id: "game", label: "Game hoster", url: "https://game.example.net" },
    ];
    localStorage.setItem(`${prefix}store:panels`, JSON.stringify(panels.map((panel) => panel.id)));
    const secrets: Record<string, { origin: string; value: string }> = {};
    for (const panel of panels) {
      localStorage.setItem(
        `${prefix}store:panel.${panel.id}`,
        JSON.stringify({
          ...panel,
          account: "alex",
          admin: panel.id === "demo",
          favorites: [],
          nodeHosts: {},
          access: { manageUsers: true, admin: panel.id === "demo", changeOwners: false },
        }),
      );
      secrets[`panel.${panel.id}`] = { origin: panel.url, value: "mock-key" };
    }
    localStorage.setItem(`${prefix}secrets`, JSON.stringify(secrets));
    localStorage.setItem(`${prefix}origins`, JSON.stringify(panels.map((panel) => panel.url)));
  } catch {
    // Storage blocked: start empty.
  }
}
