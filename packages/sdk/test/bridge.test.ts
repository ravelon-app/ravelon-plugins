import { afterEach, describe, expect, it } from "vitest";
import type { Ravelon, SocketEvent } from "../ravelon";
import { BridgeUnavailableError, bridge, openSocket, secretRef, secrets, validSlot, whenInit } from "../src/index";

type Listener = (payload: unknown) => void;

function fakeBridge(extra: Partial<Ravelon> = {}) {
  const listeners = new Map<string, Set<Listener>>();
  const calls: [string, unknown][] = [];
  const ravelon = {
    version: 2,
    on(event: string, fn: Listener) {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set);
      set.add(fn);
      return () => set.delete(fn);
    },
    call: async (method: string, params: unknown) => {
      calls.push([method, params]);
      return method === "secrets.has" ? true : undefined;
    },
    ...extra,
  } as unknown as Ravelon;
  const emit = (event: string, payload: unknown) => {
    for (const fn of listeners.get(event) ?? []) fn(payload);
  };
  (globalThis as { window?: unknown }).window = { ravelon };
  return { ravelon, emit, calls, listeners };
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("the bridge wrapper", () => {
  it("says when it runs outside Ravelon", () => {
    expect(() => bridge()).toThrow(BridgeUnavailableError);
  });

  it("names secret references and slots as Ravelon expects", () => {
    expect(secretRef("panel.a1")).toBe("{{secret:panel.a1}}");
    expect(validSlot("panel.a1b2")).toBe(true);
    expect(validSlot("Panel")).toBe(false);
    expect(validSlot("x".repeat(65))).toBe(false);
  });

  it("calls the secrets methods without helpers by name", async () => {
    const { calls } = fakeBridge();
    expect(await secrets.has("site.a")).toBe(true);
    await secrets.delete("site.a");
    await secrets.cancel("site.a");
    expect(calls).toEqual([
      ["secrets.has", { slot: "site.a" }],
      ["secrets.delete", { slot: "site.a" }],
      ["secrets.cancel", { slot: "site.a" }],
    ]);
  });

  it("keeps socket events that arrive before the socket id is known", async () => {
    let release: () => void = () => {};
    const { emit } = fakeBridge({
      net: {
        socket: () =>
          new Promise((resolve) => {
            release = () => resolve({ socketId: "s7", send: async () => {}, close: async () => {} });
          }),
      } as unknown as Ravelon["net"],
    });
    const seen: SocketEvent[] = [];
    const opening = openSocket("wss://node.example.com/ws", { share: "x" }, (event) => seen.push(event));
    await Promise.resolve();
    emit("socket", { socketId: "s7", type: "open" });
    emit("socket", { socketId: "s7", type: "message", data: "history" });
    emit("socket", { socketId: "other", type: "message", data: "not ours" });
    release();
    const socket = await opening;
    emit("socket", { socketId: "s7", type: "message", data: "live" });
    expect(socket.socketId).toBe("s7");
    expect(seen.map((event) => event.data ?? event.type)).toEqual(["open", "history", "live"]);
    await socket.close();
    emit("socket", { socketId: "s7", type: "message", data: "after close" });
    expect(seen).toHaveLength(3);
  });
});

describe("whenInit", () => {
  it("uses the init the early-capture script kept", async () => {
    fakeBridge();
    const init = { surface: "pane", surfaceId: "server", params: { a: 1 }, locale: "de", pluginId: "app.ravelon.x", version: "1.0.0" };
    (globalThis as { window: { __ravelonEarly?: unknown } }).window.__ravelonEarly = { init, events: [["init", init]] };
    expect(await whenInit()).toEqual(init);
  });
});
