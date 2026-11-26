import type { FetchInit, FetchResult } from "@ravelon/plugin-sdk";
import { describe, expect, it } from "vitest";
import { PanelClient } from "../src/client";
import { CalagopusError } from "../src/types";

const SERVER = "123e4567-e89b-12d3-a456-426614174000";

function panel(answer: (url: URL, init: FetchInit) => FetchResult | Promise<FetchResult>) {
  const calls: { url: URL; init: FetchInit }[] = [];
  const client = new PanelClient("abc123", "https://example.com/panel", async (url, init) => {
    calls.push({ url: new URL(url), init });
    return answer(new URL(url), init);
  });
  return { client, calls };
}

const ok = (body: unknown): FetchResult => ({ status: 200, headers: {}, body });

describe("PanelClient", () => {
  it("sends the key as a secret reference and encodes queries", async () => {
    const { client, calls } = panel(() => ok({ servers: { total: 0, per_page: 100, data: [] } }));
    await client.serversPage(3, "  ark island & co ");
    const { url, init } = calls[0];
    expect(url.origin + url.pathname).toBe("https://example.com/panel/api/client/servers");
    expect(url.searchParams.get("page")).toBe("3");
    expect(url.searchParams.get("per_page")).toBe("100");
    expect(url.searchParams.get("search")).toBe("ark island & co");
    expect(init.method).toBe("GET");
    expect(init.responseType).toBe("json");
    expect(init.headers).toEqual({ Authorization: "Bearer {{secret:panel.abc123}}", Accept: "application/json" });
  });

  it("maps a refused request to a problem and never passes its body on", async () => {
    const { client } = panel(() => ({ status: 403, headers: {}, body: { errors: ["secret detail"] } }));
    await expect(client.server(SERVER)).rejects.toMatchObject({ problem: "forbidden" });
    const missing = panel(() => ({ status: 404, headers: {}, body: null }));
    await expect(missing.client.server(SERVER)).rejects.toMatchObject({ problem: "notFound" });
    const down = panel(() => {
      throw new Error("connection refused");
    });
    await expect(down.client.account()).rejects.toMatchObject({ problem: "unreachable" });
    const noKey = panel(() => {
      throw new Error("No secret stored for panel.abc123");
    });
    await expect(noKey.client.account()).rejects.toMatchObject({ problem: "noKey" });
  });

  it("checks ids and paths before anything is sent", async () => {
    const { client, calls } = panel(() => ok({}));
    await expect(client.server("../../admin")).rejects.toBeInstanceOf(CalagopusError);
    await expect(client.listDirectory(SERVER, "/a/../../etc")).rejects.toMatchObject({ problem: "invalidInput" });
    await expect(client.serversPage(0)).rejects.toMatchObject({ problem: "invalidInput" });
    expect(calls).toHaveLength(0);
  });

  it("posts power actions, commands bodies and backups as the panel expects", async () => {
    const { client, calls } = panel((url) => (url.pathname.endsWith("/backups") ? ok({ backup: { uuid: "b", name: "Nightly" } }) : ok("")));
    await client.power(SERVER, "restart");
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(calls[0].init.body ?? "")).toEqual({ action: "restart" });
    expect(calls[0].init.headers?.["Content-Type"]).toBe("application/json");
    const backup = await client.createBackup(SERVER, "  Nightly ");
    expect(JSON.parse(calls[1].init.body ?? "")).toEqual({ ignored_files: [], name: "Nightly" });
    expect(backup.name).toBe("Nightly");
    await client.addSubuser(SERVER, "mara@example.com", ["control.console", "control.console"]).catch(() => {});
    expect(JSON.parse(calls[2].init.body ?? "")).toEqual({
      email: "mara@example.com",
      permissions: ["control.console"],
      ignored_files: [],
    });
  });

  it("gives the editor read and write templates with the key reference", () => {
    const { client } = panel(() => ok({}));
    const { read, write } = client.fileTemplates(SERVER, "/config/server.properties");
    expect(read.method).toBe("GET");
    expect(new URL(read.url).pathname).toBe(`/panel/api/client/servers/${SERVER}/files/contents`);
    expect(new URL(read.url).searchParams.get("file")).toBe("/config/server.properties");
    expect(write.method).toBe("POST");
    expect(new URL(write.url).pathname).toBe(`/panel/api/client/servers/${SERVER}/files/write`);
    expect(write.headers).toMatchObject({ Authorization: "Bearer {{secret:panel.abc123}}", "Content-Type": "text/plain" });
    expect(() => client.fileTemplates(SERVER, "relative.txt")).toThrow(CalagopusError);
  });

  it("asks the admin API with bounded pages", async () => {
    const { client, calls } = panel(() => ok({ users: { total: 1, data: [{ uuid: "u1", username: "mara" }] } }));
    const page = await client.adminUsers(1, "ma");
    expect(page.users[0].username).toBe("mara");
    expect(calls[0].url.pathname).toBe("/panel/api/admin/users");
    expect(calls[0].url.searchParams.get("search")).toBe("ma");
    await expect(client.adminUsers(1001)).rejects.toMatchObject({ problem: "invalidInput" });
  });
});
