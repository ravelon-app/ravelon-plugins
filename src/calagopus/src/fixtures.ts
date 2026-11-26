/**
 * Demo data for tests and `npm run dev`, following ravelon-app's former
 * development bridge (`src/lib/devBridgeCalagopus.ts`): a small panel with
 * three servers, a hoster with 10,000 synthetic servers on 26 nodes (two
 * share a name, one shares its name with the small panel's node) and a game
 * hoster with eight servers on one node. Never part of a built plugin.
 */
import type { PanelUser as CalagopusPanelUser, PermissionGroup as CalagopusPermissionGroup, GameServer as CalagopusServer } from "./types";

const NODE = "6b1f3c2a-9d4e-4f5a-8b7c-1e2d3f4a5b6c";

export function server(uuid: string, name: string, egg: string, extra: Partial<CalagopusServer> = {}): CalagopusServer {
  return {
    uuid,
    uuidShort: uuid.slice(0, 8),
    name,
    owner: true,
    suspended: false,
    transferring: false,
    permissions: ["*"],
    nodeUuid: NODE,
    nodeName: "eu-node-01",
    nodeMaintenance: false,
    location: "Vienna",
    egg,
    sftpHost: "node-01.example.com",
    sftpPort: 2022,
    limits: { cpu: 200, memory: 8192, swap: 0, disk: 20480 },
    allocation: { uuid: `al-${uuid.slice(0, 8)}`, ip: "203.0.113.10", port: 25565, primary: true },
    ...extra,
  };
}

const GAME_NODE = "7c2e4d3b-0a5f-4e6b-9c8d-2f3e4a5b6c7d";

/** A small hoster's panel like a real one: eight servers on one node. */
export function gameServers(): CalagopusServer[] {
  const make = (
    index: number,
    name: string,
    egg: string,
    port: number,
    limits: CalagopusServer["limits"],
    extra: Partial<CalagopusServer> = {},
  ) =>
    server(`${hex(index, 8)}-6a6e-4e01-9a00-${hex(index, 12)}`, name, egg, {
      nodeUuid: GAME_NODE,
      nodeName: "game01",
      location: "Nuremberg",
      sftpHost: "game01.example.net",
      limits,
      allocation: { uuid: `ga-${index}`, ip: "198.51.100.24", port, primary: true },
      ...extra,
    });
  return [
    make(
      1,
      "ARK The Island",
      "ARK: Survival Ascended",
      7777,
      { cpu: 400, memory: 16384, swap: 0, disk: 61440 },
      {
        allocation: { uuid: "ga-1", ip: "198.51.100.24", ipAlias: "ark.example.net", port: 7777, primary: true },
      },
    ),
    make(2, "ARK Ragnarok", "ARK: Survival Ascended", 7779, { cpu: 400, memory: 16384, swap: 0, disk: 61440 }),
    make(
      3,
      "ARK Scorched Earth",
      "ARK: Survival Ascended",
      7781,
      { cpu: 300, memory: 12288, swap: 0, disk: 51200 },
      {
        owner: false,
        permissions: [
          "control.read-console",
          "control.console",
          "control.start",
          "control.stop",
          "control.restart",
          "files.read",
          "subusers.read",
        ],
      },
    ),
    make(
      4,
      "Minecraft Survival",
      "Paper",
      25565,
      { cpu: 200, memory: 8192, swap: 1024, disk: 20480 },
      {
        allocation: { uuid: "ga-4", ip: "198.51.100.24", ipAlias: "mc.example.net", port: 25565, primary: true },
      },
    ),
    make(5, "Minecraft Creative", "Paper", 25566, { cpu: 150, memory: 6144, swap: 0, disk: 15360 }),
    make(6, "Minecraft Modded", "Forge", 25567, { cpu: 400, memory: 12288, swap: 0, disk: 40960 }, { status: "installing" }),
    make(7, "Sons of the Forest", "Sons of the Forest", 8766, { cpu: 300, memory: 10240, swap: 0, disk: 30720 }),
    make(8, "Sons of the Forest Test", "Sons of the Forest", 8768, { cpu: 0, memory: 0, swap: 0, disk: 0 }, { suspended: true }),
  ];
}

/** The panel's server permission catalogue, a part of 1.2.11's with its English descriptions. */
export const PERMISSION_GROUPS: CalagopusPermissionGroup[] = [
  {
    key: "control",
    description: "Permissions that control the ability to control the power state of a server, read the console, or send commands.",
    permissions: [
      { key: "control.read-console", description: "Allows reading the server console logs." },
      { key: "control.console", description: "Allows sending commands to the server instance via the console." },
      { key: "control.start", description: "Allows starting the server if it is stopped." },
      { key: "control.stop", description: "Allows stopping the server if it is running." },
      { key: "control.restart", description: "Allows restarting the server." },
    ],
  },
  {
    key: "subusers",
    description:
      "Permissions that control the ability to manage subusers of a server. Users can never edit their own account or assign permissions they do not have.",
    permissions: [
      { key: "subusers.create", description: "Allows creating new subusers for the server." },
      { key: "subusers.read", description: "Allows viewing subusers and their permissions." },
      { key: "subusers.update", description: "Allows modifying other subusers." },
      { key: "subusers.delete", description: "Allows deleting subusers from the server." },
    ],
  },
  {
    key: "files",
    description: "Permissions that control the ability to modify the filesystem for this server.",
    permissions: [
      { key: "files.create", description: "Allows creating additional files and folders via the panel or direct upload." },
      { key: "files.read", description: "Allows viewing the contents of a directory." },
      { key: "files.read-content", description: "Allows viewing the contents of a given file." },
      { key: "files.update", description: "Allows updating the contents of an existing file or directory." },
      { key: "files.delete", description: "Allows deleting files or directories." },
      { key: "files.sftp", description: "Allows connecting via SFTP to manage files." },
    ],
  },
  {
    key: "backups",
    description: "Permissions that control the ability to manage server backups.",
    permissions: [
      { key: "backups.create", description: "Allows creating new backups for the server." },
      { key: "backups.read", description: "Allows viewing existing backups." },
      { key: "backups.restore", description: "Allows restoring backups." },
      { key: "backups.delete", description: "Allows deleting backups." },
    ],
  },
  {
    key: "allocations",
    description: "Permissions that control the ability to modify the port allocations for this server.",
    permissions: [
      { key: "allocations.read", description: "Allows viewing all allocations currently assigned to this server." },
      { key: "allocations.update", description: "Allows modifying the allocation notes and primary allocation." },
    ],
  },
  {
    key: "startup",
    description: "Permissions that control the ability to view and modify this server's startup parameters.",
    permissions: [
      { key: "startup.read", description: "Allows viewing the startup variables for a server." },
      { key: "startup.update", description: "Allows modifying the startup variables." },
    ],
  },
];

