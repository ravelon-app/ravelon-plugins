/**
 * Reads the panel's JSON into the plugin's shapes: a port of the serde
 * models in ravelon-app's `src-tauri/src/calagopus/api.rs` and `admin.rs`.
 * Missing fields take defaults, unknown ones are ignored, and nothing that
 * must not reach the interface (node tokens, avatar URLs, ignored files) is
 * copied.
 */
import type {
  Account,
  Allocation,
  AllocationList,
  Backup,
  BackupList,
  DirectoryPage,
  FileEntry,
  GameServer,
  NodeCapacity,
  OwnedServer,
  OwnedServerPage,
  PanelNode,
  PanelNodePage,
  PanelUser,
  PanelUserPage,
  PermissionGroup,
  Problem,
  Resources,
  ServerPage,
  Subuser,
  SubuserPage,
} from "./types";
import { CalagopusError } from "./types";

/** Servers the list asks for per page (the panel may answer with fewer). */
export const SERVERS_PER_PAGE = 100;
/** Highest page the list may ask for: 100,000 servers at 100 per page. */
export const MAX_SERVER_PAGES = 1000;
/** Rows the admin lists ask for per page (the panel's maximum). */
export const ADMIN_PER_PAGE = 100;
export const MAX_ADMIN_PAGES = 1000;
const MAX_PERMISSIONS = 300;
const MAX_PERMISSION_GROUPS = 100;

type Json = Record<string, unknown>;

const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const optStr = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const bool = (value: unknown): boolean => value === true;
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const short = (text: string, limit: number) => [...text].slice(0, limit).join("");
const nonBlank = (value: unknown): string | undefined => {
  const text = optStr(value);
  return text?.trim() ? text : undefined;
};

/** What a failed status means for the person. */
export function problemFor(status: number): Problem {
  if (status === 401) return "keyRejected";
  if (status === 403) return "forbidden";
  if (status === 404) return "notFound";
  if (status === 409 || status === 412 || status === 423) return "unavailable";
  if (status === 413) return "tooLarge";
  if (status === 429) return "rateLimited";
  if (status >= 400 && status <= 499) return "rejected";
  return "panelError";
}

/** The `{ total, per_page, data }` page of the panel. */
export function page(value: unknown): { total: number; perPage: number; data: unknown[] } {
  const raw = obj(value);
  return { total: num(raw.total), perPage: num(raw.per_page), data: arr(raw.data) };
}

/** The body must be an object with `field`; anything else is an answer Ravelon cannot read. */
export function field(body: unknown, name: string): unknown {
  const raw = obj(body);
  if (!(name in raw)) throw new CalagopusError("invalidResponse", `no ${name}`);
  return raw[name];
}

export function allocation(value: unknown): Allocation {
  const raw = obj(value);
  return {
    uuid: str(raw.uuid),
    ip: str(raw.ip),
    ...(nonBlank(raw.ip_alias) ? { ipAlias: nonBlank(raw.ip_alias) } : {}),
    port: num(raw.port),
    ...(nonBlank(raw.notes) ? { notes: nonBlank(raw.notes) } : {}),
    primary: bool(raw.is_primary),
  };
}

export function allocationList(body: unknown): AllocationList {
  const list = page(field(body, "allocations"));
  const allocations = list.data.map(allocation).sort((a, b) => Number(!a.primary) - Number(!b.primary) || a.port - b.port);
  return { total: list.total, allocations };
}

export function gameServer(value: unknown): GameServer {
  const raw = obj(value);
  if (typeof raw.uuid !== "string") throw new CalagopusError("invalidResponse", "server without uuid");
  const limits = obj(raw.limits);
  const permissions = arr(raw.permissions)
    .filter((item): item is string => typeof item === "string")
    .slice(0, MAX_PERMISSIONS);
  const description = nonBlank(raw.description);
  const status = optStr(raw.status);
  const nodeUuid = optStr(raw.node_uuid);
  return {
    uuid: raw.uuid,
    uuidShort: str(raw.uuid_short),
    name: str(raw.name),
    ...(description ? { description } : {}),
    ...(status ? { status } : {}),
    owner: bool(raw.is_owner),
    suspended: bool(raw.is_suspended),
    transferring: bool(raw.is_transferring),
    permissions,
    ...(nodeUuid ? { nodeUuid } : {}),
    nodeName: str(raw.node_name),
    nodeMaintenance: bool(raw.node_maintenance_enabled),
    location: str(raw.location_name),
    egg: str(obj(raw.egg).name),
    sftpHost: str(raw.sftp_host),
    sftpPort: num(raw.sftp_port),
    limits: { cpu: num(limits.cpu), memory: num(limits.memory), swap: num(limits.swap), disk: num(limits.disk) },
    ...(raw.allocation && typeof raw.allocation === "object" ? { allocation: allocation(raw.allocation) } : {}),
  };
}

