import { HISTORY_RANGES as RANGES } from "./metrics";
import type { CheckmkCounts, CheckmkHost, CheckmkHostRow, CheckmkMetric, CheckmkPoint, CheckmkService } from "./types";

export type CheckmkHistoryRange = (typeof RANGES)[number];

/**
 * Presentation rules of the Checkmk page, ported from ravelon-app's
 * `src/lib/checkmk.ts`: how a state reads, which hosts and services show,
 * the current values a host leads with, and the history chart's maths.
 */

export type CheckmkTone = "success" | "warning" | "danger" | "info" | "idle";

/** Checkmk's own short state names; they read the same in every language. */
export const SERVICE_STATE_NAMES = ["OK", "WARN", "CRIT", "UNKN"] as const;
export const HOST_STATE_NAMES = ["UP", "DOWN", "UNREACH"] as const;
export const PENDING_NAME = "PEND";

export function serviceTone(service: Pick<CheckmkService, "state" | "hasBeenChecked">): CheckmkTone {
  if (!service.hasBeenChecked) return "idle";
  return service.state === 0 ? "success" : service.state === 1 ? "warning" : service.state === 2 ? "danger" : "info";
}

export function serviceStateName(service: Pick<CheckmkService, "state" | "hasBeenChecked">): string {
  return service.hasBeenChecked ? (SERVICE_STATE_NAMES[service.state] ?? "UNKN") : PENDING_NAME;
}

export function hostTone(host: Pick<CheckmkHost, "state" | "hasBeenChecked">): CheckmkTone {
  if (!host.hasBeenChecked) return "idle";
  return host.state === 0 ? "success" : host.state === 1 ? "danger" : "warning";
}

export function hostStateName(host: Pick<CheckmkHost, "state" | "hasBeenChecked">): string {
  return host.hasBeenChecked ? (HOST_STATE_NAMES[host.state] ?? "UNREACH") : PENDING_NAME;
}

/** A service that needs attention: checked and not OK. */
export function isProblem(service: Pick<CheckmkService, "state" | "hasBeenChecked">): boolean {
  return service.hasBeenChecked && service.state !== 0;
}

export type ServiceFilter = "problems" | "all";

