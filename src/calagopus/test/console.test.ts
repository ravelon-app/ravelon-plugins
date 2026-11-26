// Ported from ravelon-app's src-tauri/src/calagopus/console.rs tests, plus the
// ticket and socket flow of `ConsoleSession` over a fake `net.socket`.
import type { FetchInit, FetchResult, SocketEvent, SocketOptions } from "@ravelon/plugin-sdk";
import { describe, expect, it } from "vitest";
import { PanelClient } from "../src/client";
import { type ConsoleEvent, ConsoleSession, clip, interpret, isFinal, lines, MAX_LINE_BYTES } from "../src/console";

describe("Wings messages", () => {
  it("become console events", () => {
    expect(interpret('{"event":"auth success","args":[]}')).toEqual({ kind: "authenticated" });
    expect(interpret('{"event":"token expiring","args":[]}')).toEqual({ kind: "refreshTicket" });
    expect(interpret('{"event":"token expired","args":[]}')).toEqual({ kind: "refreshTicket" });
    expect(interpret('{"event":"jwt error","args":["jwt does not have permission to send command to server"]}')).toEqual({
      kind: "event",
      event: { kind: "denied" },
    });
    expect(interpret('{"event":"jwt error","args":["token is not valid"]}')).toEqual({ kind: "refreshTicket" });
    expect(interpret('{"event":"console output","args":["\\u001b[33mhello\\u001b[0m\\nworld"]}')).toEqual({
      kind: "lines",
      lines: ["\u001b[33mhello\u001b[0m", "world"],
    });
    expect(interpret('{"event":"status","args":["running"]}')).toEqual({ kind: "event", event: { kind: "status", state: "running" } });
    expect(interpret('{"event":"status","args":["<script>"]}')).toEqual({ kind: "nothing" });
    const stats = interpret(
      '{"event":"stats","args":["{\\"memory_bytes\\":5,\\"memory_limit_bytes\\":10,\\"disk_bytes\\":1,\\"state\\":\\"running\\",\\"network\\":{\\"rx_bytes\\":1,\\"tx_bytes\\":2},\\"cpu_absolute\\":3.5,\\"uptime\\":9}"]}',
    );
    expect(stats.kind === "event" && stats.event.kind === "stats" && stats.event.stats.memoryBytes).toBe(5);
    expect(stats.kind === "event" && stats.event.kind === "stats" && stats.event.stats.network.txBytes).toBe(2);
    expect(
      interpret(
        '{"event":"backup progress","args":["123e4567-e89b-12d3-a456-426614174000","{\\"bytes_processed\\":50,\\"bytes_total\\":200,\\"files_processed\\":1}"]}',
      ),
    ).toEqual({
      kind: "event",
      event: { kind: "backup", phase: "progress", uuid: "123e4567-e89b-12d3-a456-426614174000", progress: 0.25 },
    });
    expect(interpret('{"event":"backup completed","args":["123e4567-e89b-12d3-a456-426614174000","{\\"successful\\":true}"]}')).toEqual({
      kind: "event",
      event: { kind: "backup", phase: "completed", uuid: "123e4567-e89b-12d3-a456-426614174000", successful: true },
    });
    expect(interpret('{"event":"backup completed","args":["../evil","{}"]}')).toEqual({ kind: "nothing" });
    expect(interpret("not json")).toEqual({ kind: "nothing" });
  });

  it("split into lines as Rust's str::lines", () => {
    expect(lines("a\r\nb\n")).toEqual(["a", "b"]);
    expect(lines("")).toEqual([]);
    expect(lines("\n")).toEqual([""]);
  });

  it("cut long lines on a character boundary", () => {
    const cut = clip("ä".repeat(MAX_LINE_BYTES));
    expect(new TextEncoder().encode(cut).length).toBeLessThanOrEqual(MAX_LINE_BYTES);
    expect([...cut].every((char) => char === "ä")).toBe(true);
    expect(clip("short")).toBe("short");
  });

  it("retry only while the panel is unreachable", () => {
    expect(isFinal("unreachable")).toBe(false);
    expect(isFinal("panelError")).toBe(false);
    expect(isFinal("keyRejected")).toBe(true);
    expect(isFinal("forbidden")).toBe(true);
    expect(isFinal("nodeNotAllowed")).toBe(true);
  });
});