/** One page of the server list and whether another follows. */
export function serverPage(pageNumber: number, body: unknown): ServerPage {
  const wire = page(field(body, "servers"));
  const count = wire.data.length;
  const perPage = wire.perPage === 0 ? SERVERS_PER_PAGE : wire.perPage;
  // An empty page ends the list even if the total says otherwise, and the page limit ends it as well.
  const hasMore = count > 0 && pageNumber * perPage < wire.total && pageNumber < MAX_SERVER_PAGES;
  return { servers: wire.data.map(gameServer), total: wire.total, page: pageNumber, perPage, hasMore };
}

export function resources(body: unknown): Resources {
  const raw = obj(field(body, "resources"));
  return resourceUsage(raw);
}

/** Wings' `ResourceUsage`, from the REST answer or a console `stats` event. */
export function resourceUsage(value: unknown): Resources {
  const raw = obj(value);
  const network = obj(raw.network);
  return {
    state: str(raw.state),
    memoryBytes: num(raw.memory_bytes),
    memoryLimitBytes: num(raw.memory_limit_bytes),
    diskBytes: num(raw.disk_bytes),
    cpuAbsolute: num(raw.cpu_absolute),
    uptime: num(raw.uptime),
    network: { rxBytes: num(network.rx_bytes), txBytes: num(network.tx_bytes) },
  };
}

export function fileEntry(value: unknown): FileEntry {
  const raw = obj(value);
  return {
    name: str(raw.name),
    mode: str(raw.mode),
    size: num(raw.size),
    editable: bool(raw.editable),
    directory: bool(raw.directory),
    file: bool(raw.file),
    symlink: bool(raw.symlink),
    mime: str(raw.mime),
    modified: str(raw.modified),
  };
}

export function directoryPage(pageNumber: number, body: unknown): DirectoryPage {
  const raw = obj(body);
  const entries = page(field(body, "entries"));
  const shown = pageNumber * Math.max(1, entries.perPage);
  return {
    writable: raw.is_filesystem_writable === undefined ? true : bool(raw.is_filesystem_writable),
    total: entries.total,
    hasMore: shown < entries.total && entries.data.length > 0,
    entries: entries.data.map(fileEntry).filter((entry) => entry.name && !entry.name.endsWith(".upload-part")),
  };
}

export function backup(value: unknown): Backup {
  const raw = obj(value);
  return {
    uuid: str(raw.uuid),
    name: str(raw.name),
    isSuccessful: bool(raw.is_successful),
    isLocked: bool(raw.is_locked),
    bytes: num(raw.bytes),
    files: num(raw.files),
    completed: optStr(raw.completed) ?? null,
    created: str(raw.created),
    deletionStatus: optStr(raw.deletion_status) ?? null,
  };
}

export function backupList(body: unknown): BackupList {
  const list = page(field(body, "backups"));
  return { total: list.total, backups: list.data.map(backup) };
}

/** A subuser without the avatar URL (a request to another host) or ignored files. */
export function subuser(value: unknown): Subuser {
  const raw = obj(value);
  const user = obj(raw.user);
  return {
    uuid: str(user.uuid),
    username: short(str(user.username), 128),
    twoFactor: bool(user.totp_enabled),
    permissions: arr(raw.permissions)
      .filter((item): item is string => typeof item === "string")
      .slice(0, MAX_PERMISSIONS),
    created: str(raw.created),
  };
}

export function subuserPage(pageNumber: number, body: unknown): SubuserPage {
  const list = page(field(body, "subusers"));
  return {
    subusers: list.data.map(subuser),
    total: list.total,
    hasMore: list.data.length > 0 && pageNumber * 100 < list.total,
  };
}

/**
 * The permission catalogue by group, in the panel's order (JSON objects
 * keep their order when parsed, for keys that are not numbers).
 */
