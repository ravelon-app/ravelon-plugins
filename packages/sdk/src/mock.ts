/**
 * A stand-in for Ravelon's bridge, so a plugin runs in a normal browser
 * with `npm run dev`: theme variables, storage and secrets in
 * `localStorage`, `net.fetch` and sockets answered by fake routes, a toast
 * for notifications. Never part of a built plugin.
 *
 * URL parameters: `surface` (page|pane|panel), `surfaceId`, `params` (JSON),
 * `locale` (de, fr …), `scheme` (dark|light).
 */
import type {
  FetchInit,
  FetchResult,
  InitEvent,
  PaletteItem,
  Ravelon,
  RavelonEventName,
  RavelonEvents,
  SavedHost,
  SocketEvent,
  SocketOptions,
  Surface,
} from "../ravelon";

export interface MockRequest {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

export interface MockResponse {
  status?: number;
  headers?: Record<string, string>;
  /** A string is sent as it is; anything else as JSON. */
  body?: unknown;
}

export interface MockRoute {
  method?: string;
  /** A RegExp or substring tested against the full URL (path and query). */
  match: RegExp | string;
  respond: (request: MockRequest, groups: string[]) => MockResponse | Promise<MockResponse>;
}

export interface MockConnection {
  send(text: string): void;
  close(code?: number, reason?: string): void;
  onMessage(fn: (text: string) => void): void;
  onClose(fn: () => void): void;
}

export interface MockSocketServer {
  match: RegExp | string;
  connect(connection: MockConnection, url: URL): void;
}

export interface MockOptions {
  pluginId: string;
  version?: string;
  surface?: Surface;
  surfaceId?: string;
  params?: unknown;
  locale?: string;
  routes?: MockRoute[];
  sockets?: MockSocketServer[];
  hosts?: SavedHost[];
  /** Simulated network delay. */
  latencyMs?: number;
}

const DARK: Record<string, string> = {
  "--bg": "#151515",
  "--bg-panel": "#1c1c1c",
  "--bg-elev": "#232323",
  "--bg-hover": "#2a2a2a",
  "--bg-active": "#323232",
  "--line": "#2e2e2e",
  "--line-strong": "#3d3d3d",
  "--fg": "#ededed",
  "--fg-muted": "#b5b5b5",
  "--fg-dim": "#8a8a8a",
  "--accent": "#7aa2f7",
  "--accent-fg": "#0b1020",
  "--accent-soft": "#1f2a44",
  "--ok": "#73c991",
  "--warn": "#e5c07b",
  "--err": "#f07178",
  "--info": "#82aaff",
  "--selection": "#264f78",
};

const LIGHT: Record<string, string> = {
  "--bg": "#ffffff",
  "--bg-panel": "#f6f6f7",
  "--bg-elev": "#ffffff",
  "--bg-hover": "#ececee",
  "--bg-active": "#e2e2e6",
  "--line": "#e1e1e4",
  "--line-strong": "#c9c9cf",
  "--fg": "#1d1d1f",
  "--fg-muted": "#47474d",
  "--fg-dim": "#6b6b73",
  "--accent": "#2f5fd0",
  "--accent-fg": "#ffffff",
  "--accent-soft": "#e3ebfb",
  "--ok": "#1f7a3f",
  "--warn": "#8a5a00",
  "--err": "#b3261e",
  "--info": "#1d5fae",
  "--selection": "#cfe0fb",
};

const SHARED: Record<string, string> = {
  "--font-ui": 'system-ui, -apple-system, "Segoe UI", sans-serif',
  "--font-mono": 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  "--radius": "8px",
  "--fs-2xs": "10px",
  "--fs-xs": "11px",
  "--fs-sm": "12px",
  "--fs-base": "13px",
  "--fs-md": "14px",
  "--fs-lg": "16px",
  "--fs-xl": "18px",
  "--fs-2xl": "20px",
};

const SECRET = /\{\{secret:([a-z0-9._-]{1,64})\}\}/g;

function store(key: string, value?: string | null): string | null {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the mock forgets.
  }
  return null;
}

