// Ported from ravelon-app's src-tauri/src/calagopus/model.rs and key.rs tests,
// and src/calagopus/panelUrl.test.ts.
import { describe, expect, it } from "vitest";
import {
  approvalUrl,
  checkBackupName,
  checkCommand,
  checkEmail,
  checkPath,
  checkPermissions,
  checkSocketUrl,
  checkUuid,
  cleanLabel,
  keySlot,
  MAX_GRANTS,
  NO_EXTRA_ACCESS,
  normalizePanelUrl,
  panelWebUrl,
  socketGrantOrigin,
} from "../src/checks";
import { CalagopusError, type Problem } from "../src/types";

const problem = (work: () => unknown): Problem | null => {
  try {
    work();
    return null;
  } catch (error) {
    return error instanceof CalagopusError ? error.problem : null;
  }
};

describe("panel URLs", () => {
  it("must be https except on this computer", () => {
    expect(normalizePanelUrl(" https://panel.example.com/ ")).toBe("https://panel.example.com");
    expect(normalizePanelUrl("panel.example.com")).toBe("https://panel.example.com");
    expect(normalizePanelUrl("https://example.com/panel/")).toBe("https://example.com/panel");
    expect(normalizePanelUrl("http://localhost:8000")).toBe("http://localhost:8000");
    expect(normalizePanelUrl("http://127.0.0.1:8000/")).toBe("http://127.0.0.1:8000");
    expect(problem(() => normalizePanelUrl("http://panel.example.com"))).toBe("insecureUrl");
    expect(problem(() => normalizePanelUrl("http://localhost.example.com"))).toBe("insecureUrl");
    expect(problem(() => normalizePanelUrl("ftp://panel.example.com"))).toBe("invalidUrl");
    expect(problem(() => normalizePanelUrl("https://user:pass@panel.example.com"))).toBe("invalidUrl");
    expect(problem(() => normalizePanelUrl("https://panel.example.com/?a=1"))).toBe("invalidUrl");
    expect(problem(() => normalizePanelUrl("https://panel.example.com/#x"))).toBe("invalidUrl");
    expect(problem(() => normalizePanelUrl(""))).toBe("invalidUrl");
  });
});

describe("console sockets", () => {
  it("must be encrypted except on this computer", () => {
    expect(checkSocketUrl("wss://node.example.com/api/servers/x/ws").host).toBe("node.example.com");
    expect(checkSocketUrl("ws://127.0.0.1:8080/api/servers/x/ws").port).toBe("8080");
    expect(checkSocketUrl("ws://localhost:8080/api/servers/x/ws").hostname).toBe("localhost");
    expect(problem(() => checkSocketUrl("ws://node.example.com/api/servers/x/ws"))).toBe("insecureUrl");
    expect(problem(() => checkSocketUrl("https://node.example.com/"))).toBe("invalidResponse");
    expect(problem(() => checkSocketUrl("wss://a:b@node.example.com/"))).toBe("invalidResponse");
  });

  it("are granted under their https origin", () => {
    expect(socketGrantOrigin(new URL("wss://node.example.com:8080/api/servers/x/ws"))).toBe("https://node.example.com:8080");
    expect(socketGrantOrigin(new URL("wss://node.example.com/api"))).toBe("https://node.example.com");
    expect(socketGrantOrigin(new URL("ws://127.0.0.1:8080/x"))).toBe("http://127.0.0.1:8080");
  });
});

describe("inputs", () => {
  it("are bounded and confined", () => {
    expect(checkUuid("123E4567-E89B-12D3-A456-426614174000")).toBe("123e4567-e89b-12d3-a456-426614174000");
    expect(problem(() => checkUuid("123e4567e89b12d3a456426614174000"))).toBe("invalidInput");
    expect(problem(() => checkUuid("../../../../etc/passwd/aaaaaaaaaaaaaa"))).toBe("invalidInput");
    expect(checkPath("")).toBe("/");
    expect(checkPath("/server.properties")).toBe("/server.properties");
    expect(problem(() => checkPath("relative"))).toBe("invalidInput");
    expect(problem(() => checkPath("/a/../b"))).toBe("invalidInput");
    expect(problem(() => checkPath("/a\0b"))).toBe("invalidInput");
    expect(checkCommand("say hi")).toBe("say hi");
    expect(checkCommand("say hi\n")).toBe("say hi");
    expect(problem(() => checkCommand("say hi\nstop"))).toBe("invalidInput");
    expect(problem(() => checkCommand("   "))).toBe("invalidInput");
    expect(checkBackupName("  ")).toBeNull();
    expect(problem(() => checkBackupName("x".repeat(256)))).toBe("invalidInput");
    expect(checkEmail(" mara@example.com ")).toBe("mara@example.com");
    expect(problem(() => checkEmail("mara"))).toBe("invalidInput");
    expect(problem(() => checkEmail("a@b@example.com"))).toBe("invalidInput");
    expect(problem(() => checkEmail("mara@example.com\nBcc: x@y.z"))).toBe("invalidInput");
    expect(checkPermissions(["control.console", "control.console", "files.read"])).toEqual(["control.console", "files.read"]);
    expect(problem(() => checkPermissions(["*"]))).toBe("invalidInput");
    expect(problem(() => checkPermissions(["control"]))).toBe("invalidInput");
    expect(problem(() => checkPermissions(["control..x"]))).toBe("invalidInput");
    expect(problem(() => checkPermissions(["Control.Console"]))).toBe("invalidInput");
    expect(problem(() => checkPermissions(Array(MAX_GRANTS + 1).fill("a.b")))).toBe("invalidInput");
    expect(problem(() => cleanLabel("", ""))).toBe("invalidInput");
    expect(cleanLabel(" ", "Panel")).toBe("Panel");
  });

  it("names the key's secret slot within Ravelon's slot rules", () => {
    expect(keySlot("a1b2c3d4e5f6")).toMatch(/^[a-z0-9._-]{1,64}$/);
  });
});