export function permissionCatalog(body: unknown): PermissionGroup[] {
  const groups = obj(obj(body).server_permissions);
  return Object.entries(groups)
    .slice(0, MAX_PERMISSION_GROUPS)
    .map(([key, value]) => {
      const group = obj(value);
      return {
        key,
        description: str(group.description),
        permissions: Object.entries(obj(group.permissions))
          .slice(0, MAX_PERMISSIONS)
          .map(([name, description]) => ({ key: `${key}.${name}`, description: str(description) })),
      };
    });
}

export function account(body: unknown): Account {
  const user = obj(field(body, "user"));
  return { username: short(str(user.username), 128), admin: bool(user.admin) };
}

/** The websocket ticket: a ten-minute token and the Wings socket URL. */
export function websocketTicket(body: unknown): { token: string; url: string } {
  const raw = obj(body);
  if (typeof raw.token !== "string" || typeof raw.url !== "string") throw new CalagopusError("invalidResponse", "no ticket");
  return { token: raw.token, url: raw.url };
}

function adminHasMore(pageNumber: number, count: number, total: number) {
  return count > 0 && pageNumber * ADMIN_PER_PAGE < total && pageNumber < MAX_ADMIN_PAGES;
}

export function panelUser(value: unknown): PanelUser {
  const raw = obj(value);
  return {
    uuid: str(raw.uuid),
    username: short(str(raw.username), 128),
    email: short(str(raw.email), 320),
    admin: bool(raw.admin),
    suspended: bool(raw.suspended),
    twoFactor: bool(raw.totp_enabled),
  };
}

export function panelUserPage(pageNumber: number, body: unknown): PanelUserPage {
  const list = page(field(body, "users"));
  return { users: list.data.map(panelUser), total: list.total, hasMore: adminHasMore(pageNumber, list.data.length, list.total) };
}

export function ownedServer(value: unknown): OwnedServer {
  const raw = obj(value);
  const uuid = str(raw.uuid);
  const owner = obj(raw.owner);
  const node = obj(raw.node);
  return {
    uuid,
    uuidShort: str(raw.uuid_short) || uuid.slice(0, 8),
    name: short(str(raw.name), 255),
    ownerUuid: str(owner.uuid),
    ownerName: short(str(owner.username), 128),
    nodeUuid: str(node.uuid),
    nodeName: short(str(node.name), 255),
  };
}

export function ownedServerPage(pageNumber: number, body: unknown): OwnedServerPage {
  const list = page(field(body, "servers"));
  return { servers: list.data.map(ownedServer), total: list.total, hasMore: adminHasMore(pageNumber, list.data.length, list.total) };
}

function hostOfUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    return new URL(raw).hostname.replace(/^\[|\]$/g, "") || null;
  } catch {
    return null;
  }
}

/** A node without its token. */
export function panelNode(value: unknown): PanelNode {
  const raw = obj(value);
  const location = obj(raw.location);
  const host = hostOfUrl(raw.public_url) ?? hostOfUrl(raw.url) ?? "";
  const description = nonBlank(raw.description);
  const flag = optStr(location.flag);
  return {
    uuid: str(raw.uuid),
    name: short(str(raw.name), 255),
    ...(description ? { description } : {}),
    location: short(str(location.name), 255),
    ...(flag ? { locationFlag: flag } : {}),
    maintenance: bool(raw.maintenance_enabled),
    deployment: bool(raw.deployment_enabled),
    host,
    sftpHost: optStr(raw.sftp_host) ?? host,
    sftpPort: num(raw.sftp_port),
    memory: num(raw.memory),
    disk: num(raw.disk),
  };
}

export function panelNodePage(pageNumber: number, body: unknown): PanelNodePage {
  const list = page(field(body, "nodes"));
  return { nodes: list.data.map(panelNode), total: list.total, hasMore: adminHasMore(pageNumber, list.data.length, list.total) };
}

export function nodeCapacity(body: unknown): NodeCapacity {
  const raw = obj(body);
  const limits = obj(raw.limits);
  const allocated = obj(raw.allocated);
  return {
    limits: { memory: num(limits.memory), disk: num(limits.disk) },
    allocated: { servers: num(allocated.servers), cpu: num(allocated.cpu), memory: num(allocated.memory), disk: num(allocated.disk) },
  };
}
