/**
 * `window.ravelon`: the bridge Ravelon puts at the top of every plugin page,
 * pane and panel. Protocol version 2 (Ravelon 0.16 and later), with every
 * version 1 member. Source of truth: §8 of the plugin platform contract
 * (`docs/superpowers/specs/2026-11-26-plugin-platform.md` in ravelon-app)
 * and `docs/plugin-api.md` here.
 *
 * Every call returns a promise and is rejected with an `Error` when the
 * plugin lacks the capability, the arguments are wrong or a rate limit is
 * reached (30 UI calls per 10 s; 300 `net.*`/`storage.*` calls per 10 s;
 * at most 64 calls in flight per frame).
 */

export type Scheme = "dark" | "light";
export type Surface = "page" | "pane" | "panel";
export type NotifyKind = "info" | "ok" | "err";
export type Placement = "tab" | "right" | "down";

/** Sent once after the frame is ready, before the first `theme` event. */
export interface InitEvent {
  surface: Surface;
  /** The page, pane or panel id from the manifest. */
  surfaceId: string;
  /** What `workspace.openPane`/`openPage` or a palette item passed; JSON or null. */
  params: unknown;
  /** Ravelon's interface language, such as `de`. */
  locale: string;
  pluginId: string;
  /** The plugin's version. */
  version: string;
}

export interface ThemeEvent {
  scheme: Scheme;
}

export interface LocaleEvent {
  locale: string;
}

export interface VisibilityEvent {
  visible: boolean;
}

export interface SocketEvent {
  socketId: string;
  type: "open" | "message" | "close" | "error";
  /** The text of a `message`. */
  data?: string;
  /** `close`: the close code and reason. */
  code?: number;
  reason?: string;
}

export interface RavelonEvents {
  init: InitEvent;
  theme: ThemeEvent;
  locale: LocaleEvent;
  /** The page was opened again with new params. */
  params: unknown;
  socket: SocketEvent;
  visibility: VisibilityEvent;
}

export type RavelonEventName = keyof RavelonEvents;

/** `net.fetch` options. Header values may contain `{{secret:<slot>}}`. */
export interface FetchInit {
  method?: string;
  headers?: Record<string, string>;
  /** Text body. Up to 4 MiB. */
  body?: string;
  /** Binary body, base64. */
  bodyBase64?: string;
  /** Default 30 000, at most 120 000. */
  timeoutMs?: number;
  /** How `body` of the result is given: text (default), parsed JSON or base64. */
  responseType?: "text" | "json" | "base64";
}

export interface FetchResult<T = unknown> {
  status: number;
  /** Only `content-type`, `content-length`, `etag`, `last-modified`, `location`, `retry-after` and `x-*`, lowercase. */
  headers: Record<string, string>;
  body: T;
}

export interface RequestAccessOptions {
  /** Up to 20 origins, `https://host[:port]`. */
  origins: string[];
  /** Shown in the dialog, up to 200 characters. */
  reason: string;
}

export interface SocketOptions {
  protocols?: string[];
  headers?: Record<string, string>;
  /** Ref-count the socket per plugin and key (≤ 64 characters): a second open joins it and first receives the buffered history. */
  share?: string;
}

/** A socket opened with `ravelon.net.socket`. Its events arrive as `socket` events with its `socketId`. */
export interface RavelonSocket {
  readonly socketId: string;
  send(text: string): Promise<void>;
  /** A shared socket stays open for the other frames; it ends with the last one. */
  close(): Promise<void>;
}

export interface SecretPromptOptions {
  /** The origin the secret is bound to; it must be allowed for the plugin. */
  origin: string;
  label: string;
  help?: string;
}

export interface ApproveInBrowserOptions {
  origin: string;
  /** A page on `origin`; `callbackParam=<loopback url>` is appended. */
  url: string;
  /** The query parameter that carries the loopback callback URL. */
  callbackParam: string;
  /** The callback's query parameter that carries the value to store. */
  valueParam: string;
}

export interface SecretSlot {
  slot: string;
  origin: string;
}

/** A request Ravelon executes under the `net.fetch` rules (`editor.open`). */
export interface RequestTemplate {
  url: string;
  method?: string;
  headers?: Record<string, string>;
}

export interface EditorOpenOptions {
  title: string;
  /** An editor language id such as `json`, `yaml`, `properties`, `plaintext`. */
  language?: string;
  read: RequestTemplate;
  /** Without it the editor is read-only. The text is sent as the body. */
  write?: RequestTemplate;
}

export interface OpenPaneOptions {
  /** JSON, up to 4 KiB. */
  params?: unknown;
  /** Up to 80 characters. */
  title?: string;
  placement?: Placement;
}

/** A saved SSH host, without users, ports' credentials, keys or notes. */
export interface SavedHost {
  id: string;
  name: string;
  hostname: string;
  group: string;
}

export type PaletteAction = { openPage: string; params?: unknown } | { openPane: string; params?: unknown; title?: string };

export interface PaletteItem {
  id: string;
  title: string;
  subtitle?: string;
  keywords?: string[];
  action: PaletteAction;
}

