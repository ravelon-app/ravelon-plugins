import { describe, expect, it } from "vitest";
import { PERMISSION_GROUPS } from "../src/fixtures";
import { aliasTarget, connectAddress, grantable, groupState, matchPeople, peopleOf, toggleGroup, userRights } from "../src/people";
import type { Subuser as CalagopusSubuser } from "../src/types";

const sub = (uuid: string, username: string, permissions: string[] = ["control.console"]): CalagopusSubuser => ({
  uuid,
  username,
  twoFactor: false,
  permissions,
  created: "2026-01-01T00:00:00Z",
});

describe("the address players join", () => {
  it("prefers the alias, brackets IPv6 and keeps the port", () => {
    expect(connectAddress({ ip: "203.0.113.10", port: 25565 })).toBe("203.0.113.10:25565");
    expect(connectAddress({ ip: "203.0.113.10", ipAlias: "mc.example.net", port: 25565 })).toBe("mc.example.net:25565");
    expect(connectAddress({ ip: "2001:db8::1", port: 7777 })).toBe("[2001:db8::1]:7777");
    expect(connectAddress({ ip: "[2001:db8::1]", port: 7777 })).toBe("[2001:db8::1]:7777");
    // No allocation, or one without a host: nothing is made up.
    expect(connectAddress(undefined)).toBeNull();
    expect(connectAddress({ ip: " ", port: 1 })).toBeNull();
  });

  it("names the IP behind an alias only when there is one", () => {
    expect(aliasTarget({ ip: "203.0.113.10", ipAlias: "ark.example.net", port: 7777 })).toBe("203.0.113.10:7777");
    expect(aliasTarget({ ip: "203.0.113.10", port: 7777 })).toBeNull();
    expect(aliasTarget({ ip: "203.0.113.10", ipAlias: "203.0.113.10", port: 7777 })).toBeNull();
  });
});

describe("permissions a subuser editor offers", () => {
  it("lists only what the account holds on the server, and all of it with `*`", () => {
    const limited = grantable(PERMISSION_GROUPS, { permissions: ["control.console", "control.start", "files.read"] });
    expect(limited.map((group) => group.key)).toEqual(["control", "files"]);
    expect(limited.flatMap((group) => group.permissions.map((item) => item.key))).toEqual([
      "control.console",
      "control.start",
      "files.read",
    ]);
    expect(grantable(PERMISSION_GROUPS, { permissions: ["*"] })).toHaveLength(PERMISSION_GROUPS.length);
    expect(grantable(PERMISSION_GROUPS, { permissions: [] })).toEqual([]);
  });

  it("switches a group on and off together and reports a partial group", () => {
    const control = PERMISSION_GROUPS[0];
    expect(groupState(control, new Set())).toBe("none");
    expect(groupState(control, new Set(["control.console"]))).toBe("some");
    const all = toggleGroup(control, new Set(["control.console", "files.read"]));
    expect(groupState(control, all)).toBe("all");
    expect(all.has("files.read")).toBe(true);
    const none = toggleGroup(control, all);
    expect(groupState(control, none)).toBe("none");
    expect([...none]).toEqual(["files.read"]);
  });

  it("reads what the account may do with a server's users from its grants", () => {
    expect(userRights({ permissions: ["*"] })).toEqual({ read: true, create: true, update: true, remove: true });
    expect(userRights({ permissions: ["subusers.read"] })).toEqual({ read: true, create: false, update: false, remove: false });
  });
});

describe("people across servers", () => {
  const servers = [
    { uuid: "s1", uuidShort: "s1", name: "ARK The Island" },
    { uuid: "s2", uuidShort: "s2", name: "Minecraft Survival" },
  ];

  it("lists each person once with the servers they reach, owners included when read", () => {
    const people = peopleOf({
      panelId: "p",
      servers,
      subusers: { s1: [sub("u2", "mara"), sub("u3", "jonas")], s2: [sub("u2", "mara", ["control.console", "files.read"])], s3: undefined },
      owners: [
        { uuid: "s1", uuidShort: "s1", name: "ARK The Island", ownerUuid: "u1", ownerName: "alex", nodeUuid: "n", nodeName: "game01" },
      ],
    });
    expect(people.map((person) => person.username)).toEqual(["alex", "jonas", "mara"]);
    const mara = people.find((person) => person.username === "mara");
    expect(mara?.servers.map((server) => [server.name, server.role, server.permissions])).toEqual([
      ["ARK The Island", "subuser", 1],
      ["Minecraft Survival", "subuser", 2],
    ]);
    expect(people[0].servers).toMatchObject([{ name: "ARK The Island", role: "owner" }]);
  });

  it("leaves servers whose users were not read out instead of guessing", () => {
    expect(peopleOf({ panelId: "p", servers, subusers: {} })).toEqual([]);
  });

  it("finds a person by name or by one of their servers", () => {
    const people = peopleOf({ panelId: "p", servers, subusers: { s1: [sub("u2", "mara")], s2: [sub("u3", "jonas")] } });
    expect(matchPeople(people, "MAR").map((person) => person.username)).toEqual(["mara"]);
    expect(matchPeople(people, "survival").map((person) => person.username)).toEqual(["jonas"]);
    expect(matchPeople(people, " ")).toHaveLength(2);
  });
});
