/**
 * A server's live console over Wings' socket, through `ravelon.net.socket`:
 * a port of ravelon-app's `src-tauri/src/calagopus/console.rs`.
 *
 * The panel hands out a socket URL and a ten-minute ticket
 * (`GET /api/client/servers/{uuid}/websocket`); the ticket goes to Wings in
 * the first message (`auth`) and is renewed when Wings says it is expiring.
 * The socket is shared per server (`share: <server uuid>`), so the page, a
 * workspace pane and the backups view of one server use one connection and
 * a frame that joins first receives the buffered history.
 */
import { openSocket, type SocketEvent, type SocketHandle } from "@ravelon/plugin-sdk";
import { checkCommand, checkSocketUrl, checkUuid, socketGrantOrigin } from "./checks";
import type { PanelClient } from "./client";
import { CalagopusError, type Problem, type Resources } from "./types";
import { resourceUsage } from "./wire";

const MIN_BACKOFF = 1_000;
const MAX_BACKOFF = 20_000;
const MAX_TOKEN_REFRESHES = 3;
export const MAX_LINE_BYTES = 8 * 1024;

export type Connection = "connecting" | "connected" | "reconnecting";
export type BackupPhase = "started" | "progress" | "completed" | "deleted";

export type ConsoleEvent =
  | { kind: "connection"; state: Connection }
  | { kind: "output"; lines: string[] }
  | { kind: "status"; state: string }
  | { kind: "stats"; stats: Resources }
  | { kind: "backup"; phase: BackupPhase; uuid: string; successful?: boolean; progress?: number }
  | { kind: "denied" }
  /** The console ended for good; `problem` says why unless it was closed on purpose. */
  | { kind: "closed"; problem?: ConsoleProblem };

/** A panel problem, or the node's address was not allowed. */
export type ConsoleProblem = Problem | "nodeNotAllowed";

/** What one message from Wings means for the console. */
export type Step =
  | { kind: "event"; event: ConsoleEvent }
  | { kind: "lines"; lines: string[] }
  | { kind: "authenticated" }
  | { kind: "refreshTicket" }
  | { kind: "nothing" };

/** Cuts a line to `MAX_LINE_BYTES` UTF-8 bytes on a character boundary. */
export function clip(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= MAX_LINE_BYTES) return line;
  let out = "";
  let size = 0;
  for (const char of line) {
    const length = encoder.encode(char).length;
    if (size + length > MAX_LINE_BYTES) break;
    out += char;
    size += length;
  }
  return out;
}