/** The services the list shows, in the order Rust sorted them (worst first). */
export function visibleServices(services: readonly CheckmkService[], filter: ServiceFilter, query: string): CheckmkService[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return services.filter((service) => {
    if (filter === "problems" && !isProblem(service)) return false;
    if (!words.length) return true;
    const text = `${service.description} ${service.pluginOutput}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** How bad a host in the list is: 0 for a host that is down, 7 for all OK. */
export function hostRowSeverity(row: CheckmkHostRow): number {
  if (row.hasBeenChecked && row.state === 1) return 0;
  if (row.hasBeenChecked && row.state === 2) return 1;
  if (row.counts.crit) return 2;
  if (row.counts.unknown) return 3;
  if (row.counts.warn) return 4;
  if (!row.hasBeenChecked) return 5;
  if (row.counts.pending) return 6;
  return 7;
}

/** A host that needs attention: down or unreachable, or with a service not OK. */
export function hostHasProblems(row: CheckmkHostRow): boolean {
  return hostRowSeverity(row) <= 4;
}

/**
 * The hosts the list shows. With problems only, worst first; otherwise in
 * the site's order (by name). Every word of the search must appear in the
 * name, alias or address.
 */
export function visibleHosts(rows: readonly CheckmkHostRow[], filter: ServiceFilter, query: string): CheckmkHostRow[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((row) => {
    if (filter === "problems" && !hostHasProblems(row)) return false;
    if (!words.length) return true;
    const text = `${row.name} ${row.alias} ${row.address}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  if (filter === "problems") shown.sort((a, b) => hostRowSeverity(a) - hostRowSeverity(b));
  return shown;
}

export interface SiteTotals {
  hosts: number;
  /** Down or unreachable. */
  hostsDown: number;
  hostsWithProblems: number;
  services: CheckmkCounts;
}

export function siteTotals(rows: readonly CheckmkHostRow[]): SiteTotals {
  const services: CheckmkCounts = { ok: 0, warn: 0, crit: 0, unknown: 0, pending: 0 };
  let hostsDown = 0;
  let hostsWithProblems = 0;
  for (const row of rows) {
    if (row.hasBeenChecked && row.state !== 0) hostsDown += 1;
    if (hostHasProblems(row)) hostsWithProblems += 1;
    services.ok += row.counts.ok;
    services.warn += row.counts.warn;
    services.crit += row.counts.crit;
    services.unknown += row.counts.unknown;
    services.pending += row.counts.pending;
  }
  return { hosts: rows.length, hostsDown, hostsWithProblems, services };
}

/**
 * The saved SSH host a Checkmk host stands for (`hosts.list`): same address,
 * the address as the Checkmk name, or the saved name as its name or alias
 * (case does not matter). The first saved host that fits wins.
 */
export function savedHostFor<T extends { name: string; hostname: string }>(
  host: Pick<CheckmkHost, "name" | "alias" | "address">,
  saved: readonly T[],
): T | undefined {
  const same = (a: string, b: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
  return (
    saved.find((item) => same(item.hostname, host.address) || same(item.hostname, host.name)) ??
    saved.find((item) => same(item.name, host.name) || same(item.name, host.alias))
  );
}

/** How full a metric is, 0–100, when that can be known; null otherwise. */
export function metricPercent(metric: CheckmkMetric): number | null {
  let percent: number | null = null;
  if (metric.unit === "%") percent = metric.value;
  else if (metric.max !== null && metric.max > 0) percent = (metric.value / metric.max) * 100;
  else if (metric.crit !== null && metric.crit > 0) percent = (metric.value / metric.crit) * 100;
  if (percent === null || !Number.isFinite(percent)) return null;
  return Math.min(100, Math.max(0, percent));
}

/** Nagios ranges alert outside inclusive bounds, or inside them with @. */
function alerts(value: number, limit: number | null, range?: string | null): boolean {
  if (!range) return limit !== null && (value < 0 || value > limit);
  const inverted = range.startsWith("@");
  const bounds = (inverted ? range.slice(1) : range).split(":");
  if (bounds.length > 2) return false;
  const start = bounds.length === 1 ? 0 : bounds[0] === "~" ? -Infinity : Number(bounds[0]);
  const endText = bounds.at(-1);
  const end = endText === "" ? Infinity : Number(endText);
  if (Number.isNaN(start) || Number.isNaN(end) || start > end) return false;
  const inside = value >= start && value <= end;
  return inverted ? inside : !inside;
}

export function metricLevel(metric: CheckmkMetric): "ok" | "warn" | "crit" {
  if (alerts(metric.value, metric.crit, metric.critRange)) return "crit";
  if (alerts(metric.value, metric.warn, metric.warnRange)) return "warn";
  return "ok";
}

/** Binary prefixes, as Checkmk writes sizes ("12.0 GiB"). */
const BYTE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
const SI_PREFIXES = ["", "k", "M", "G", "T", "P"];

function scaled(value: number, base: number, names: readonly string[], number: (n: number, digits?: number) => string) {
  let size = Math.abs(value);
  let index = 0;
  while (size >= base && index < names.length - 1) {
    size /= base;
    index += 1;
  }
  return {
    text: number(Math.sign(value) * size, index ? 1 : 0),
    name: names[index],
  };
}

/**
 * A metric value with its unit: bytes and bytes per second with binary
 * prefixes, bits per second with decimal ones, seconds as a duration (or
 * milliseconds below a second).
 */
export function formatMetricValue(value: number, unit: string, language: string): string {
  const number = (n: number, digits = 2) => n.toLocaleString(language, { maximumFractionDigits: digits });
  if (unit === "B" || unit === "bytes" || unit === "B/s") {
    const { text, name } = scaled(value, 1024, BYTE_UNITS, number);
    return `${text} ${name}${unit === "B/s" ? "/s" : ""}`;
  }
  if (unit === "bit/s") {
    const { text, name } = scaled(value, 1000, SI_PREFIXES, number);
    return `${text} ${name}bit/s`;
  }
  if (unit === "1/s") return `${number(value)}/s`;
  if (unit === "s" && value !== 0 && Math.abs(value) < 1) return `${number(value * 1000)} ms`;
  if (unit === "s" && Math.abs(value) >= 120) {
    const total = Math.round(value);
    const days = Math.floor(total / 86_400);
    const hours = Math.floor((total % 86_400) / 3_600);
    const minutes = Math.floor((total % 3_600) / 60);
    return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
  }
  if (unit === "%") return `${number(value, 1)} %`;
  return unit ? `${number(value)} ${unit}` : number(value);
}

/** Seconds since the epoch, as "12 s", "4 min", "3 h" or "2 d" ago. */
export function ageText(seconds: number, nowMs: number): string | null {
  if (!seconds) return null;
  const age = Math.max(0, Math.round(nowMs / 1000 - seconds));
  if (age < 60) return `${age} s`;
  if (age < 3_600) return `${Math.floor(age / 60)} min`;
  if (age < 86_400) return `${Math.floor(age / 3_600)} h`;
  return `${Math.floor(age / 86_400)} d`;
}

// ---- Current values at a glance

export type VitalKind = "cpu" | "memory" | "filesystem" | "io";

/**
 * One current value the host page leads with. `metrics` are the ones its
 * history can be opened for; `percent` fills the bar when known. When the
 * check sends no usable performance data the value is read from its output
 * (`fromOutput`), and there is no history to open.
 */
export interface Vital {
  kind: VitalKind;
  service: CheckmkService;
  metrics: CheckmkMetric[];
  /** The value as shown; empty when only the output has something to say. */
  value: string;
  percent: number | null;
  level: "ok" | "warn" | "crit";
  fromOutput: boolean;
  /** For filesystems: how many the host has. */
  count: number;
  /** Used of total, such as "12 GiB / 31 GiB", when the check says both. */
  detail: string;
}

const CPU_METRICS = ["util", "util_numcpu_as_max", "cpu_percent", "util_average"];

/** The first percentage in a check's output: "Total CPU: 12.4%" → 12.4. */
export function percentFromOutput(output: string): number | null {
  const match = /(-?\d+(?:[.,]\d+)?)\s?%/.exec(output);
  if (!match) return null;
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function findMetric(services: readonly CheckmkService[], ids: readonly string[]) {
  for (const id of ids) {
    for (const service of services) {
      const metric = service.metrics.find((item) => item.metricId === id || item.name === id);
      if (metric) return { service, metric };
    }
  }
  return null;
}

/** The level of a value read from a service's output: the service's own state. */
function serviceLevel(service: CheckmkService): Vital["level"] {
  if (service.hasBeenChecked && service.state === 2) return "crit";
  if (service.hasBeenChecked && service.state === 1) return "warn";
  return "ok";
}

/**
 * CPU, memory, the fullest filesystem and disk IO, from the services a
 * host already reports: Checkmk's metrics where the check sends them, the
 * check output where it does not. A kind the host has no service for is
 * left out.
 */
export function hostVitals(services: readonly CheckmkService[], language: string): Vital[] {
  const checked = services.filter((service) => service.hasBeenChecked);
  const vitals: Vital[] = [];
  const fromMetric = (kind: VitalKind, service: CheckmkService, metric: CheckmkMetric, count = 1): Vital => {
    const percent = metricPercent(metric);
    const level = metricLevel(metric);
    return {
      kind,
      service,
      metrics: [metric],
      value: formatMetricValue(metric.value, metric.unit, language),
      percent,
      level: level === "ok" ? serviceLevel(service) : level,
      fromOutput: false,
      count,
      detail: "",
    };
  };
  const fromOutput = (kind: VitalKind, service: CheckmkService): Vital => {
    const percent = percentFromOutput(service.pluginOutput);
    return {
      kind,
      service,
      metrics: [],
      value: percent === null ? "" : formatMetricValue(percent, "%", language),
      percent: percent === null ? null : Math.min(100, Math.max(0, percent)),
      level: serviceLevel(service),
      fromOutput: true,
      count: 1,
      detail: "",
    };
  };
  const named = (pattern: RegExp) => checked.find((service) => pattern.test(service.description));

  const cpu = findMetric(checked, CPU_METRICS);
  const cpuService = named(/^CPU utili[sz]ation/i);
  if (cpu) vitals.push(fromMetric("cpu", cpu.service, cpu.metric));
  else if (cpuService) vitals.push(fromOutput("cpu", cpuService));
  else {
    const load = findMetric(checked, ["load1"]);
    if (load) vitals.push(fromMetric("cpu", load.service, load.metric));
  }

  const usedOfTotal = (metric: CheckmkMetric | undefined) =>
    metric && metric.max !== null
      ? `${formatMetricValue(metric.value, metric.unit, language)} / ${formatMetricValue(metric.max, metric.unit, language)}`
      : "";
  const memoryPercent = findMetric(checked, ["mem_used_percent"]);
  const memoryUsed = findMetric(checked, ["mem_used"]);
  const memoryService = named(/^Memory/i);
  if (memoryPercent) {
    const vital = fromMetric("memory", memoryPercent.service, memoryPercent.metric);
    const used = memoryPercent.service.metrics.find((item) => item.metricId === "mem_used");
    if (used) vital.metrics.push(used);
    vital.detail = usedOfTotal(used);
    vitals.push(vital);
  } else if (memoryUsed) {
    const vital = fromMetric("memory", memoryUsed.service, memoryUsed.metric);
    vital.detail = usedOfTotal(memoryUsed.metric);
    vitals.push(vital);
  } else if (memoryService) vitals.push(fromOutput("memory", memoryService));

  const filesystems = checked
    .map((service) => ({
      service,
      metric: service.metrics.find((item) => item.metricId === "fs_used_percent"),
    }))
    .filter((item): item is { service: CheckmkService; metric: CheckmkMetric } => !!item.metric);
  if (filesystems.length) {
    const fullest = filesystems.reduce((worst, item) => (item.metric.value > worst.metric.value ? item : worst));
    const vital = fromMetric("filesystem", fullest.service, fullest.metric, filesystems.length);
    const used = fullest.service.metrics.find((item) => item.metricId === "fs_used");
    if (used) vital.metrics.push(used);
    vital.detail = usedOfTotal(used);
    vitals.push(vital);
  } else {
    const outputs = checked.filter((service) => /^Filesystem /i.test(service.description));
    if (outputs.length) {
      const fullest = outputs.reduce((worst, service) =>
        (percentFromOutput(service.pluginOutput) ?? -1) > (percentFromOutput(worst.pluginOutput) ?? -1) ? service : worst,
      );
      vitals.push({
        ...fromOutput("filesystem", fullest),
        count: outputs.length,
      });
    }
  }

  const ioServices = checked.filter((service) =>
    service.metrics.some((item) => item.metricId === "disk_read_throughput" || item.metricId === "disk_write_throughput"),
  );
  const io = ioServices.find((service) => /summary/i.test(service.description)) ?? ioServices[0];
  if (io) {
    const read = io.metrics.find((item) => item.metricId === "disk_read_throughput");
    const write = io.metrics.find((item) => item.metricId === "disk_write_throughput");
    const utilization = io.metrics.find((item) => item.metricId === "disk_utilization");
    const metrics = [read, write, utilization].filter((item): item is CheckmkMetric => !!item);
    const text = (metric: CheckmkMetric | undefined, arrow: string) =>
      metric ? `${arrow} ${formatMetricValue(metric.value, metric.unit, language)}` : "";
    vitals.push({
      kind: "io",
      service: io,
      metrics,
      value: [text(read, "R"), text(write, "W")].filter(Boolean).join("  "),
      percent: utilization ? metricPercent(utilization) : null,
      level: serviceLevel(io),
      fromOutput: false,
      count: 1,
      detail: "",
    });
  } else {
    const ioService = named(/^Disk IO/i);
    if (ioService) vitals.push(fromOutput("io", ioService));
  }
  return vitals;
}

// ---- History

/** Checkmk's own time ranges, shortest first: 4 h, 25 h, 8 d, 35 d, 400 d. */
export const HISTORY_RANGES: readonly CheckmkHistoryRange[] = RANGES;

/** "4 h", "25 h", "8 d" in the person's language. */
export function rangeLabel(seconds: number, language: string): string {
  const hours = seconds / 3_600;
  const [value, unit] = hours < 48 ? [hours, "hour"] : [hours / 24, "day"];
  try {
    return new Intl.NumberFormat(language, {
      style: "unit",
      unit,
      unitDisplay: "narrow",
    }).format(value);
  } catch {
    return `${value} ${unit === "hour" ? "h" : "d"}`;
  }
}

/** The step between samples, as "1 min", "5 min", "30 min", "6 h". */
export function stepLabel(seconds: number, language: string): string {
  const [value, unit] =
    seconds < 60
      ? [seconds, "second"]
      : seconds < 3_600
        ? [seconds / 60, "minute"]
        : seconds < 86_400
          ? [seconds / 3_600, "hour"]
          : [seconds / 86_400, "day"];
  try {
    return new Intl.NumberFormat(language, {
      style: "unit",
      unit,
      unitDisplay: "short",
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    return `${value} ${unit}`;
  }
}

export interface HistoryStats {
  /** Samples with a value. */
  count: number;
  /** Samples Checkmk recorded nothing for. */
  missing: number;
  /** Runs of missing samples between or around recorded ones. */
  gaps: number;
  min: number | null;
  max: number | null;
  avg: number | null;
  /** The latest sample with a value. */
  last: CheckmkPoint | null;
}

export function historyStats(points: readonly CheckmkPoint[]): HistoryStats {
  let count = 0;
  let missing = 0;
  let gaps = 0;
  let sum = 0;
  let min: number | null = null;
  let max: number | null = null;
  let last: CheckmkPoint | null = null;
  let inGap = false;
  for (const point of points) {
    if (point.v === null) {
      missing += 1;
      if (!inGap) gaps += 1;
      inGap = true;
      continue;
    }
    inGap = false;
    count += 1;
    sum += point.v;
    min = min === null ? point.v : Math.min(min, point.v);
    max = max === null ? point.v : Math.max(max, point.v);
    last = point;
  }
  return {
    count,
    missing,
    gaps: count ? gaps : 0,
    min,
    max,
    avg: count ? sum / count : null,
    last,
  };
}

/** The runs of recorded samples; a missing sample ends a run, so a gap stays a gap. */
export function historyRuns(points: readonly CheckmkPoint[]): { t: number; v: number }[][] {
  const runs: { t: number; v: number }[][] = [];
  let run: { t: number; v: number }[] = [];
  for (const point of points) {
    if (point.v === null) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push({ t: point.t, v: point.v });
  }
  if (run.length) runs.push(run);
  return runs;
}

/**
 * The value range a chart shows: from 0 (or below, for negative values) to
 * the largest sample, a percentage to 100 at least, and room for a level
 * line when one is close.
 */
export function chartBounds(stats: HistoryStats, unit: string, levels: readonly (number | null)[] = []): { low: number; high: number } {
  const values = [stats.min, stats.max, ...levels].filter((value): value is number => value !== null && Number.isFinite(value));
  const low = Math.min(0, ...values);
  let high = Math.max(...values, unit === "%" ? 100 : 0);
  if (unit === "%" && (stats.max ?? 0) <= 100) high = Math.min(high, 100);
  if (high === low) high = low + 1;
  return { low, high };
}

/** A time on the axis: the hour for a day or less, the date beyond. */
export function axisTime(seconds: number, rangeSeconds: number, language: string): string {
  const options: Intl.DateTimeFormatOptions =
    rangeSeconds <= 90_000
      ? { hour: "2-digit", minute: "2-digit" }
      : rangeSeconds <= 3_024_000
        ? { month: "short", day: "numeric" }
        : { year: "numeric", month: "short" };
  return new Date(seconds * 1000).toLocaleString(language, options);
}

/** A sample's full time; with the year when the range reaches back further than a month. */
export function pointTime(seconds: number, language: string, rangeSeconds = 0): string {
  return new Date(seconds * 1000).toLocaleString(language, {
    ...(rangeSeconds > 3_024_000 ? { year: "numeric" } : {}),
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
