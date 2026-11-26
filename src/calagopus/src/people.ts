/**
 * Addresses, people and permissions of game servers, without React: the
 * address players connect to, who has access to which server, and the
 * permission groups a subuser editor shows. Nothing here asks the panel;
 * missing data stays missing, it is never estimated.
 */

import { hasPermission } from "./model";
import type {
  Allocation as CalagopusAllocation,
  OwnedServer as CalagopusOwnedServer,
  PermissionGroup as CalagopusPermissionGroup,
  GameServer as CalagopusServer,
  Subuser as CalagopusSubuser,
} from "./types";

/** `host:port` players type; IPv6 in brackets. The alias wins over the IP. */
export function connectAddress(allocation: Pick<CalagopusAllocation, "ip" | "ipAlias" | "port"> | null | undefined): string | null {
  if (!allocation) return null;
  const host = (allocation.ipAlias?.trim() || allocation.ip.trim()).replace(/^\[|\]$/g, "");
  if (!host) return null;
  const shown = host.includes(":") ? `[${host}]` : host;
  return allocation.port > 0 ? `${shown}:${allocation.port}` : shown;
}

/** The IP behind an alias, shown beside it; `null` without an alias. */
export function aliasTarget(allocation: Pick<CalagopusAllocation, "ip" | "ipAlias" | "port"> | null | undefined): string | null {
  if (!allocation?.ipAlias?.trim() || allocation.ipAlias.trim() === allocation.ip.trim()) return null;
  return connectAddress({ ip: allocation.ip, port: allocation.port });
}

/** A limit in MiB for people: `null` means unlimited (0). */
export function mib(value: number): number | null {
  return value > 0 ? value * 1024 * 1024 : null;
}

/** Whether a server permission is the account's on this server (the key may still be narrower). */
export const may = (server: Pick<CalagopusServer, "permissions">, permission: string) => hasPermission(server.permissions, permission);

/** What the account may do with the server's users, from its grants. */
export function userRights(server: Pick<CalagopusServer, "permissions">) {
  return {
    read: may(server, "subusers.read"),
    create: may(server, "subusers.create"),
    update: may(server, "subusers.update"),
    remove: may(server, "subusers.delete"),
  };
}

/**
 * The catalogue for the editor: only permissions the account holds on the
 * server (the panel refuses any other), groups without one left out.
 */
export function grantable(
  groups: readonly CalagopusPermissionGroup[],
  server: Pick<CalagopusServer, "permissions">,
): CalagopusPermissionGroup[] {
  return groups
    .map((group) => ({ ...group, permissions: group.permissions.filter((permission) => may(server, permission.key)) }))
    .filter((group) => group.permissions.length > 0);
}

/** Per group: how many of its permissions `chosen` holds. */
export function groupState(group: CalagopusPermissionGroup, chosen: ReadonlySet<string>): "none" | "some" | "all" {
  const count = group.permissions.filter((permission) => chosen.has(permission.key)).length;
  return count === 0 ? "none" : count === group.permissions.length ? "all" : "some";
}

/** A group's permissions switched on or off together. */
export function toggleGroup(group: CalagopusPermissionGroup, chosen: ReadonlySet<string>): Set<string> {
  const next = new Set(chosen);
  const on = groupState(group, chosen) !== "all";
  for (const permission of group.permissions) {
    if (on) next.add(permission.key);
    else next.delete(permission.key);
  }
  return next;
}

/** One person and the servers they can reach, as the users view lists them. */
export interface PersonAccess {
  /** Panel account UUID. */
  uuid: string;
  username: string;
  servers: {
    key: string;
    panelId: string;
    uuid: string;
    uuidShort: string;
    name: string;
    role: "owner" | "subuser";
    permissions: number;
  }[];
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/**
 * People across the servers whose users were read: subusers per server and,
 * when an administrator's key read them, the owners. Each person once per
 * panel; servers by name.
 */
export function peopleOf(input: {
  panelId: string;
  servers: readonly Pick<CalagopusServer, "uuid" | "uuidShort" | "name">[];
  subusers: Readonly<Record<string, readonly CalagopusSubuser[] | undefined>>;
  owners?: readonly CalagopusOwnedServer[];
}): PersonAccess[] {
  const people = new Map<string, PersonAccess>();
  const add = (uuid: string, username: string, entry: PersonAccess["servers"][number]) => {
    const person = people.get(uuid) ?? { uuid, username, servers: [] };
    if (!person.servers.some((server) => server.key === entry.key && server.role === entry.role)) person.servers.push(entry);
    people.set(uuid, person);
  };
  const known = new Map(input.servers.map((server) => [server.uuid, server]));
  for (const owned of input.owners ?? []) {
    const server = known.get(owned.uuid) ?? owned;
    add(owned.ownerUuid, owned.ownerName, {
      key: `${input.panelId}/${owned.uuid}`,
      panelId: input.panelId,
      uuid: owned.uuid,
      uuidShort: server.uuidShort,
      name: server.name,
      role: "owner",
      permissions: 0,
    });
  }
  for (const [serverUuid, list] of Object.entries(input.subusers)) {
    const server = known.get(serverUuid);
    if (!server || !list) continue;
    for (const subuser of list) {
      add(subuser.uuid, subuser.username, {
        key: `${input.panelId}/${serverUuid}`,
        panelId: input.panelId,
        uuid: serverUuid,
        uuidShort: server.uuidShort,
        name: server.name,
        role: "subuser",
        permissions: subuser.permissions.length,
      });
    }
  }
  return [...people.values()]
    .map((person) => ({ ...person, servers: person.servers.sort((a, b) => byName.compare(a.name, b.name)) }))
    .sort((a, b) => byName.compare(a.username, b.username) || a.uuid.localeCompare(b.uuid));
}

/** People whose name or one of whose servers matches the search. */
export function matchPeople(people: readonly PersonAccess[], query: string): PersonAccess[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...people];
  return people.filter(
    (person) =>
      person.username.toLowerCase().includes(needle) || person.servers.some((server) => server.name.toLowerCase().includes(needle)),
  );
}