/** Lines as Rust's `str::lines`: split on `\n` (dropping a `\r` before it), no empty last line. */
export function lines(text: string): string[] {
  const parts = text.split(/\r?\n/);
  if (parts[parts.length - 1] === "") parts.pop();
  return parts;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function interpret(text: string): Step {
  let message: { event?: unknown; args?: unknown };
  try {
    message = JSON.parse(text);
  } catch {
    return { kind: "nothing" };
  }
  if (!message || typeof message.event !== "string") return { kind: "nothing" };
  const args = Array.isArray(message.args) ? message.args : [];
  const arg = (index: number) => (typeof args[index] === "string" ? (args[index] as string) : undefined);
  switch (message.event) {
    case "auth success":
      return { kind: "authenticated" };
    case "token expiring":
    case "token expired":
      return { kind: "refreshTicket" };
    case "jwt error":
      return (arg(0) ?? "").toLowerCase().includes("permission") ? { kind: "event", event: { kind: "denied" } } : { kind: "refreshTicket" };
    case "console output":
    case "install output":
    case "daemon message":
    case "daemon error":
    case "transfer logs":
      return {
        kind: "lines",
        lines: args
          .filter((value): value is string => typeof value === "string")
          .flatMap(lines)
          .map(clip),
      };
    case "status": {
      const state = arg(0);
      return state && ["offline", "starting", "running", "stopping"].includes(state)
        ? { kind: "event", event: { kind: "status", state } }
        : { kind: "nothing" };
    }
    case "stats": {
      const raw = arg(0);
      if (!raw) return { kind: "nothing" };
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return { kind: "nothing" };
        return { kind: "event", event: { kind: "stats", stats: resourceUsage(parsed) } };
      } catch {
        return { kind: "nothing" };
      }
    }
    case "backup started":
    case "backup progress":
    case "backup completed":
    case "backup deleted": {
      const uuid = arg(0);
      if (!uuid || !UUID.test(uuid)) return { kind: "nothing" };
      let detail: Record<string, unknown> | null = null;
      try {
        const parsed = JSON.parse(arg(1) ?? "null");
        detail = parsed && typeof parsed === "object" ? parsed : null;
      } catch {
        detail = null;
      }
      if (message.event === "backup started") return { kind: "event", event: { kind: "backup", phase: "started", uuid } };
      if (message.event === "backup progress") {
        const done = Number(detail?.bytes_processed);
        const total = Number(detail?.bytes_total);
        const progress = Number.isFinite(done) && Number.isFinite(total) && total > 0 ? Math.min(1, Math.max(0, done / total)) : undefined;
        return { kind: "event", event: { kind: "backup", phase: "progress", uuid, ...(progress !== undefined ? { progress } : {}) } };
      }
      if (message.event === "backup completed") {
        const successful = typeof detail?.successful === "boolean" ? detail.successful : undefined;
        return { kind: "event", event: { kind: "backup", phase: "completed", uuid, ...(successful !== undefined ? { successful } : {}) } };
      }
      return { kind: "event", event: { kind: "backup", phase: "deleted", uuid } };
    }
    default:
      return { kind: "nothing" };
  }
}

/** Problems after which trying again cannot help. */
export function isFinal(problem: ConsoleProblem): boolean {
  return !["unreachable", "panelError", "rateLimited", "unavailable"].includes(problem);
}

export function outgoing(event: string, args: string[] = []): string {
  return JSON.stringify({ event, args });
}

export interface ConsoleDeps {
  client: PanelClient;
  server: string;
  /** Makes sure the node's origin may be reached; resolves false when the person declined. */
  allowOrigin: (origin: string) => Promise<boolean>;
  open?: typeof openSocket;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

/**
 * One frame's view of a server's console. `start` connects (and reconnects
 * with back-off while the problem is temporary); `stop` leaves the shared
 * socket, which stays open for other frames of the same server.
 */
export class ConsoleSession {
  private socket: SocketHandle | null = null;
  private stopped = false;
  private authenticated = false;
  private opened = false;
  private refreshes = 0;
  private backoff = MIN_BACKOFF;
  private sawOutput = false;
  private retry: unknown = null;
  private readonly server: string;
  private readonly open: typeof openSocket;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (timer: unknown) => void;

  constructor(
    private readonly deps: ConsoleDeps,
    private readonly emit: (event: ConsoleEvent) => void,
  ) {
    this.server = checkUuid(deps.server);
    this.open = deps.open ?? openSocket;
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  }

  get connected(): boolean {
    return this.authenticated;
  }

  start(): void {
    void this.connect(true);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.retry !== null) this.clearTimer(this.retry);
    const socket = this.socket;
    this.socket = null;
    await socket?.close().catch(() => {});
  }

  /** Sends one command line; refused (`denied`) while not authenticated. */
  async send(command: string): Promise<void> {
    const line = checkCommand(command);
    if (!this.authenticated || !this.socket) {
      this.emit({ kind: "denied" });
      return;
    }
    try {
      await this.socket.send(outgoing("send command", [line]));
    } catch {
      this.emit({ kind: "denied" });
    }
  }

  private finish(problem?: ConsoleProblem) {
    this.stopped = true;
    const socket = this.socket;
    this.socket = null;
    void socket?.close().catch(() => {});
    this.emit({ kind: "closed", ...(problem ? { problem } : {}) });
  }