describe("the key approval page", () => {
  const pairs = (url: string) => Object.fromEntries(new URL(url).searchParams.entries());

  it("requests only what Ravelon uses", () => {
    const url = approvalUrl("https://panel.example.com", NO_EXTRA_ACCESS);
    expect(new URL(url).pathname).toBe("/account/api-keys/create");
    const query = pairs(url);
    expect(query.name).toBe("Ravelon");
    expect(query.admin_permissions).toBe("");
    expect(query.user_permissions).toBe("servers.read");
    expect(query.server_permissions).toContain("control.console");
    expect(query.server_permissions).not.toContain("files.delete");
    expect(query.server_permissions).toContain("allocations.read");
    expect(query.server_permissions).toContain("subusers.read");
    expect(query.server_permissions).not.toContain("subusers.create");
    expect(query.server_permissions).not.toContain("allocations.create");
    // Ravelon appends the one-use loopback callback itself (`callbackParam`).
    expect(query.callback_url).toBeUndefined();
  });

  it("asks for wider access only as chosen", () => {
    const users = pairs(approvalUrl("https://p.example", { ...NO_EXTRA_ACCESS, manageUsers: true }));
    expect(users.server_permissions.endsWith("subusers.create,subusers.update,subusers.delete")).toBe(true);
    expect(users.admin_permissions).toBe("");
    const admin = pairs(approvalUrl("https://p.example", { ...NO_EXTRA_ACCESS, admin: true }));
    expect(admin.admin_permissions).toBe("users.read,servers.read,nodes.read");
    expect(admin.server_permissions).not.toContain("subusers.create");
    const owners = pairs(approvalUrl("https://p.example", { ...NO_EXTRA_ACCESS, changeOwners: true }));
    expect(owners.admin_permissions).toBe("users.read,servers.read,nodes.read,servers.update");
  });

  it("keeps the panel's path", () => {
    expect(new URL(approvalUrl("https://example.com/panel", NO_EXTRA_ACCESS)).pathname).toBe("/panel/account/api-keys/create");
  });
});

describe("web panel links", () => {
  it("builds clean URLs for the dashboard, keys and server sections", () => {
    expect(panelWebUrl("https://panel.example.com/", null, "dashboard")).toBe("https://panel.example.com");
    expect(panelWebUrl("https://panel.example.com", null, "apiKeys")).toBe("https://panel.example.com/account/api-keys");
    expect(panelWebUrl("https://panel.example.com", "1a2b3c4d", "server")).toBe("https://panel.example.com/server/1a2b3c4d");
    expect(panelWebUrl("https://panel.example.com", "1a2b3c4d", "files")).toBe("https://panel.example.com/server/1a2b3c4d/files");
    expect(panelWebUrl("https://panel.example.com", "1a2b3c4d", "subusers")).toBe("https://panel.example.com/server/1a2b3c4d/subusers");
  });

  it("allows loopback http and refuses remote http, credentials, queries and odd ids", () => {
    expect(panelWebUrl("http://localhost:8080", "abcd1234", "server")).toBe("http://localhost:8080/server/abcd1234");
    expect(panelWebUrl("http://panel.example.com", "abcd1234", "server")).toBeNull();
    expect(panelWebUrl("https://user:secret@panel.example.com", null, "dashboard")).toBeNull();
    expect(panelWebUrl("https://panel.example.com?token=secret", null, "dashboard")).toBeNull();
    expect(panelWebUrl("https://panel.example.com#frag", null, "dashboard")).toBeNull();
    expect(panelWebUrl("javascript:alert(1)", null, "dashboard")).toBeNull();
    expect(panelWebUrl("https://panel.example.com", "../admin", "server")).toBeNull();
    expect(panelWebUrl("https://panel.example.com", "1a2b3c4d?key=abc", "server")).toBeNull();
    expect(panelWebUrl("https://panel.example.com", null, "files")).toBeNull();
  });
});
