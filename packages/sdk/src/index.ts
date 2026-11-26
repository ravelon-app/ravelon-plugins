/**
 * A thin typed layer over `window.ravelon` (see `../ravelon.d.ts`): every
 * function calls the bridge's own helper where the contract has one, so
 * the wire format stays Ravelon's. Nothing here grants anything; Ravelon
 * checks every call against the plugin's capabilities.
 */
import type {
  ApproveInBrowserOptions,
  EditorOpenOptions,
  FetchInit,
  FetchResult,
  InitEvent,
  OpenPaneOptions,
  PaletteItem,
  Placement,
  Ravelon,
  RavelonEventName,
  RavelonEvents,
  RequestAccessOptions,
  SavedHost,
  SecretPromptOptions,
  SecretSlot,
  SocketEvent,
  SocketOptions,
  Surface,
} from "../ravelon";

export type * from "../ravelon";

export class BridgeUnavailableError extends Error {
  constructor() {
    super("This page runs outside Ravelon (window.ravelon is missing)");
  }
}

export function hasBridge(): boolean {
  return typeof window !== "undefined" && Boolean(window.ravelon);
}

export function bridge(): Ravelon {
  const value = typeof window !== "undefined" ? window.ravelon : undefined;
  if (!value) throw new BridgeUnavailableError();
  return value;
}

/** 2 on Ravelon 0.16 and later. */
export function bridgeVersion(): number {
  return hasBridge() ? bridge().version : 0;
}

export function on<E extends RavelonEventName>(event: E, fn: (payload: RavelonEvents[E]) => void): () => void {
  return bridge().on(event, fn);
}

/** The newest payload of `event` the early-capture script kept, if any. */
export function earlyEvent<E extends RavelonEventName>(event: E): RavelonEvents[E] | undefined {
  const events = typeof window !== "undefined" ? window.__ravelonEarly?.events : undefined;
  if (!events) return undefined;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (events[index][0] === event) return events[index][1] as RavelonEvents[E];
  }
  return undefined;
}

/** What a frame knows without an `init` event (a version 1 host, or a frame opened by hand). */
export function fallbackInit(): InitEvent {
  const body = typeof document !== "undefined" ? document.body : null;
  const surface = (body?.dataset.surface as Surface | undefined) ?? "page";
  return {
    surface,
    surfaceId: body?.dataset.surfaceId ?? "main",
    params: null,
    locale: typeof navigator !== "undefined" ? navigator.language : "en",
    pluginId: "",
    version: "",
  };
}

let initPromise: Promise<InitEvent> | null = null;

/**
 * The frame's `init` event: from the early-capture script when it already
 * arrived, else the next one, else after `timeoutMs` what the HTML says.
 */
export function whenInit(timeoutMs = 2_000): Promise<InitEvent> {
  if (initPromise) return initPromise;
  initPromise = new Promise<InitEvent>((resolve) => {
    const early = typeof window !== "undefined" ? window.__ravelonEarly?.init : null;
    if (early) {
      resolve(early);
      return;
    }
    if (!hasBridge()) {
      resolve(fallbackInit());
      return;
    }
    let done = false;
    const stop = bridge().on("init", (payload) => {
      if (done) return;
      done = true;
      stop();
      resolve(payload);
    });
    setTimeout(() => {
      if (done) return;
      done = true;
      stop();
      resolve(fallbackInit());
    }, timeoutMs);
  });
  return initPromise;
}

/** `{{secret:<slot>}}`: Ravelon puts the secret in its place, only for the slot's origin. */
export function secretRef(slot: string): string {
  return `{{secret:${slot}}}`;
}

/** Slot names Ravelon accepts: `[a-z0-9._-]{1,64}`. */
export function validSlot(slot: string): boolean {
  return /^[a-z0-9._-]{1,64}$/.test(slot);
}

/** `https://host[:port]` of a URL, or null. */
export function originOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.origin === "null" ? null : parsed.origin;
  } catch {
    return null;
  }
}

/** A failed status of `fetchJson`/`fetchText`. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly headers: Record<string, string>,
  ) {
    super(`HTTP ${status}`);
  }
}

export const net = {
  fetch<T = unknown>(url: string, init?: FetchInit): Promise<FetchResult<T>> {
    return bridge().net.fetch<T>(url, init);
  },
  /** A JSON request; a status outside 200–299 rejects with `HttpError`. */
  async json<T>(url: string, init: Omit<FetchInit, "responseType"> = {}): Promise<T> {
    const result = await bridge().net.fetch<T>(url, {
      ...init,
      headers: { Accept: "application/json", ...(init.headers ?? {}) },
      responseType: "json",
    });
    if (result.status < 200 || result.status > 299) throw new HttpError(result.status, result.headers);
    return result.body;
  },
  async text(url: string, init: Omit<FetchInit, "responseType"> = {}): Promise<string> {
    const result = await bridge().net.fetch<string>(url, { ...init, responseType: "text" });
    if (result.status < 200 || result.status > 299) throw new HttpError(result.status, result.headers);
    return result.body;
  },
  requestAccess(options: RequestAccessOptions): Promise<{ granted: string[] }> {
    return bridge().net.requestAccess(options);
  },
  origins(): Promise<string[]> {
    return bridge().net.origins();
  },
};