  private scheduleRetry() {
    if (this.stopped) return;
    const wait = this.backoff;
    this.backoff = Math.min(MAX_BACKOFF, this.backoff * 2);
    this.retry = this.setTimer(() => {
      this.retry = null;
      void this.connect(false);
    }, wait);
  }

  private async ticket(): Promise<{ token: string; url: URL }> {
    const ticket = await this.deps.client.websocket(this.server);
    return { token: ticket.token, url: checkSocketUrl(ticket.url) };
  }

  private async connect(first: boolean): Promise<void> {
    if (this.stopped) return;
    this.emit({ kind: "connection", state: first ? "connecting" : "reconnecting" });
    this.authenticated = false;
    this.opened = false;
    this.refreshes = 0;
    let token: string;
    let url: URL;
    try {
      ({ token, url } = await this.ticket());
      if (!(await this.deps.allowOrigin(socketGrantOrigin(url)))) {
        this.finish("nodeNotAllowed");
        return;
      }
    } catch (error) {
      const problem: ConsoleProblem = error instanceof CalagopusError ? error.problem : "unreachable";
      if (isFinal(problem)) this.finish(problem);
      else this.scheduleRetry();
      return;
    }
    if (this.stopped) return;
    let pendingAuth = true;
    const authenticate = async () => {
      if (!pendingAuth || !this.socket) return;
      pendingAuth = false;
      await this.socket.send(outgoing("auth", [token])).catch(() => {});
    };
    try {
      this.socket = await this.open(url.toString(), { share: this.server }, (event) => {
        void this.onSocket(event, authenticate);
      });
    } catch {
      this.scheduleRetry();
      return;
    }
    if (this.stopped) {
      await this.socket.close().catch(() => {});
      return;
    }
    if (this.opened) await authenticate();
  }

  private async onSocket(event: SocketEvent, authenticate: () => Promise<void>): Promise<void> {
    if (this.stopped) return;
    if (event.type === "open") {
      this.opened = true;
      if (this.socket) await authenticate();
      return;
    }
    if (event.type === "error") return;
    if (event.type === "close") {
      this.socket = null;
      if (event.reason === "permission revoked") {
        this.finish("forbidden");
        return;
      }
      if (this.authenticated) this.backoff = MIN_BACKOFF;
      this.authenticated = false;
      this.scheduleRetry();
      return;
    }
    // A message: a joined shared socket is open even without an `open` event.
    if (!this.opened) {
      this.opened = true;
      if (this.socket) await authenticate();
    }
    const step = interpret(event.data ?? "");
    switch (step.kind) {
      case "authenticated": {
        const first = !this.authenticated;
        this.authenticated = true;
        this.refreshes = 0;
        if (first) {
          this.emit({ kind: "connection", state: "connected" });
          // A joined socket brought its scrollback along; ask Wings for the logs only when nothing came.
          if (!this.sawOutput) await this.socket?.send(outgoing("send logs")).catch(() => {});
          await this.socket?.send(outgoing("send stats")).catch(() => {});
        }
        return;
      }
      case "refreshTicket": {
        this.refreshes += 1;
        if (this.refreshes > MAX_TOKEN_REFRESHES) {
          await this.socket?.close().catch(() => {});
          return;
        }
        try {
          const { token } = await this.ticket();
          await this.socket?.send(outgoing("auth", [token]));
        } catch (error) {
          const problem: ConsoleProblem = error instanceof CalagopusError ? error.problem : "unreachable";
          if (isFinal(problem)) this.finish(problem);
        }
        return;
      }
      case "lines":
        if (step.lines.length) {
          this.sawOutput = true;
          this.emit({ kind: "output", lines: step.lines });
        }
        return;
      case "event":
        this.emit(step.event);
        return;
      default:
        return;
    }
  }
}
