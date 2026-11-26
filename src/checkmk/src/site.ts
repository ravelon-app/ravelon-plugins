/**
 * A Checkmk site's REST API, read only: a port of ravelon-app's
 * `src-tauri/src/checkmk.rs` on top of `ravelon.net.fetch`.
 *
 * Requests go to `/check_mk/api/v1` (Checkmk 2.5) and fall back to
 * `/check_mk/api/1.0` (2.0 to 2.4) when the first answers 404; the version
 * that answered is kept for the next request. The automation secret never
 * reaches this code: the `Authorization` header is
 * `Bearer <user> {{secret:site.<id>}}` and Ravelon puts the secret in, for
 * the site's origin only. Metric history is Checkmk's read-only
 * "Get metrics" action, the one POST.
 */
import type { FetchInit, FetchResult } from "@ravelon/plugin-sdk";
import { secretRef } from "@ravelon/plugin-sdk";
import { canonicalize, checkHistoryRequest, knownUnit, parseHistory, rfc3339 } from "./metrics";
import {
  type CheckmkCounts,
  CheckmkError,
  type CheckmkHistoryRequest,
  type CheckmkHost,
  type CheckmkHostRow,
  type CheckmkMetric,
  type CheckmkMetricHistory,
  type CheckmkService,
  type SiteInfo,
} from "./types";

export const MAX_SITES = 20;
/** Tried in order: the stable `v1` of Checkmk 2.5, then `1.0` of Checkmk 2.0 to 2.4. */
export const API_VERSIONS = ["v1", "1.0"] as const;
const MAX_SERVICES = 2_000;
const MAX_OUTPUT_CHARS = 2_000;
const MAX_METRICS = 32;
const MAX_HOSTS = 10_000;
const MAX_URL_LEN = 2_048;

// biome-ignore lint/suspicious/noControlCharactersInRegex: checking for control characters is the point
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export function isLoopbackHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, "");
  return name === "localhost" || name === "::1" || /^127(?:\.\d{1,3}){3}$/.test(name);
}

/**
 * The site URL as stored: scheme, host, port and the site path, without
 * `/check_mk/…`, a query or a trailing slash. HTTPS, or HTTP to this
 * computer only, so the secret never crosses a network in clear text.
 */
export function normalizeSiteUrl(raw: string): string {
  const text = raw.trim();
  const invalid = () => new CheckmkError("backend.enterTheCheckmkSiteUrl");
  if (!text || text.length > MAX_URL_LEN || !/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) throw invalid();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw invalid();
  }
  if (!url.hostname || url.username || url.password) throw invalid();
  if (url.protocol === "http:") {
    if (!isLoopbackHost(url.hostname)) throw new CheckmkError("backend.checkmkSiteUrlMustUse");
  } else if (url.protocol !== "https:") {
    throw new CheckmkError("backend.checkmkSiteUrlMustUse");
  }
  const at = url.pathname.indexOf("/check_mk");
  const sitePath = (at >= 0 ? url.pathname.slice(0, at) : url.pathname).replace(/\/+$/, "");
  return `${url.origin}${sitePath}`;
}

export function validUsername(name: string): boolean {
  return name.length > 0 && [...name].length <= 128 && !/\s/.test(name) && !CONTROL.test(name);
}

export function checkSiteName(raw: string): string {
  const name = raw.trim();
  if (!name || [...name].length > 64 || CONTROL.test(name)) throw new CheckmkError("backend.checkmkSiteNameMustBe");
  return name;
}

// ---- Performance data

/**
 * Nagios-style performance data (`'label'=value[UOM];warn;crit;min;max`
 * separated by spaces). Unreadable entries are skipped.
 */