export interface SocketHandle {
  readonly socketId: string;
  send(text: string): Promise<void>;
  /** Leaves the socket (a shared one stays open for other frames) and stops the listener. */
  close(): Promise<void>;
}

/**
 * Opens a socket and passes its events to `onEvent`. The listener is in
 * place before the open, and events that arrive before the socket id is
 * known are kept and replayed, so a shared socket's history is not lost.
 */
export async function openSocket(url: string, options: SocketOptions, onEvent: (event: SocketEvent) => void): Promise<SocketHandle> {
  const ravelon = bridge();
  let socketId: string | null = null;
  const early: SocketEvent[] = [];
  const stop = ravelon.on("socket", (event) => {
    if (socketId === null) early.push(event);
    else if (event.socketId === socketId) onEvent(event);
  });
  let socket: Awaited<ReturnType<Ravelon["net"]["socket"]>>;
  try {
    socket = await ravelon.net.socket(url, options);
  } catch (error) {
    stop();
    throw error;
  }
  socketId = socket.socketId;
  for (const event of early) if (event.socketId === socketId) onEvent(event);
  early.length = 0;
  let closed = false;
  return {
    socketId,
    send: (text) => socket.send(text),
    close: async () => {
      if (closed) return;
      closed = true;
      stop();
      await socket.close();
    },
  };
}

export const secrets = {
  prompt(slot: string, options: SecretPromptOptions): Promise<{ stored: boolean }> {
    return bridge().secrets.prompt(slot, options);
  },
  approveInBrowser(slot: string, options: ApproveInBrowserOptions): Promise<{ stored: boolean }> {
    return bridge().secrets.approveInBrowser(slot, options);
  },
  has(slot: string): Promise<boolean> {
    return bridge().call("secrets.has", { slot });
  },
  list(): Promise<SecretSlot[]> {
    return bridge().call("secrets.list", null);
  },
  delete(slot: string): Promise<void> {
    return bridge().call("secrets.delete", { slot });
  },
  /** Stops a waiting `approveInBrowser`. */
  cancel(slot: string): Promise<void> {
    return bridge().call("secrets.cancel", { slot });
  },
};

export const storage = {
  get: (key: string) => bridge().storage.get(key),
  set: (key: string, value: string) => bridge().storage.set(key, value),
  delete: (key: string) => bridge().storage.delete(key),
  keys: () => bridge().storage.keys(),
  async getJSON<T>(key: string, fallback: T): Promise<T> {
    const text = await bridge().storage.get(key);
    if (text === null || text === undefined) return fallback;
    try {
      return JSON.parse(text) as T;
    } catch {
      return fallback;
    }
  },
  setJSON: (key: string, value: unknown) => bridge().storage.set(key, JSON.stringify(value)),
};

export const workspace = {
  openPane: (paneId: string, options?: OpenPaneOptions) => bridge().workspace.openPane(paneId, options),
  openPage: (pageId: string, params?: unknown) => bridge().workspace.openPage(pageId, params),
  setTitle: (title: string) => bridge().workspace.setTitle(title),
  tabs: () => bridge().workspaceTabs(),
};

export const editor = { open: (options: EditorOpenOptions) => bridge().editor.open(options) };
export const browser = { open: (url: string) => bridge().browser.open(url) };
export const clipboard = { writeText: (text: string) => bridge().clipboard.writeText(text) };
export const hosts = {
  list: (): Promise<SavedHost[]> => bridge().hosts.list(),
  open: (id: string, placement?: Placement) => bridge().hosts.open(id, placement ? { placement } : undefined),
};
export const palette = { setItems: (items: PaletteItem[]) => bridge().palette.setItems(items) };
export const openExternal = (url: string) => bridge().openExternal(url);
export const notify = (text: string, kind: "info" | "ok" | "err" = "info") => bridge().notify(text, kind);
export const runCommand = (id: string) => bridge().runCommand(id);

export type { Catalog, Catalogs, I18n, MessageValues } from "./i18n";
export { createI18n, formatMessage, pickLocale } from "./i18n";