function toast(text: string, kind = "info") {
  const box = document.createElement("div");
  box.textContent = `[mock ${kind}] ${text}`;
  box.style.cssText =
    "position:fixed;right:12px;bottom:12px;z-index:9999;max-width:420px;padding:8px 12px;border-radius:8px;" +
    "background:var(--bg-elev);color:var(--fg);border:1px solid var(--line-strong);font:12px var(--font-ui);box-shadow:0 4px 16px #0006";
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3500);
}

const matches = (pattern: RegExp | string, text: string) => (typeof pattern === "string" ? text.includes(pattern) : pattern.test(text));

/** Installs the mock as `window.ravelon` and sends `init` and `theme`. */
export function installMockBridge(options: MockOptions): Ravelon {
  const query = new URLSearchParams(location.search);
  const scheme: "dark" | "light" = query.get("scheme") === "light" ? "light" : "dark";
  const root = document.documentElement;
  for (const [name, value] of Object.entries({ ...(scheme === "light" ? LIGHT : DARK), ...SHARED })) root.style.setProperty(name, value);
  root.style.colorScheme = scheme;
  root.dataset.scheme = scheme;

  let params: unknown = options.params ?? null;
  try {
    if (query.get("params")) params = JSON.parse(query.get("params") ?? "null");
  } catch {
    // Not JSON: keep the default.
  }
  const surface = (query.get("surface") as Surface | null) ?? options.surface ?? "page";
  const init: InitEvent = {
    surface,
    surfaceId: query.get("surfaceId") ?? options.surfaceId ?? (surface === "page" ? "main" : surface === "pane" ? "server" : "servers"),
    params,
    locale: query.get("locale") ?? options.locale ?? navigator.language,
    pluginId: options.pluginId,
    version: options.version ?? "0.0.0-dev",
  };
  document.body.dataset.surface = init.surface;
  document.body.dataset.surfaceId = init.surfaceId;

  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const emit = (event: string, payload: unknown) => {
    for (const fn of listeners.get(event) ?? []) {
      try {
        fn(payload);
      } catch (error) {
        console.error(error);
      }
    }
  };
  const delay = () => new Promise((resolve) => setTimeout(resolve, options.latencyMs ?? 120));
  const prefix = `ravelon-mock:${options.pluginId}:`;
  const granted = new Set<string>(JSON.parse(store(`${prefix}origins`) ?? "[]"));
  const secrets = new Map<string, { origin: string; value: string }>(Object.entries(JSON.parse(store(`${prefix}secrets`) ?? "{}")));
  const saveSecrets = () => store(`${prefix}secrets`, JSON.stringify(Object.fromEntries(secrets)));

  const substitute = (url: URL, headers: Record<string, string> = {}) => {
    const out: Record<string, string> = {};
    for (const [name, value] of Object.entries(headers)) {
      out[name] = value.replace(SECRET, (_, slot: string) => {
        const secret = secrets.get(slot);
        if (!secret) throw new Error(`No secret stored for ${slot}`);
        if (secret.origin !== url.origin.replace(/^ws/, "http")) throw new Error(`The secret ${slot} belongs to another origin`);
        return secret.value;
      });
    }
    return out;
  };
  const checkOrigin = (url: URL) => {
    const origin = url.origin.replace(/^ws/, "http");
    if (url.protocol === "http:" || url.protocol === "ws:") {
      if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new Error("http:// is only allowed to this computer");
    }
    if (!granted.has(origin)) throw new Error(`${origin} is not allowed for this plugin`);
  };

  async function netFetch<T>(raw: string, init: FetchInit = {}): Promise<FetchResult<T>> {
    await delay();
    const url = new URL(raw);
    checkOrigin(url);
    const request: MockRequest = {
      url,
      method: (init.method ?? "GET").toUpperCase(),
      headers: substitute(url, init.headers),
      body: init.body,
    };
    const path = `${url.pathname}${url.search}`;
    for (const route of options.routes ?? []) {
      if (route.method && route.method.toUpperCase() !== request.method) continue;
      const groups = typeof route.match === "string" ? (path.includes(route.match) ? [] : null) : route.match.exec(path)?.slice(1);
      if (!groups) continue;
      const answer = await route.respond(request, groups);
      const status = answer.status ?? 200;
      const text = typeof answer.body === "string" ? answer.body : answer.body === undefined ? "" : JSON.stringify(answer.body);
      let body: unknown = text;
      if (init.responseType === "json") body = text ? JSON.parse(text) : null;
      else if (init.responseType === "base64") body = btoa(text);
      return { status, headers: { "content-type": "application/json", ...(answer.headers ?? {}) }, body: body as T };
    }
    console.warn("[mock] no route for", request.method, raw);
    return { status: 404, headers: {}, body: (init.responseType === "json" ? null : "") as T };
  }

  let nextSocket = 1;
  async function socket(raw: string, opts: SocketOptions = {}) {
    await delay();
    const url = new URL(raw);
    checkOrigin(url);
    substitute(url, opts.headers);
    const server = (options.sockets ?? []).find((item) => matches(item.match, `${url.pathname}${url.search}`));
    const socketId = `mock-${nextSocket++}`;
    const send = (event: Omit<SocketEvent, "socketId">) => setTimeout(() => emit("socket", { socketId, ...event }), 0);
    let open = Boolean(server);
    let onMessage: (text: string) => void = () => {};
    let onClose: () => void = () => {};
    if (server) {
      send({ type: "open" });
      server.connect(
        {
          send: (text) => open && send({ type: "message", data: text }),
          close: (code = 1000, reason = "") => {
            if (!open) return;
            open = false;
            send({ type: "close", code, reason });
          },
          onMessage: (fn) => {
            onMessage = fn;
          },
          onClose: (fn) => {
            onClose = fn;
          },
        },
        url,
      );
    } else {
      send({ type: "error" });
      send({ type: "close", code: 1006, reason: "no mock socket" });
    }
    return {
      socketId,
      send: async (text: string) => {
        if (!open) throw new Error("The socket is closed");
        setTimeout(() => onMessage(text), 10);
      },
      close: async () => {
        if (!open) return;
        open = false;
        onClose();
        send({ type: "close", code: 1000, reason: "" });
      },
    };
  }

  const call = async (method: string, p: Record<string, unknown> | null): Promise<unknown> => {
    switch (method) {
      case "storage.get":
        return store(`${prefix}store:${p?.key}`);
      case "storage.set":
        store(`${prefix}store:${p?.key}`, String(p?.value));
        return;
      case "storage.delete":
        store(`${prefix}store:${p?.key}`, null);
        return;
      case "storage.keys": {
        const keys: string[] = [];
        for (let index = 0; index < localStorage.length; index += 1) {
          const key = localStorage.key(index) ?? "";
          if (key.startsWith(`${prefix}store:`)) keys.push(key.slice(prefix.length + 6));
        }
        return keys;
      }
      case "secrets.has":
        return secrets.has(String(p?.slot));
      case "secrets.list":
        return [...secrets.entries()].map(([slot, { origin }]) => ({ slot, origin }));
      case "secrets.delete":
        secrets.delete(String(p?.slot));
        saveSecrets();
        return;
      case "secrets.cancel":
        return;
      case "theme.get":
        return { scheme };
      default:
        throw new Error(`[mock] ${method} is not available`);
    }
  };

  const ravelon: Ravelon = {
    version: 2,
    call: call as Ravelon["call"],
    on<E extends RavelonEventName>(event: E, fn: (payload: RavelonEvents[E]) => void) {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set);
      set.add(fn as (payload: unknown) => void);
      return () => set.delete(fn as (payload: unknown) => void);
    },
    get theme() {
      return { scheme };
    },
    notify: async (text, kind = "info") => toast(text, kind),
    runCommand: async (id) => toast(`run command ${id}`),
    workspaceTabs: async () => [{ title: "Terminal", kind: "terminal" }],
    composer: { status: async () => {}, band: async () => {} },
    storage: {
      get: (key) => call("storage.get", { key }) as Promise<string | null>,
      set: (key, value) => call("storage.set", { key, value }) as Promise<void>,
      delete: (key) => call("storage.delete", { key }) as Promise<void>,
      keys: () => call("storage.keys", null) as Promise<string[]>,
    },
    net: {
      fetch: netFetch,
      requestAccess: async ({ origins }) => {
        await delay();
        for (const origin of origins) granted.add(origin);
        store(`${prefix}origins`, JSON.stringify([...granted]));
        toast(`granted ${origins.join(", ")}`, "ok");
        return { granted: origins };
      },
      origins: async () => [...granted],
      socket,
    },
    secrets: {
      prompt: async (slot, { origin, label }) => {
        const value = window.prompt(`[mock] ${label}`, "mock-secret");
        if (!value) return { stored: false };
        secrets.set(slot, { origin, value });
        saveSecrets();
        return { stored: true };
      },
      approveInBrowser: async (slot, { origin, url, callbackParam }) => {
        console.info("[mock] would open", `${url}${url.includes("?") ? "&" : "?"}${callbackParam}=http://localhost:1/callback`);
        await new Promise((resolve) => setTimeout(resolve, 800));
        secrets.set(slot, { origin, value: "mock-approved-key" });
        saveSecrets();
        return { stored: true };
      },
    },
    workspace: {
      openPane: async (paneId, opts = {}) => {
        const target = new URL(location.href);
        target.searchParams.set("surface", "pane");
        target.searchParams.set("surfaceId", paneId);
        target.searchParams.set("params", JSON.stringify(opts.params ?? null));
        toast(`open pane ${paneId}: ${opts.title ?? ""}`);
        window.open(target.toString(), "_blank", "noopener");
        return { leafId: `leaf-${Date.now()}` };
      },
      openPage: async (_pageId, next) => {
        emit("params", next ?? null);
      },
      setTitle: async (title) => {
        document.title = title;
      },
    },
    editor: {
      open: async ({ title, read, write }) => {
        const answer = await netFetch<string>(read.url, { method: read.method, headers: read.headers, responseType: "text" });
        console.info(`[mock] editor "${title}" read ${answer.status}`, answer.body.slice(0, 500), write ? "(writable)" : "(read-only)");
        toast(`editor: ${title} (${answer.body.length} characters)`);
      },
    },
    browser: { open: async (url) => void window.open(url, "_blank", "noopener") },
    openExternal: async (url) => void window.open(url, "_blank", "noopener"),
    clipboard: {
      writeText: async (text) => {
        await navigator.clipboard?.writeText(text).catch(() => {});
        toast(`copied ${text}`);
      },
    },
    hosts: {
      list: async () => options.hosts ?? [],
      open: async (id) => toast(`open SSH host ${id}`),
    },
    palette: {
      setItems: async (items: PaletteItem[]) => {
        console.info(`[mock] palette: ${items.length} items`, items.slice(0, 5));
      },
    },
  };

  Object.defineProperty(window, "ravelon", { value: ravelon, configurable: true, writable: false });
  window.__ravelonEarly = { init, events: [] };
  setTimeout(() => {
    emit("init", init);
    emit("theme", { scheme });
  }, 0);
  // Dev helpers in the console: ravelonMock.locale("de"), ravelonMock.visible(false).
  (window as unknown as { ravelonMock: unknown }).ravelonMock = {
    locale: (locale: string) => emit("locale", { locale }),
    visible: (visible: boolean) => emit("visibility", { visible }),
    params: (next: unknown) => emit("params", next),
  };
  return ravelon;
}