export const PANEL_USERS: CalagopusPanelUser[] = [
  {
    uuid: "0d1e2f3a-0000-4000-8000-000000000001",
    username: "alex",
    email: "alex@example.net",
    admin: true,
    suspended: false,
    twoFactor: true,
  },
  {
    uuid: "0d1e2f3a-0000-4000-8000-000000000002",
    username: "mara",
    email: "mara@example.net",
    admin: false,
    suspended: false,
    twoFactor: true,
  },
  {
    uuid: "0d1e2f3a-0000-4000-8000-000000000003",
    username: "jonas",
    email: "jonas@example.net",
    admin: false,
    suspended: false,
    twoFactor: false,
  },
  {
    uuid: "0d1e2f3a-0000-4000-8000-000000000004",
    username: "lena",
    email: "lena@example.net",
    admin: false,
    suspended: true,
    twoFactor: false,
  },
];

/** Who owns a demo server: `alex` unless the account is a subuser there. */
export function ownerOf(item: CalagopusServer, index: number): CalagopusPanelUser {
  if (item.owner) return PANEL_USERS[0];
  return PANEL_USERS[1 + (index % 2)];
}

export const SERVERS: CalagopusServer[] = [
  server("1a2b3c4d-1111-4a5b-8c9d-0e1f2a3b4c5d", "survival-01", "Paper", { description: "Main survival world" }),
  server("2b3c4d5e-2222-4b6c-9d0e-1f2a3b4c5d6e", "proxy-edge", "Velocity", {
    permissions: ["control.read-console", "files.read", "files.read-content", "backups.read"],
    owner: false,
  }),
  server("3c4d5e6f-3333-4c7d-8e1f-2a3b4c5d6e7f", "staging-mc", "Fabric", { status: "installing" }),
];

export const HOSTER_SERVERS = 10_000;

const hex = (value: number, width: number) => value.toString(16).padStart(width, "0").slice(-width);

/** The synthetic inventory of a `hoster.` panel: deterministic, so tests can name entries. */
export function hosterServers(count = HOSTER_SERVERS): CalagopusServer[] {
  const nodes = [
    ...Array.from({ length: 23 }, (_, index) => ({
      uuid: `a0000000-0000-4000-8000-${hex(index + 1, 12)}`,
      name: `de-fra-${String(index + 1).padStart(2, "0")}`,
      location: "Frankfurt",
    })),
    // Same name as the small demo panel's node, another panel: another node.
    { uuid: "b0000000-0000-4000-8000-000000000001", name: "eu-node-01", location: "Vienna" },
    // Two nodes of this panel share a name.
    { uuid: "c0000000-0000-4000-8000-000000000001", name: "game-node", location: "Helsinki" },
    { uuid: "c0000000-0000-4000-8000-000000000002", name: "game-node", location: "Falkenstein" },
  ];
  const eggs = ["Paper", "Fabric", "Velocity", "Forge", "Rust", "Valheim"];
  return Array.from({ length: count }, (_, index) => {
    const node = nodes[index % nodes.length];
    const number = String(index + 1).padStart(5, "0");
    return server(`${hex(index + 1, 8)}-5eed-4000-8000-${hex(index + 1, 12)}`, `mc-${number}`, eggs[index % eggs.length], {
      nodeUuid: node.uuid,
      nodeName: node.name,
      location: node.location,
      nodeMaintenance: node.name === "de-fra-07",
      sftpHost: `${node.name}.hoster.example.com`,
      allocation: {
        uuid: `ha-${index + 1}`,
        ip: `198.51.100.${(index % nodes.length) + 1}`,
        port: 25565 + Math.floor(index / nodes.length),
        primary: true,
      },
      owner: index % 5 !== 0,
      permissions: index % 5 === 0 ? ["control.console", "control.start", "files.read"] : ["*"],
      suspended: index % 997 === 0,
      status: index % 1499 === 7 ? "installing" : undefined,
    });
  });
}

export const FILES: Record<string, string> = {
  "/server.properties": "motd=A Ravelon server\nmax-players=20\nonline-mode=true\n",
  "/eula.txt": "eula=true\n",
  "/config/paper-global.yml": "chunk-loading:\n  autoconfig-send-distance: true\n",
  "/logs/latest.log": '[12:00:00] [Server thread/INFO]: Done (4.21s)! For help, type "help"\n',
};