const SERVER = "123e4567-e89b-12d3-a456-426614174000";
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function harness(options: { allow?: boolean; ticketStatus?: number } = {}) {
  const requests: { url: string; init: FetchInit }[] = [];
  let tickets = 0;
  const fetcher = async (url: string, init: FetchInit): Promise<FetchResult> => {
    requests.push({ url, init });
    if (options.ticketStatus) return { status: options.ticketStatus, headers: {}, body: null };
    tickets += 1;
    return { status: 200, headers: {}, body: { token: `ticket-${tickets}`, url: `wss://node.example.com:8080/api/servers/${SERVER}/ws` } };
  };
  const sent: string[] = [];
  const opened: { url: string; options: SocketOptions }[] = [];
  let deliver: (event: Omit<SocketEvent, "socketId">) => void = () => {};
  let closed = 0;
  const open = async (url: string, socketOptions: SocketOptions, onEvent: (event: SocketEvent) => void) => {
    opened.push({ url, options: socketOptions });
    deliver = (event) => onEvent({ socketId: "s1", ...event });
    return {
      socketId: "s1",
      send: async (text: string) => {
        sent.push(text);
      },
      close: async () => {
        closed += 1;
      },
    };
  };
  const timers: (() => void)[] = [];
  const events: ConsoleEvent[] = [];
  const allowed: string[] = [];
  const session = new ConsoleSession(
    {
      client: new PanelClient("p1", "https://panel.example.com", fetcher),
      server: SERVER,
      allowOrigin: async (origin) => {
        allowed.push(origin);
        return options.allow ?? true;
      },
      open: open as never,
      setTimer: (fn) => timers.push(fn),
      clearTimer: () => {},
    },
    (event) => events.push(event),
  );
  const message = (event: string, ...args: string[]) => deliver({ type: "message", data: JSON.stringify({ event, args }) });
  return {
    session,
    requests,
    sent,
    opened,
    events,
    allowed,
    timers,
    message,
    deliver: (event: Omit<SocketEvent, "socketId">) => deliver(event),
    closed: () => closed,
  };
}

describe("ConsoleSession", () => {
  it("authenticates with the ticket, asks for logs and stats, and renews the ticket", async () => {
    const h = harness();
    h.session.start();
    await flush();
    expect(h.events[0]).toEqual({ kind: "connection", state: "connecting" });
    expect(h.requests[0].url).toBe(`https://panel.example.com/api/client/servers/${SERVER}/websocket`);
    // The key is a reference Ravelon fills in; it never reaches the plugin.
    expect(h.requests[0].init.headers?.Authorization).toBe("Bearer {{secret:panel.p1}}");
    expect(h.allowed).toEqual(["https://node.example.com:8080"]);
    expect(h.opened[0]).toEqual({ url: `wss://node.example.com:8080/api/servers/${SERVER}/ws`, options: { share: SERVER } });
    h.deliver({ type: "open" });
    await flush();
    expect(JSON.parse(h.sent[0])).toEqual({ event: "auth", args: ["ticket-1"] });
    h.message("auth success");
    await flush();
    expect(h.events).toContainEqual({ kind: "connection", state: "connected" });
    expect(h.sent.slice(1).map((text) => JSON.parse(text).event)).toEqual(["send logs", "send stats"]);
    expect(h.session.connected).toBe(true);

    h.message("console output", "hello\nworld");
    expect(h.events).toContainEqual({ kind: "output", lines: ["hello", "world"] });

    h.message("token expiring");
    await flush();
    await flush();
    expect(JSON.parse(h.sent.at(-1) ?? "")).toEqual({ event: "auth", args: ["ticket-2"] });

    await h.session.send("say hi");
    expect(JSON.parse(h.sent.at(-1) ?? "")).toEqual({ event: "send command", args: ["say hi"] });
    await h.session.stop();
    expect(h.closed()).toBe(1);
  });

  it("does not ask for logs again when it joined a shared socket with history", async () => {
    const h = harness();
    h.session.start();
    await flush();
    // A joined socket: its buffered history arrives without an `open` event.
    h.message("console output", "old line");
    await flush();
    expect(JSON.parse(h.sent[0]).event).toBe("auth");
    h.message("auth success");
    await flush();
    expect(h.sent.map((text) => JSON.parse(text).event)).toEqual(["auth", "send stats"]);
  });

  it("refuses commands before authentication", async () => {
    const h = harness();
    h.session.start();
    await flush();
    await h.session.send("stop");
    expect(h.events.at(-1)).toEqual({ kind: "denied" });
    expect(h.sent.some((text) => text.includes("send command"))).toBe(false);
  });

  it("ends when the node is not allowed, the key is refused or access was revoked", async () => {
    const declined = harness({ allow: false });
    declined.session.start();
    await flush();
    expect(declined.events.at(-1)).toEqual({ kind: "closed", problem: "nodeNotAllowed" });
    expect(declined.opened).toHaveLength(0);

    const refused = harness({ ticketStatus: 401 });
    refused.session.start();
    await flush();
    expect(refused.events.at(-1)).toEqual({ kind: "closed", problem: "keyRejected" });

    const revoked = harness();
    revoked.session.start();
    await flush();
    revoked.deliver({ type: "close", code: 4409, reason: "permission revoked" });
    await flush();
    expect(revoked.events.at(-1)).toEqual({ kind: "closed", problem: "forbidden" });
  });

  it("reconnects after a lost connection or an unreachable panel", async () => {
    const lost = harness();
    lost.session.start();
    await flush();
    lost.deliver({ type: "close", code: 1006, reason: "" });
    await flush();
    expect(lost.timers).toHaveLength(1);
    lost.timers[0]();
    await flush();
    expect(lost.events).toContainEqual({ kind: "connection", state: "reconnecting" });
    expect(lost.opened).toHaveLength(2);

    const down = harness({ ticketStatus: 502 });
    down.session.start();
    await flush();
    expect(down.timers).toHaveLength(1);
    expect(down.events.some((event) => event.kind === "closed")).toBe(false);
  });
});
