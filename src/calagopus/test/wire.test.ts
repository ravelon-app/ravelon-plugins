// Ported from ravelon-app's src-tauri/src/calagopus/api.rs and admin.rs tests.
import { describe, expect, it } from "vitest";
import * as wire from "../src/wire";

describe("statuses", () => {
  it("map to what the person can do", () => {
    expect(wire.problemFor(401)).toBe("keyRejected");
    expect(wire.problemFor(403)).toBe("forbidden");
    expect(wire.problemFor(404)).toBe("notFound");
    expect(wire.problemFor(409)).toBe("unavailable");
    expect(wire.problemFor(413)).toBe("tooLarge");
    expect(wire.problemFor(417)).toBe("rejected");
    expect(wire.problemFor(429)).toBe("rateLimited");
    expect(wire.problemFor(500)).toBe("panelError");
    expect(wire.problemFor(502)).toBe("panelError");
  });
});

describe("panel shapes", () => {
  it("read a server into the list shape", () => {
    // `ApiServer` of Calagopus 1.2.11, trimmed, plus fields it must ignore.
    const server = wire.gameServer({
      uuid: "123e4567-e89b-12d3-a456-426614174000",
      uuid_short: "123e4567",
      allocation: null,
      egg: { uuid: "x", name: "Paper" },
      egg_configuration: {},
      status: null,
      is_owner: false,
      is_suspended: false,
      is_transferring: false,
      permissions: ["control.console", "files.read"],
      ignored_files: [],
      location_uuid: "x",
      location_name: "Vienna",
      node_uuid: "223e4567-e89b-12d3-a456-426614174000",
      node_name: "node-1",
      node_maintenance_enabled: false,
      sftp_host: "node.example.com",
      sftp_port: 2022,
      name: "Survival",
      description: "",
      limits: { cpu: 200, memory: 4096, swap: 0, disk: 10240, io_weight: null },
      startup: "java",
      created: "2026-01-01T00:00:00Z",
    });
    expect(server.name).toBe("Survival");
    expect(server.egg).toBe("Paper");
    expect(server.description).toBeUndefined();
    expect(server.status).toBeUndefined();
    expect(server.limits.memory).toBe(4096);
    expect(server.nodeName).toBe("node-1");
    expect(server.permissions).toHaveLength(2);
    expect(JSON.stringify(server)).not.toContain("ignored_files");
  });

  it("read the address, ports and people", () => {
    const server = wire.gameServer({
      uuid: "123e4567-e89b-12d3-a456-426614174000",
      name: "ark-island",
      limits: { cpu: 400, memory: 16384, swap: -1, disk: 51200 },
      allocation: { uuid: "a1", ip: "203.0.113.10", ip_alias: "", port: 7777, notes: null, is_primary: true, created: "x" },
    });
    expect(server.allocation).toMatchObject({ ip: "203.0.113.10", port: 7777, primary: true });
    // An empty alias is no alias.
    expect(server.allocation?.ipAlias).toBeUndefined();
    expect(server.limits.swap).toBe(-1);

    const subuser = wire.subuser({
      user: { uuid: "u1", username: "mara", avatar: "https://cdn.example/a.png", totp_enabled: true, created: "x" },
      permissions: ["control.console"],
      ignored_files: ["/secrets"],
      created: "2026-01-01T00:00:00Z",
    });
    expect(subuser.username).toBe("mara");
    expect(subuser.twoFactor).toBe(true);
    // No avatar URL (a request to another host) and no ignored files.
    expect(JSON.stringify(subuser)).not.toMatch(/avatar|secrets|ignored/);

    // The panel's order survives, not an alphabetical one.
    const catalog = wire.permissionCatalog({
      server_permissions: {
        control: { description: "C", permissions: { console: "Send" } },
        subusers: {},
        files: { permissions: { read: "R" } },
      },
    });
    expect(catalog.map((group) => group.key)).toEqual(["control", "subusers", "files"]);
    expect(catalog[0].permissions).toEqual([{ key: "control.console", description: "Send" }]);

    const ports = wire.allocationList({
      allocations: {
        total: 2,
        data: [
          { uuid: "b", ip: "1.2.3.4", port: 2, is_primary: false },
          { uuid: "a", ip: "1.2.3.4", port: 9, is_primary: true },
        ],
      },
    });
    expect(ports.allocations.map((item) => item.uuid)).toEqual(["a", "b"]);
  });

  const page = (total: number, perPage: number, count: number) => ({
    servers: {
      total,
      per_page: perPage,
      data: Array.from({ length: count }, (_, index) => ({
        uuid: `123e4567-e89b-12d3-a456-${String(index).padStart(12, "0")}`,
        name: `server-${index}`,
      })),
    },
  });

  it("say whether another server page follows", () => {
    const first = wire.serverPage(1, page(10_000, 100, 100));
    expect([first.servers.length, first.total, first.hasMore, first.perPage]).toEqual([100, 10_000, true, 100]);
    // The last page, smaller pages than asked for, an empty page despite a larger total, the page limit.
    expect(wire.serverPage(100, page(10_000, 100, 100)).hasMore).toBe(false);
    const smaller = wire.serverPage(2, page(120, 50, 50));
    expect([smaller.perPage, smaller.hasMore]).toEqual([50, true]);
    expect(wire.serverPage(3, page(10_000, 100, 0)).hasMore).toBe(false);
    expect(wire.serverPage(wire.MAX_SERVER_PAGES, page(1_000_000, 100, 100)).hasMore).toBe(false);
    // A missing `per_page` counts as the size Ravelon asked for.
    expect(wire.serverPage(1, page(150, 0, 100)).hasMore).toBe(true);
    expect(() => wire.serverPage(1, { nothing: true })).toThrow(/invalidResponse/);
  });

  it("read backups and usage", () => {
    const backup = wire.backup({
      uuid: "b",
      backup_group_uuid: null,
      kind: "server",
      name: "Nightly",
      ignored_files: [],
      is_successful: false,
      is_locked: false,
      checksum: null,
      bytes: 0,
      files: 0,
      deletion_status: null,
      completed: null,
      created: "2026-01-01T00:00:00Z",
    });
    expect(backup.completed).toBeNull();
    expect(backup.isSuccessful).toBe(false);
    const usage = wire.resources({
      resources: {
        memory_bytes: 10,
        memory_limit_bytes: 20,
        disk_bytes: 30,
        trash_bytes: 0,
        state: "running",
        network: { rx_bytes: 1, rx_packets: 1, tx_bytes: 2, tx_packets: 2 },
        cpu_absolute: 12.5,
        cpu_limit_absolute: 200,
        uptime: 1000,
      },
    });
    expect(usage.state).toBe("running");
    expect(usage.memoryBytes).toBe(10);
    expect(usage.network.txBytes).toBe(2);
  });

  it("read a directory and leave out upload parts", () => {
    const listing = wire.directoryPage(1, {
      entries: {
        total: 3,
        per_page: 100,
        data: [{ name: "a.txt", file: true, editable: true }, { name: "b.upload-part" }, { name: "dir", directory: true }],
      },
    });
    expect(listing.writable).toBe(true);
    expect(listing.entries.map((entry) => entry.name)).toEqual(["a.txt", "dir"]);
    expect(listing.hasMore).toBe(false);
  });
});

