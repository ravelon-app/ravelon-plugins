/**
 * The Calagopus shapes the plugin works with: what the panel's client and
 * admin APIs (Calagopus Panel and Wings 1.2.11) return, trimmed to what the
 * views show. `wire.ts` reads the panel's JSON into these.
 */

/** Why something failed, in words the person can act on (`calagopus.problem.*`). */
export type Problem =
  | "disabled"
  | "vaultUnavailable"
  | "panelNotFound"
  | "invalidUrl"
  | "insecureUrl"
  | "noKey"
  | "keyRejected"
  | "forbidden"
  | "notFound"
  | "unavailable"
  | "tooLarge"
  | "notText"
  | "changed"
  | "rateLimited"
  | "rejected"
  | "panelError"
  | "unreachable"
  | "invalidResponse"
  | "cancelled"
  | "timedOut"
  | "invalidKey"
  | "limit"
  | "invalidInput";

export class CalagopusError extends Error {
  constructor(
    readonly problem: Problem,
    detail?: string,
  ) {
    super(detail ? `${problem}: ${detail}` : problem);
  }
}

export function problemOf(error: unknown): Problem | null {
  return error instanceof CalagopusError ? error.problem : null;
}

/** A connected panel as this device keeps it (plugin storage; the key is a secret slot). */
export interface PanelConfig {
  id: string;
  label: string;
  /** Normalized: https (or http to this computer), no trailing slash. */
  url: string;
  account?: string;
  admin: boolean;
  /** Server UUIDs starred in the list. */
  favorites: string[];
  /** Node UUID → id of the saved SSH host linked to it. */
  nodeHosts: Record<string, string>;
  /** What the key was asked to allow beyond the standard set. */
  access: KeyAccess;
}

export interface KeyAccess {
  manageUsers: boolean;
  admin: boolean;
  changeOwners: boolean;
}

export interface Limits {
  /** Percent of one core; 0 unlimited. */
  cpu: number;
  /** MiB; 0 unlimited. */
  memory: number;
  /** MiB; 0 none, -1 unlimited. */
  swap: number;
  /** MiB; 0 unlimited. */
  disk: number;
}

export interface Allocation {
  uuid: string;
  ip: string;
  ipAlias?: string;
  port: number;
  notes?: string;
  primary: boolean;
}

export interface GameServer {
  uuid: string;
  uuidShort: string;
  name: string;
  description?: string;
  /** `installing`, `install_failed`, `restoring_backup` or `backup_restore_failed`; absent when ready. */
  status?: string;
  owner: boolean;
  suspended: boolean;
  transferring: boolean;
  /** The account's grants on this server (`*` for owners and admins). */
  permissions: string[];
  nodeUuid?: string;
  nodeName: string;
  nodeMaintenance: boolean;
  location: string;
  egg: string;
  sftpHost: string;
  sftpPort: number;
  limits: Limits;
  allocation?: Allocation;
}

export interface ServerPage {
  servers: GameServer[];
  total: number;
  page: number;
  perPage: number;
  hasMore: boolean;
}

export interface Resources {
  state: string;
  memoryBytes: number;
  memoryLimitBytes: number;
  diskBytes: number;
  cpuAbsolute: number;
  uptime: number;
  network: { rxBytes: number; txBytes: number };
}

export interface FileEntry {
  name: string;
  mode: string;
  size: number;
  editable: boolean;
  directory: boolean;
  file: boolean;
  symlink: boolean;
  mime: string;
  modified: string;
}

export interface DirectoryPage {
  writable: boolean;
  total: number;
  hasMore: boolean;
  entries: FileEntry[];
}

export interface Backup {
  uuid: string;
  name: string;
  isSuccessful: boolean;
  isLocked: boolean;
  bytes: number;
  files: number;
  completed?: string | null;
  created: string;
  deletionStatus?: string | null;
}

export interface BackupList {
  total: number;
  backups: Backup[];
}

export interface AllocationList {
  total: number;
  allocations: Allocation[];
}

export interface Subuser {
  uuid: string;
  username: string;
  twoFactor: boolean;
  permissions: string[];
  created: string;
}

export interface SubuserPage {
  subusers: Subuser[];
  total: number;
  hasMore: boolean;
}

export interface PermissionEntry {
  /** `group.name`, as the panel checks it. */
  key: string;
  description: string;
}

export interface PermissionGroup {
  key: string;
  description: string;
  permissions: PermissionEntry[];
}

export interface Account {
  username: string;
  admin: boolean;
}

export interface PanelUser {
  uuid: string;
  username: string;
  email: string;
  admin: boolean;
  suspended: boolean;
  twoFactor: boolean;
}

export interface PanelUserPage {
  users: PanelUser[];
  total: number;
  hasMore: boolean;
}

export interface OwnedServer {
  uuid: string;
  uuidShort: string;
  name: string;
  ownerUuid: string;
  ownerName: string;
  nodeUuid: string;
  nodeName: string;
}

export interface OwnedServerPage {
  servers: OwnedServer[];
  total: number;
  hasMore: boolean;
}

export interface PanelNode {
  uuid: string;
  name: string;
  description?: string;
  location: string;
  locationFlag?: string;
  maintenance: boolean;
  deployment: boolean;
  host: string;
  sftpHost: string;
  sftpPort: number;
  memory: number;
  disk: number;
}

export interface PanelNodePage {
  nodes: PanelNode[];
  total: number;
  hasMore: boolean;
}

export interface NodeCapacity {
  limits: { memory: number; disk: number };
  allocated: { servers: number; cpu: number; memory: number; disk: number };
}

export type PowerAction = "start" | "stop" | "restart" | "kill";

/** Pages of the panel's web interface Ravelon links to. */
export type PanelSection =
  | "dashboard"
  | "apiKeys"
  | "server"
  | "files"
  | "backups"
  | "schedules"
  | "databases"
  | "subusers"
  | "network"
  | "startup"
  | "settings"
  | "activity";