export function parsePerfData(raw: string): CheckmkMetric[] {
  const out: CheckmkMetric[] = [];
  const chars = [...raw];
  let i = 0;
  const space = (c: string | undefined) => c !== undefined && /\s/.test(c);
  while (i < chars.length && out.length < MAX_METRICS) {
    while (i < chars.length && space(chars[i])) i += 1;
    if (i >= chars.length) break;
    let label = "";
    if (chars[i] === "'") {
      i += 1;
      while (i < chars.length) {
        if (chars[i] === "'") {
          if (chars[i + 1] === "'") {
            label += "'";
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        label += chars[i];
        i += 1;
      }
    } else {
      while (i < chars.length && chars[i] !== "=" && !space(chars[i])) {
        label += chars[i];
        i += 1;
      }
    }
    if (chars[i] !== "=") {
      while (i < chars.length && !space(chars[i])) i += 1;
      continue;
    }
    i += 1;
    let rest = "";
    while (i < chars.length && !space(chars[i])) {
      rest += chars[i];
      i += 1;
    }
    const metric = parseMetric(label, rest);
    if (metric) out.push(metric);
  }
  return out;
}

/** Rust's `str::parse::<f64>` for the forms performance data uses. */
function rustFloat(text: string): number | null {
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isNaN(value) ? null : value;
}

function parseMetric(name: string, rest: string): CheckmkMetric | null {
  if (!name) return null;
  const parts = rest.split(";");
  const first = parts[0] ?? "";
  let end = first.length;
  for (let index = 0; index < first.length; index += 1) {
    if (!/[0-9+\-.eE]/.test(first[index])) {
      end = index;
      break;
    }
  }
  // `e` begins units too ("events"); back off until it parses.
  let number = first.slice(0, end);
  let unit = first.slice(end);
  let value = rustFloat(number);
  while (value === null && number) {
    number = first.slice(0, number.length - 1);
    unit = first.slice(number.length);
    value = rustFloat(number);
  }
  if (value === null || !Number.isFinite(value)) return null;
  const warnText = parts[1] ?? "";
  const critText = parts[2] ?? "";
  const numeric = (text: string | undefined) => {
    if (text === undefined) return null;
    const parsed = rustFloat(text);
    return parsed !== null && Number.isFinite(parsed) ? parsed : null;
  };
  const range = (text: string) => (text.length <= 128 && (text.includes(":") || text.startsWith("@")) ? text : null);
  return {
    name,
    metricId: null,
    value,
    unit: [...unit].slice(0, 16).join(""),
    warnRange: range(warnText),
    critRange: range(critText),
    warn: numeric(warnText),
    crit: numeric(critText),
    min: numeric(parts[3]),
    max: numeric(parts[4]),
  };
}

// ---- Livestatus columns

export const HOST_COLUMNS = [
  "name",
  "alias",
  "address",
  "state",
  "has_been_checked",
  "plugin_output",
  "last_check",
  "acknowledged",
  "scheduled_downtime_depth",
];
export const HOST_LIST_COLUMNS = [
  "num_services_ok",
  "num_services_warn",
  "num_services_crit",
  "num_services_unknown",
  "num_services_pending",
];
export const SERVICE_COLUMNS = [
  "host_name",
  "description",
  "check_command",
  "state",
  "has_been_checked",
  "plugin_output",
  "perf_data",
  "last_check",
  "acknowledged",
  "scheduled_downtime_depth",
];

type Row = Record<string, unknown>;

function strField(row: Row, key: string): string {
  const value = row[key];
  if (typeof value === "string") return [...value].slice(0, MAX_OUTPUT_CHARS).join("");
  if (typeof value === "number") return String(value);
  return "";
}

function intField(row: Row, key: string): number {
  const value = row[key];
  if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : 0;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") return /^[+-]?\d+$/.test(value) ? Number.parseInt(value, 10) : 0;
  return 0;
}

const stateField = (row: Row, key: string, max: number) => Math.min(max, Math.max(0, intField(row, key)));
const countField = (row: Row, key: string) => Math.max(0, intField(row, key));

/** The rows of a collection: `value[].extensions`, or `value[]` itself. */
function rows(body: unknown): Row[] {
  const value = body && typeof body === "object" ? (body as Row).value : undefined;
  if (!Array.isArray(value)) throw new CheckmkError("backend.theCheckmkSiteSentAn");
  return value.map((item) => {
    const row = (item && typeof item === "object" ? item : {}) as Row;
    return (row.extensions && typeof row.extensions === "object" ? row.extensions : row) as Row;
  });
}

function hostOf(row: Row): CheckmkHost {
  return {
    name: strField(row, "name"),
    alias: strField(row, "alias"),
    address: strField(row, "address"),
    state: stateField(row, "state", 2),
    hasBeenChecked: intField(row, "has_been_checked") !== 0,
    pluginOutput: strField(row, "plugin_output"),
    lastCheck: intField(row, "last_check"),
    acknowledged: intField(row, "acknowledged") !== 0,
    inDowntime: intField(row, "scheduled_downtime_depth") > 0,
  };
}

export function parseHosts(body: unknown): CheckmkHost[] {
  return rows(body)
    .filter((row) => strField(row, "name"))
    .map(hostOf);
}

/** The host list, sorted by name, with each host's service counts. */
export function parseHostRows(body: unknown): { hosts: CheckmkHostRow[]; truncated: boolean } {
  const list = rows(body)
    .filter((row) => strField(row, "name"))
    .map((row) => ({
      ...hostOf(row),
      counts: {
        ok: countField(row, "num_services_ok"),
        warn: countField(row, "num_services_warn"),
        crit: countField(row, "num_services_crit"),
        unknown: countField(row, "num_services_unknown"),
        pending: countField(row, "num_services_pending"),
      },
    }));
  list.sort((a, b) => {
    const left = a.name.toLowerCase();
    const right = b.name.toLowerCase();
    return left < right ? -1 : left > right ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });
  return { hosts: list.slice(0, MAX_HOSTS), truncated: list.length > MAX_HOSTS };
}

/** Services worst first (CRIT, UNKNOWN, WARN, pending, OK), then by name; with counts over all of them. */
export function parseServices(body: unknown): { services: CheckmkService[]; counts: CheckmkCounts; truncated: boolean } {
  const services: CheckmkService[] = rows(body)
    .filter((row) => strField(row, "description"))
    .map((row) => {
      const metrics = typeof row.perf_data === "string" ? parsePerfData(row.perf_data) : [];
      canonicalize(strField(row, "check_command"), metrics);
      return {
        description: strField(row, "description"),
        state: stateField(row, "state", 3),
        hasBeenChecked: intField(row, "has_been_checked") !== 0,
        pluginOutput: strField(row, "plugin_output"),
        lastCheck: intField(row, "last_check"),
        acknowledged: intField(row, "acknowledged") !== 0,
        inDowntime: intField(row, "scheduled_downtime_depth") > 0,
        metrics,
      };
    });
  const counts: CheckmkCounts = { ok: 0, warn: 0, crit: 0, unknown: 0, pending: 0 };
  for (const service of services) {
    if (!service.hasBeenChecked) counts.pending += 1;
    else if (service.state === 0) counts.ok += 1;
    else if (service.state === 1) counts.warn += 1;
    else if (service.state === 2) counts.crit += 1;
    else counts.unknown += 1;
  }
  const severity = (service: CheckmkService) =>
    !service.hasBeenChecked ? 3 : service.state === 2 ? 0 : service.state === 3 ? 1 : service.state === 1 ? 2 : 4;
  services.sort((a, b) => {
    const left = a.description.toLowerCase();
    const right = b.description.toLowerCase();
    return severity(a) - severity(b) || (left < right ? -1 : left > right ? 1 : 0);
  });
  return { services: services.slice(0, MAX_SERVICES), counts, truncated: services.length > MAX_SERVICES };
}

/** The Checkmk web page of a host. */
export function webUrl(siteUrl: string, hostName: string): string {
  try {
    const url = new URL(`${siteUrl}/check_mk/view.py`);
    url.search = new URLSearchParams({ view_name: "host", host: hostName }).toString();
    return url.toString();
  } catch {
    return `${siteUrl}/check_mk/`;
  }
}

/** What a failed status means for the person. */
export function statusError(status: number): CheckmkError {
  if (status === 401) return new CheckmkError("backend.checkmkRejectedTheUserName");
  if (status === 403) return new CheckmkError("backend.theCheckmkUserMayNot");
  if (status === 404) return new CheckmkError("backend.noCheckmkRestApiWas");
  return new CheckmkError("backend.theCheckmkSiteAnsweredWith", `HTTP ${status}`);
}

export type Fetcher = (url: string, init: FetchInit) => Promise<FetchResult>;

export function secretSlot(siteId: string): string {
  return `site.${siteId}`;
}

/** One site's REST API with the site's automation user. */
export class Site {
  apiVersion: string | null;

  constructor(
    readonly siteId: string,
    readonly url: string,
    readonly username: string,
    private readonly fetcher: Fetcher,
    apiVersion?: string | null,
  ) {
    this.apiVersion = apiVersion && (API_VERSIONS as readonly string[]).includes(apiVersion) ? apiVersion : null;
  }

  private async sendAt(
    version: string,
    path: string,
    query: [string, string][],
    body?: unknown,
  ): Promise<{ status: number; body: unknown | null }> {
    const url = new URL(`${this.url}/check_mk/api/${version}${path}`);
    for (const [key, value] of query) url.searchParams.append(key, value);
    let result: FetchResult;
    try {
      result = await this.fetcher(url.toString(), {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Authorization: `Bearer ${this.username} ${secretRef(secretSlot(this.siteId))}`,
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        responseType: "text",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/secret|slot/i.test(message)) throw new CheckmkError("backend.enterTheAutomationSecret");
      if (/large/i.test(message)) throw new CheckmkError("backend.theCheckmkAnswerIsToo");
      throw new CheckmkError("backend.couldNotReachTheCheckmkSite", message);
    }
    if (result.status < 200 || result.status > 299) return { status: result.status, body: null };
    try {
      return { status: result.status, body: JSON.parse(String(result.body)) };
    } catch {
      throw new CheckmkError("backend.theCheckmkSiteSentAn");
    }
  }

  /**
   * A request on the detected API version; on the first request the
   * versions are tried in order and a 404 moves on to the next. The answer
   * of the last version tried is returned, success or not.
   */
  private async send(path: string, query: [string, string][] = [], body?: unknown) {
    const versions = [...API_VERSIONS].sort((a, b) => Number(a !== this.apiVersion) - Number(b !== this.apiVersion));
    let last: { status: number; body: unknown | null } = { status: 404, body: null };
    for (const version of versions) {
      const answer = await this.sendAt(version, path, query, body);
      if (answer.body !== null) {
        this.apiVersion = version;
        return answer;
      }
      last = answer;
      if (answer.status !== 404) break;
    }
    return last;
  }

  private async get(path: string, query: [string, string][] = []): Promise<unknown> {
    const answer = await this.send(path, query);
    if (answer.body === null) throw statusError(answer.status);
    return answer.body;
  }

  async info(): Promise<SiteInfo> {
    const body = (await this.get("/version")) as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === "string" ? value : null);
    const versions = (body?.versions && typeof body.versions === "object" ? body.versions : {}) as Record<string, unknown>;
    return {
      apiVersion: this.apiVersion ?? "",
      checkmkVersion: text(versions.checkmk),
      edition: text(body?.edition),
      site: text(body?.site),
    };
  }

  /** Every host of the site with its service counts. */
  async hostList(): Promise<{ hosts: CheckmkHostRow[]; truncated: boolean }> {
    const query = [...HOST_COLUMNS, ...HOST_LIST_COLUMNS].map((column) => ["columns", column] as [string, string]);
    return parseHostRows(await this.get("/domain-types/host/collections/all", query));
  }

  /** One host by its exact Checkmk name. */
  async host(name: string): Promise<CheckmkHost | null> {
    const query: [string, string][] = [
      ["query", JSON.stringify({ op: "=", left: "name", right: name })],
      ...HOST_COLUMNS.map((column) => ["columns", column] as [string, string]),
    ];
    const found = parseHosts(await this.get("/domain-types/host/collections/all", query));
    return found.find((item) => item.name === name) ?? null;
  }

  async services(hostName: string) {
    const query: [string, string][] = [
      ["query", JSON.stringify({ op: "=", left: "host_name", right: hostName })],
      ...SERVICE_COLUMNS.map((column) => ["columns", column] as [string, string]),
    ];
    return parseServices(await this.get("/domain-types/service/collections/all", query));
  }

  /** The history of one metric, `now` (seconds) ending the range. */
  async metricHistory(request: CheckmkHistoryRequest, now: number): Promise<CheckmkMetricHistory> {
    const reduce = checkHistoryRequest(request);
    const askedStart = now - request.rangeSeconds;
    const answer = await this.send("/domain-types/metric/actions/get/invoke", [], {
      type: "single_metric",
      host_name: request.hostName,
      service_description: request.serviceDescription,
      metric_id: request.metricId,
      time_range: { start: rfc3339(askedStart), end: rfc3339(now) },
      reduce,
    });
    const unit = knownUnit(request.metricId) ?? (request.unit && [...request.unit].length <= 16 ? request.unit : "");
    const history: CheckmkMetricHistory = {
      siteId: this.siteId,
      hostName: request.hostName,
      serviceDescription: request.serviceDescription,
      metricId: request.metricId,
      outcome: "noData",
      unit,
      rangeSeconds: request.rangeSeconds,
      start: askedStart,
      end: now,
      step: 0,
      series: [],
      truncated: false,
      fetchedAt: Date.now(),
    };
    if (answer.body === null) {
      // No such endpoint on either API version (Checkmk before 2.1).
      if (answer.status === 404) return { ...history, outcome: "unsupported" };
      // Checkmk could not build the graph: an unknown metric, a host it does not monitor, no samples.
      if (answer.status === 400) return history;
      throw statusError(answer.status);
    }
    const parsed = parseHistory(answer.body);
    const hasData = parsed.series.some((line) => line.points.some((point) => point.v !== null));
    return { ...history, ...parsed, outcome: hasData ? "data" : "noData" };
  }
}
