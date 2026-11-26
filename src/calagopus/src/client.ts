/**
 * The Calagopus client and admin APIs as far as the plugin uses them: a
 * port of ravelon-app's `src-tauri/src/calagopus/api.rs` and `admin.rs` on
 * top of `ravelon.net.fetch`. The key never reaches this code: requests
 * carry `Authorization: Bearer {{secret:panel.<id>}}` and Ravelon puts the
 * key in, for the panel's origin only. A refused request comes back as a
 * `CalagopusError` with the panel's status mapped to a `Problem`; failed
 * response bodies are never passed on.
 */
import type { FetchInit, FetchResult } from "@ravelon/plugin-sdk";
import { secretRef } from "@ravelon/plugin-sdk";
import { checkBackupName, checkEmail, checkPath, checkPermissions, checkSearch, checkUuid, keySlot, MAX_FILE_BYTES } from "./checks";
import {
  type Account,
  type AllocationList,
  type Backup,
  type BackupList,
  CalagopusError,
  type DirectoryPage,
  type GameServer,
  type NodeCapacity,
  type OwnedServerPage,
  type PanelNodePage,
  type PanelUserPage,
  type PermissionGroup,
  type PowerAction,
  type Resources,
  type ServerPage,
  type Subuser,
  type SubuserPage,
} from "./types";
import * as wire from "./wire";

export type Fetcher = (url: string, init: FetchInit) => Promise<FetchResult>;

/** A request template (`editor.open`) with the key reference in place. */
export interface Template {
  url: string;
  method: string;
  headers: Record<string, string>;
}

