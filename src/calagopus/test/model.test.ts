import type { SavedHost } from "@ravelon/plugin-sdk";
import { describe, expect, it } from "vitest";
import {
  backupState,
  breadcrumb,
  consoleInput,
  hasPermission,
  parentPath,
  percentOf,
  powerChoices,
  serverPhase,
  suggestedNodeHosts,
  usageTone,
  visibleServers,
} from "../src/model";
import type { GameServer as CalagopusServer } from "../src/types";

function server(name: string, extra: Partial<CalagopusServer> = {}): CalagopusServer {
  return {
    uuid: `${name}-uuid`,
    uuidShort: name.slice(0, 4),
    name,
    owner: true,
    suspended: false,
    transferring: false,
    permissions: ["*"],
    nodeName: "eu-node-01",
    nodeMaintenance: false,
    location: "Vienna",
    egg: "Paper",
    sftpHost: "node-01.example.com",
    sftpPort: 2022,
    limits: { cpu: 0, memory: 0, swap: 0, disk: 0 },
    ...extra,
  };
}

describe("serverPhase", () => {
  it("puts what the panel says about the server before the live state", () => {
    expect(serverPhase(server("a", { suspended: true }), "running")).toBe("suspended");
    expect(serverPhase(server("a", { status: "installing" }), "running")).toBe("installing");
    expect(serverPhase(server("a", { status: "restoring_backup" }), "offline")).toBe("restoring");
    expect(serverPhase(server("a", { transferring: true }), "running")).toBe("transferring");
    expect(serverPhase(server("a"), "running")).toBe("running");
    expect(serverPhase(server("a"), null)).toBe("unknown");
    expect(serverPhase(server("a"), "<weird>")).toBe("unknown");
  });
});

describe("powerChoices", () => {
  it("offers only what fits the phase", () => {
    const actions = (phase: Parameters<typeof powerChoices>[0]) => powerChoices(phase, ["*"], false).map((c) => c.action);
    expect(actions("offline")).toEqual(["start"]);
    expect(actions("running")).toEqual(["restart", "stop", "kill"]);
    expect(actions("stopping")).toEqual(["kill"]);
    expect(actions("installing")).toEqual([]);
    expect(actions("suspended")).toEqual([]);
  });

  it("keeps a denied action visible but disabled, and locks all while one runs", () => {
    const choices = powerChoices("running", ["control.restart"], false);
    expect(choices.find((c) => c.action === "restart")).toEqual({ action: "restart", denied: false, disabled: false });
    expect(choices.find((c) => c.action === "stop")).toEqual({ action: "stop", denied: true, disabled: true });
    expect(powerChoices("offline", ["*"], true)[0].disabled).toBe(true);
  });
});

describe("consoleInput", () => {
  it("says why commands cannot be sent", () => {
    expect(consoleInput("running", ["control.read-console"], true)).toBe("readOnly");
    expect(consoleInput("running", ["*"], false)).toBe("disconnected");
    expect(consoleInput("offline", ["*"], true)).toBe("offline");
    expect(consoleInput("running", ["control.console"], true)).toBe("ready");
  });
});

describe("visibleServers", () => {
  const live = new Map([
    ["alpha-uuid", "running"],
    ["beta-uuid", "offline"],
  ]);
  const list = [server("gamma", { suspended: true }), server("beta"), server("alpha")];
  const view = (query: string, filter: Parameters<typeof visibleServers>[1]["filter"], favorites: string[] = []) =>
    visibleServers(list, { query, filter, favorites, live: (s) => live.get(s.uuid) ?? null }).map((s) => s.name);

  it("sorts favourites first, then by name", () => {
    expect(view("", "all")).toEqual(["alpha", "beta", "gamma"]);
    expect(view("", "all", ["gamma-uuid"])).toEqual(["gamma", "alpha", "beta"]);
  });

  it("filters by text and by state", () => {
    expect(view("bet", "all")).toEqual(["beta"]);
    expect(view("eu-node", "all")).toHaveLength(3);
    expect(view("", "running")).toEqual(["alpha"]);
    expect(view("", "stopped")).toEqual(["beta"]);
    expect(view("", "problem")).toEqual(["gamma"]);
  });
});

describe("suggestedNodeHosts", () => {
  const host = (id: string, name: string, hostname: string): SavedHost => ({ id, name, hostname, group: "" });

  it("suggests saved SSH hosts with the node's address or name", () => {
    const hosts = [
      host("1", "Node one", "NODE-01.example.com"),
      host("2", "eu-node-01", "10.0.0.5"),
      host("3", "Desktop", "desktop.example.com"),
      host("4", "Other", "other.example.com"),
    ];
    expect(suggestedNodeHosts(server("a"), hosts).map((h) => h.id)).toEqual(["1", "2"]);
  });
});

describe("paths and numbers", () => {
  it("walks paths", () => {
    expect(parentPath("/config/paper.yml")).toBe("/config");
    expect(parentPath("/config")).toBe("/");
    expect(parentPath("/")).toBe("/");
    expect(breadcrumb("/a/b")).toEqual([
      { name: "a", path: "/a" },
      { name: "b", path: "/a/b" },
    ]);
  });

  it("rates usage against limits", () => {
    expect(percentOf(50, 0)).toBeNull();
    expect(percentOf(90, 100)).toBe(90);
    expect(usageTone(90)).toBe("warning");
    expect(usageTone(96)).toBe("danger");
    expect(usageTone(null)).toBe("normal");
  });

  it("reads a backup's state", () => {
    expect(backupState({ completed: null, isSuccessful: false })).toBe("running");
    expect(backupState({ completed: "x", isSuccessful: true })).toBe("done");
    expect(backupState({ completed: "x", isSuccessful: false })).toBe("failed");
    expect(backupState({ completed: "x", isSuccessful: true, deletionStatus: "deleting" })).toBe("deleting");
  });

  it("grants everything with *", () => {
    expect(hasPermission(["*"], "files.read")).toBe(true);
    expect(hasPermission(["files.read"], "files.create")).toBe(false);
  });
});
