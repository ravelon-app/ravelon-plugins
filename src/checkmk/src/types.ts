/** The Checkmk shapes the plugin works with (ravelon-app's former `checkmk.rs` wire types). */

/** One Checkmk site as this device keeps it (plugin storage; the secret is a secret slot). */
export interface SiteConfig {
  id: string;
  name: string;
  /** The site URL without `/check_mk`: `https://monitor.example.com/mysite`. */
  url: string;
  /** The automation user. */
  username: string;
  /** The REST API version the site last answered on (`v1` or `1.0`). */
  apiVersion?: string;
}

export interface SiteInfo {
  apiVersion: string;
  checkmkVersion: string | null;
  edition: string | null;
  site: string | null;
}

export interface CheckmkHost {
  name: string;
  alias: string;
  address: string;
  /** 0 up, 1 down, 2 unreachable. */
  state: number;
  hasBeenChecked: boolean;
  pluginOutput: string;
  /** Seconds since the epoch, 0 when never checked. */
  lastCheck: number;
  acknowledged: boolean;
  inDowntime: boolean;
}

export interface CheckmkMetric {
  /** The label in the service's performance data. */
  name: string;
  /** The metric's name in Checkmk's graphing, used to ask for its history; null when Checkmk cannot be asked. */
  metricId: string | null;
  value: number;
  unit: string;
  warnRange: string | null;
  critRange: string | null;
  warn: number | null;
  crit: number | null;
  min: number | null;
  max: number | null;
}

export interface CheckmkService {
  description: string;
  /** 0 OK, 1 WARN, 2 CRIT, 3 UNKNOWN. */
  state: number;
  hasBeenChecked: boolean;
  pluginOutput: string;
  lastCheck: number;
  acknowledged: boolean;
  inDowntime: boolean;
  metrics: CheckmkMetric[];
}

export interface CheckmkCounts {
  ok: number;
  warn: number;
  crit: number;
  unknown: number;
  pending: number;
}

export interface CheckmkHostRow extends CheckmkHost {
  counts: CheckmkCounts;
}

export interface CheckmkSiteHosts {
  siteId: string;
  hosts: CheckmkHostRow[];
  truncated: boolean;
  fetchedAt: number;
}

export interface CheckmkHostStatus {
  siteId: string;
  siteName: string;
  /** The host's page in the Checkmk web interface. */
  webUrl: string;
  host: CheckmkHost;
  counts: CheckmkCounts;
  /** Worst first, then by name. */
  services: CheckmkService[];
  truncated: boolean;
  fetchedAt: number;
}

export type HistoryOutcome = "data" | "noData" | "unsupported";

export interface CheckmkPoint {
  t: number;
  v: number | null;
}

export interface CheckmkSeries {
  title: string;
  points: CheckmkPoint[];
}

export interface CheckmkHistoryRequest {
  hostName: string;
  serviceDescription: string;
  metricId: string;
  rangeSeconds: number;
  reduce?: "average" | "min" | "max";
  unit?: string;
}

export interface CheckmkMetricHistory {
  siteId: string;
  hostName: string;
  serviceDescription: string;
  metricId: string;
  outcome: HistoryOutcome;
  unit: string;
  rangeSeconds: number;
  start: number;
  end: number;
  step: number;
  series: CheckmkSeries[];
  truncated: boolean;
  fetchedAt: number;
}

/**
 * Why something failed, as the message keys of ravelon-app's catalogs
 * (`backend.*`, the former Rust error texts) so every language keeps its
 * translation.
 */
export type CheckmkProblem =
  | "backend.checkmkRejectedTheUserName"
  | "backend.theCheckmkUserMayNot"
  | "backend.noCheckmkRestApiWas"
  | "backend.theCheckmkSiteAnsweredWith"
  | "backend.theCheckmkSiteSentAn"
  | "backend.couldNotReachTheCheckmkSite"
  | "backend.theCheckmkAnswerIsToo"
  | "backend.enterTheCheckmkSiteUrl"
  | "backend.checkmkSiteUrlMustUse"
  | "backend.checkmkSiteNameMustBe"
  | "backend.enterTheCheckmkAutomationUser"
  | "backend.youCanAddUpTo20Checkmk"
  | "backend.checkmkSiteNotFound"
  | "backend.checkmkKeepsNoHistoryFor"
  | "backend.chooseACheckmkService"
  | "backend.chooseATimeRange"
  | "backend.enterACheckmkHostName"
  | "backend.enterTheAutomationSecret"
  | "checkmk.problem.accessDeclined";

export class CheckmkError extends Error {
  constructor(
    readonly problem: CheckmkProblem,
    readonly detail?: string,
  ) {
    super(detail ? `${problem} (${detail})` : problem);
  }
}