export class PanelClient {
  constructor(
    readonly panelId: string,
    /** Normalized base URL, no trailing slash. */
    readonly base: string,
    private readonly fetcher: Fetcher,
  ) {}

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { Authorization: `Bearer ${secretRef(keySlot(this.panelId))}`, Accept: "application/json", ...extra };
  }

  url(path: string, query: Record<string, string | number | null | undefined> = {}): string {
    const url = new URL(`${this.base}${path}`);
    for (const [name, value] of Object.entries(query)) {
      if (value !== null && value !== undefined) url.searchParams.append(name, String(value));
    }
    return url.toString();
  }

  private async send(
    method: string,
    path: string,
    options: {
      query?: Record<string, string | number | null | undefined>;
      json?: unknown;
      text?: string;
      responseType?: "json" | "text";
    } = {},
  ): Promise<unknown> {
    const headers = this.headers(
      options.json !== undefined
        ? { "Content-Type": "application/json" }
        : options.text !== undefined
          ? { "Content-Type": "text/plain" }
          : {},
    );
    let result: FetchResult;
    try {
      result = await this.fetcher(this.url(path, options.query), {
        method,
        headers,
        ...(options.json !== undefined ? { body: JSON.stringify(options.json) } : {}),
        ...(options.text !== undefined ? { body: options.text } : {}),
        responseType: options.responseType ?? "json",
      });
    } catch (error) {
      // The bridge refused (origin not granted, no key stored) or the panel is unreachable.
      const message = error instanceof Error ? error.message : String(error);
      if (/secret|slot/i.test(message)) throw new CalagopusError("noKey", message);
      throw new CalagopusError("unreachable", message);
    }
    if (result.status < 200 || result.status > 299) throw new CalagopusError(wire.problemFor(result.status));
    return result.body;
  }

  private get(path: string, query?: Record<string, string | number | null | undefined>) {
    return this.send("GET", path, { query });
  }

  /** The account the key belongs to; any valid key may read it. */
  async account(): Promise<Account> {
    return wire.account(await this.get("/api/client/account"));
  }

  async serversPage(page: number, search?: string | null): Promise<ServerPage> {
    if (page < 1 || page > wire.MAX_SERVER_PAGES) throw new CalagopusError("invalidInput");
    const body = await this.get("/api/client/servers", { page, per_page: wire.SERVERS_PER_PAGE, search: checkSearch(search) });
    return wire.serverPage(page, body);
  }

  async server(uuid: string): Promise<GameServer> {
    return wire.gameServer(wire.field(await this.get(`/api/client/servers/${checkUuid(uuid)}`), "server"));
  }

  async resources(uuid: string): Promise<Resources> {
    return wire.resources(await this.get(`/api/client/servers/${checkUuid(uuid)}/resources`));
  }

  async power(uuid: string, action: PowerAction): Promise<void> {
    await this.send("POST", `/api/client/servers/${checkUuid(uuid)}/power`, { json: { action }, responseType: "text" });
  }

  /** A ticket for the server's console socket, valid ten minutes. */
  async websocket(uuid: string): Promise<{ token: string; url: string }> {
    return wire.websocketTicket(await this.get(`/api/client/servers/${checkUuid(uuid)}/websocket`));
  }

  async listDirectory(uuid: string, directory: string, page = 1): Promise<DirectoryPage> {
    const body = await this.get(`/api/client/servers/${checkUuid(uuid)}/files/list`, {
      directory: checkPath(directory),
      page,
      per_page: 100,
      sort: "name_asc",
    });
    return wire.directoryPage(page, body);
  }

  /** `editor.open` templates: Ravelon reads and writes the file under the `net.fetch` rules. */
  fileTemplates(uuid: string, path: string): { read: Template; write: Template } {
    const server = checkUuid(uuid);
    const file = checkPath(path);
    return {
      read: { url: this.url(`/api/client/servers/${server}/files/contents`, { file }), method: "GET", headers: this.headers() },
      write: {
        url: this.url(`/api/client/servers/${server}/files/write`, { file }),
        method: "POST",
        headers: this.headers({ "Content-Type": "text/plain" }),
      },
    };
  }

  async backups(uuid: string): Promise<BackupList> {
    return wire.backupList(await this.get(`/api/client/servers/${checkUuid(uuid)}/backups`, { page: 1, per_page: 100 }));
  }

  async createBackup(uuid: string, name?: string | null): Promise<Backup> {
    const checked = checkBackupName(name);
    const body = await this.send("POST", `/api/client/servers/${checkUuid(uuid)}/backups`, {
      json: { ignored_files: [], ...(checked ? { name: checked } : {}) },
    });
    return wire.backup(wire.field(body, "backup"));
  }

  async allocations(uuid: string): Promise<AllocationList> {
    return wire.allocationList(await this.get(`/api/client/servers/${checkUuid(uuid)}/allocations`, { page: 1, per_page: 100 }));
  }

  async subusers(uuid: string, page = 1): Promise<SubuserPage> {
    return wire.subuserPage(page, await this.get(`/api/client/servers/${checkUuid(uuid)}/subusers`, { page, per_page: 100 }));
  }

  /** Invites an account by email; the panel refuses grants the key's account does not hold itself. */
  async addSubuser(uuid: string, email: string, permissions: readonly string[]): Promise<Subuser> {
    const body = await this.send("POST", `/api/client/servers/${checkUuid(uuid)}/subusers`, {
      json: { email: checkEmail(email), permissions: checkPermissions(permissions), ignored_files: [] },
    });
    return wire.subuser(wire.field(body, "subuser"));
  }

  async updateSubuser(uuid: string, user: string, permissions: readonly string[]): Promise<void> {
    await this.send("PATCH", `/api/client/servers/${checkUuid(uuid)}/subusers/${checkUuid(user)}`, {
      json: { permissions: checkPermissions(permissions) },
      responseType: "text",
    });
  }

  async removeSubuser(uuid: string, user: string): Promise<void> {
    await this.send("DELETE", `/api/client/servers/${checkUuid(uuid)}/subusers/${checkUuid(user)}`, { responseType: "text" });
  }

  async permissionCatalog(): Promise<PermissionGroup[]> {
    return wire.permissionCatalog(await this.get("/api/client/permissions"));
  }

  // ---- Admin API (`users.read`, `servers.read`, `nodes.read`, `servers.update`)

  private adminQuery(page: number, search?: string | null) {
    if (page < 1 || page > wire.MAX_ADMIN_PAGES) throw new CalagopusError("invalidInput");
    return { page, per_page: wire.ADMIN_PER_PAGE, search: checkSearch(search) };
  }

  async adminUsers(page: number, search?: string | null): Promise<PanelUserPage> {
    return wire.panelUserPage(page, await this.get("/api/admin/users", this.adminQuery(page, search)));
  }

  async adminServers(page: number, search?: string | null, user?: string | null): Promise<OwnedServerPage> {
    const path = user ? `/api/admin/users/${checkUuid(user)}/servers` : "/api/admin/servers";
    return wire.ownedServerPage(page, await this.get(path, this.adminQuery(page, search)));
  }

  async adminNodes(page: number): Promise<PanelNodePage> {
    return wire.panelNodePage(page, await this.get("/api/admin/nodes", this.adminQuery(page)));
  }

  async adminNodeCapacity(node: string): Promise<NodeCapacity> {
    return wire.nodeCapacity(await this.get(`/api/admin/nodes/${checkUuid(node)}/capacity`));
  }

  /** Gives a server to another account; only the owner changes. */
  async adminSetOwner(server: string, owner: string): Promise<void> {
    await this.send("PATCH", `/api/admin/servers/${checkUuid(server)}`, { json: { owner_uuid: checkUuid(owner) }, responseType: "text" });
  }
}

export { MAX_FILE_BYTES };