export interface WorkspaceTab {
  title: string;
  kind: string;
}

export interface BandAction {
  label: string;
  command: string;
}

/**
 * Method names for `ravelon.call` whose params are fixed: version 1's, and
 * the version 2 `secrets.*` methods that have no JS helper. Use the helpers
 * (`ravelon.net.fetch` …) for the other version 2 methods.
 */
export interface RavelonMethods {
  "theme.get": [null, ThemeEvent | null];
  "notifications.show": [{ text: string; kind: NotifyKind }, undefined];
  "commands.run": [{ id: string }, undefined];
  "workspace.tabs": [null, WorkspaceTab[]];
  "storage.get": [{ key: string }, string | null];
  "storage.set": [{ key: string; value: string }, undefined];
  "storage.delete": [{ key: string }, undefined];
  "storage.keys": [null, string[]];
  "composer.status": [{ text: string | null }, undefined];
  "composer.band": [{ text: string | null; action: BandAction | null }, undefined];
  "secrets.has": [{ slot: string }, boolean];
  "secrets.list": [null, SecretSlot[]];
  "secrets.delete": [{ slot: string }, undefined];
  "secrets.cancel": [{ slot: string } | null, undefined];
}

export interface Ravelon {
  /** 1 before Ravelon 0.16, 2 since. */
  readonly version: 1 | 2;
  call<M extends keyof RavelonMethods>(method: M, params: RavelonMethods[M][0]): Promise<RavelonMethods[M][1]>;
  call(method: string, params?: unknown): Promise<unknown>;
  /** Subscribes to an event; returns the unsubscribe function. */
  on<E extends RavelonEventName>(event: E, fn: (payload: RavelonEvents[E]) => void): () => void;
  readonly theme: ThemeEvent | null;

  // ---- Version 1
  /** `notifications:show`; up to 300 characters, at most 5 per 10 seconds. */
  notify(text: string, kind?: NotifyKind): Promise<void>;
  /** `commands:run`: a built-in command of the allowlist or one of the plugin's own. */
  runCommand(id: string): Promise<void>;
  /** `workspace:read` */
  workspaceTabs(): Promise<WorkspaceTab[]>;
  readonly composer: {
    /** `composer:status`; one line up to 80 characters, `null` clears. */
    status(text: string | null): Promise<void>;
    /** `composer:band`; up to 200 characters, `null` clears. */
    band(text: string | null, action?: BandAction | null): Promise<void>;
  };
  /** `storage:own`: string values up to 64 KiB, 1 MiB per plugin. */
  readonly storage: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    delete(key: string): Promise<void>;
    keys(): Promise<string[]>;
  };

  // ---- Version 2
  readonly net: {
    /** `net:fetch` */
    fetch<T = unknown>(url: string, init?: FetchInit): Promise<FetchResult<T>>;
    /** `network.userOrigins`: asks the person; already granted origins resolve without a dialog. */
    requestAccess(options: RequestAccessOptions): Promise<{ granted: string[] }>;
    /** `network.userOrigins` */
    origins(): Promise<string[]>;
    /** `net:socket`: `wss://`, or `ws://` to this computer only. */
    socket(url: string, options?: SocketOptions): Promise<RavelonSocket>;
  };
  readonly secrets: {
    /** `secrets`: Ravelon's own dialog stores the value bound to `origin`. */
    prompt(slot: string, options: SecretPromptOptions): Promise<{ stored: boolean }>;
    /** `secrets`: the system browser approves and hands the value to a one-use loopback listener. */
    approveInBrowser(slot: string, options: ApproveInBrowserOptions): Promise<{ stored: boolean }>;
  };
  readonly workspace: {
    /** `workspace:open` */
    openPane(paneId: string, options?: OpenPaneOptions): Promise<{ leafId: string }>;
    /** The plugin's own page; no capability. */
    openPage(pageId: string, params?: unknown): Promise<void>;
    /** Pane frames only. */
    setTitle(title: string): Promise<void>;
  };
  readonly editor: {
    /** `editor:open` */
    open(options: EditorOpenOptions): Promise<void>;
  };
  readonly browser: {
    /** `browser:open`: Ravelon's isolated browser pane, no credentials passed. */
    open(url: string): Promise<void>;
  };
  /** `links:open`: the system browser, after the external-link rules. */
  openExternal(url: string): Promise<void>;
  readonly clipboard: {
    /** `clipboard:write`, up to 64 KiB. */
    writeText(text: string): Promise<void>;
  };
  readonly hosts: {
    /** `hosts:read` */
    list(): Promise<SavedHost[]>;
    /** `hosts:open` */
    open(id: string, options?: { placement?: Placement }): Promise<void>;
  };
  readonly palette: {
    /** `palette:items`: replaces the plugin's palette entries (≤ 500). */
    setItems(items: PaletteItem[]): Promise<void>;
  };
}

/** What the inline script in every built frame keeps until the app subscribes. */
export interface EarlyEvents {
  init: InitEvent | null;
  events: [RavelonEventName, unknown][];
}

declare global {
  interface Window {
    ravelon?: Ravelon;
    __ravelonEarly?: EarlyEvents;
  }
}