describe("admin shapes", () => {
  it("read into their trimmed shapes without tokens", () => {
    const owned = wire.ownedServer({
      uuid: "123e4567-e89b-12d3-a456-426614174000",
      uuid_short: "123e4567",
      name: "ark-island",
      owner: { uuid: "u1", username: "mara", email: "mara@example.com", admin: false },
      node: { uuid: "n1", name: "game01", token: "secret-node-token", url: "https://game01.example.com" },
      allocation: null,
    });
    expect(owned.ownerName).toBe("mara");
    expect(owned.nodeName).toBe("game01");
    expect(JSON.stringify(owned)).not.toContain("secret-node-token");

    const node = wire.panelNode({
      uuid: "n1",
      name: "game01",
      description: "",
      location: { uuid: "l1", name: "Vienna", flag: "at" },
      maintenance_enabled: false,
      deployment_enabled: true,
      public_url: null,
      url: "https://wings.game01.example.com:8443/",
      sftp_host: null,
      sftp_port: 2022,
      memory: 65536,
      disk: 512000,
      token_id: "abc",
      token: "secret-node-token",
    });
    expect(node.host).toBe("wings.game01.example.com");
    expect(node.sftpHost).toBe("wings.game01.example.com");
    expect(node.locationFlag).toBe("at");
    expect(node.description).toBeUndefined();
    expect(JSON.stringify(node)).not.toContain("secret");

    const user = wire.panelUser({
      uuid: "u1",
      username: "mara",
      email: "mara@example.com",
      admin: true,
      suspended: false,
      totp_enabled: true,
      name_first: "Mara",
    });
    expect(user.admin && user.twoFactor).toBe(true);
  });

  it("say whether another admin page follows", () => {
    const users = (pageNumber: number, count: number, total: number) =>
      wire.panelUserPage(pageNumber, { users: { total, data: Array.from({ length: count }, () => ({ uuid: "u" })) } }).hasMore;
    expect(users(1, 100, 101)).toBe(true);
    expect(users(2, 1, 101)).toBe(false);
    expect(users(3, 0, 1000)).toBe(false);
    expect(users(wire.MAX_ADMIN_PAGES, 100, 1_000_000)).toBe(false);
  });
});
