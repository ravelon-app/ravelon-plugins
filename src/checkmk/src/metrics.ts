/**
 * Checkmk metrics: how a service's performance data maps onto Checkmk's own
 * metric names and units, and reading a metric's history. A port of
 * ravelon-app's `src-tauri/src/checkmk_metrics.rs`.
 *
 * Checks often send performance data without a unit or in another scale or
 * name than Checkmk stores and graphs (`df` sends MiB, the graph is in
 * bytes; `kernel_util` sends `wait`, Checkmk calls it `io_wait`).
 * `canonicalize` applies the translations of Checkmk 2.4 and 2.5's
 * graphing for CPU, memory, filesystem, disk IO, network and ping checks,
 * so a current value and its history read in the same unit.
 */
import { CheckmkError, type CheckmkMetric, type CheckmkSeries } from "./types";

/** Checkmk's own time ranges: 4 hours, 25 hours, 8 days, 35 days and 400 days. */
export const HISTORY_RANGES = [4 * 3_600, 25 * 3_600, 8 * 86_400, 35 * 86_400, 400 * 86_400] as const;
const MAX_SERIES = 8;
const MAX_POINTS = 10_000;
const MAX_SERVICE_LEN = 512;
const MIB = 1_048_576;

type Rule = { rename?: string; scale?: number };

interface Translation {
  checks: string[];
  /** A performance data label, or `*suffix` for every label that ends so. */
  rules: [string, Rule][];
}

const TRANSLATIONS: Translation[] = [
  {
    checks: [
      "df",
      "db2_logsizes",
      "esx_vsphere_datastores",
      "netapp_ontap_aggr",
      "vms_df",
      "vms_diskstat_df",
      "disk",
      "df_netapp",
      "df_netapp32",
      "zfsget",
      "hr_fs",
      "oracle_asm_diskgroup",
      "esx_vsphere_counters_ramdisk",
      "emc_datadomain_fs",
      "emc_isilon_quota",
      "emc_isilon_ifs",
      "zpool",
      "sap_hana_diskusage",
      "ceph_df",
      "kube_pvc",
      "lvm_vgs",
      "df_netscaler",
      "ucd_disk",
      "hp_msa_volume_df",
      "netapp_ontap_luns",
      "netapp_ontap_qtree_quota",
      "prism_host_usage",
      "prism_containers",
      "prism_storage_pools",
    ],
    rules: [
      ["fs_used", { scale: MIB }],
      ["fs_size", { scale: MIB }],
      ["fs_free", { scale: MIB }],
      ["reserved", { scale: MIB }],
      ["uncommitted", { scale: MIB }],
      ["overprovisioned", { scale: MIB }],
      ["trend_hoursleft", { scale: 3_600 }],
    ],
  },
  {
    checks: ["kernel_util", "statgrab_cpu", "lxc_container_cpu", "emc_ecs_cpu_util"],
    rules: [
      ["wait", { rename: "io_wait" }],
      ["steal", { rename: "cpu_util_steal" }],
      ["guest", { rename: "cpu_util_guest" }],
    ],
  },
  {
    checks: ["winperf_processor_util"],
    rules: [
      ["util", { rename: "util_numcpu_as_max" }],
      ["avg", { rename: "util_average" }],
    ],
  },
  { checks: ["hr_cpu"], rules: [["avg", { rename: "util_average" }]] },
  {
    checks: ["mem_win"],
    rules: [
      ["mem_total", { scale: MIB }],
      ["memory", { rename: "mem_used", scale: MIB }],
      ["memory_avg", { rename: "mem_used_avg", scale: MIB }],
      ["pagefile", { rename: "pagefile_used", scale: MIB }],
      ["pagefile_avg", { rename: "pagefile_used_avg", scale: MIB }],
      ["pagefile_total", { scale: MIB }],
    ],
  },
  {
    checks: ["hr_mem", "mem_used", "statgrab_mem", "solaris_mem", "aix_memory"],
    rules: [
      ["ramused", { rename: "mem_used", scale: MIB }],
      ["swapused", { rename: "swap_used", scale: MIB }],
      ["memused", { rename: "mem_lnx_total_used", scale: MIB }],
      ["memusedavg", { rename: "mem_used_avg", scale: MIB }],
    ],
  },
  {
    checks: ["diskstat", "aix_diskiod"],
    rules: [
      ["disk_utilization", { scale: 100 }],
      ["read", { rename: "disk_read_throughput" }],
      ["write", { rename: "disk_write_throughput" }],
    ],
  },
  {
    checks: [
      "diskstat_io",
      "diskstat_io_director",
      "diskstat_io_volumes",
      "winperf_phydisk",
      "esx_vsphere_counters_diskio",
      "aws_ebs",
      "aws_ec2_disk_io",
      "aws_rds_disk_io",
    ],
    rules: [["disk_utilization", { scale: 100 }]],
  },
  {
    checks: [
      "if",
      "if64",
      "if64adm",
      "if_lancom",
      "lnx_if",
      "winperf_if",
      "if_brocade",
      "if_fortigate",
      "hpux_if",
      "esx_vsphere_counters_if",
      "cadvisor_if",
    ],
    rules: [
      ["in", { rename: "if_in_bps", scale: 8 }],
      ["out", { rename: "if_out_bps", scale: 8 }],
      ["inerr", { rename: "if_in_errors" }],
      ["outerr", { rename: "if_out_errors" }],
      ["indisc", { rename: "if_in_discards" }],
      ["outdisc", { rename: "if_out_discards" }],
    ],
  },
  {
    checks: ["icmp", "ping"],
    rules: [
      ["*rta", { scale: 0.001 }],
      ["*rtmax", { scale: 0.001 }],
      ["*rtmin", { scale: 0.001 }],
    ],
  },
  {
    checks: ["ntp_time"],
    rules: [
      ["offset", { rename: "time_offset", scale: 0.001 }],
      ["jitter", { scale: 0.001 }],
    ],
  },
  { checks: ["chrony"], rules: [["offset", { rename: "time_offset", scale: 0.001 }]] },
  { checks: ["systemtime"], rules: [["offset", { rename: "time_offset" }]] },
];

/** The check a `check_command` names: `check_mk-df` → `df`, `check_mk_active-icmp!-w 200` → `icmp`, `check-mk-ping` → `ping`. */
export function checkName(checkCommand: string): string {
  const command = checkCommand.split("!")[0] ?? "";
  if (command.startsWith("check_mk_active-")) return command.slice("check_mk_active-".length);
  if (command.startsWith("check_mk-")) return command.slice("check_mk-".length);
  if (command.startsWith("check-mk-") && command.endsWith("ping")) return "ping";
  return command;
}

const PERCENT = new Set([
  "util",
  "user",
  "system",
  "io_wait",
  "cpu_util_steal",
  "cpu_util_guest",
  "util_average",
  "util_numcpu_as_max",
  "cpu_percent",
  "mem_used_percent",
  "swap_used_percent",
  "fs_used_percent",
  "disk_utilization",
  "pl",
  "if_in_util",
  "if_out_util",
  "inodes_used_percent",
]);
const BYTES = new Set([
  "mem_used",
  "mem_total",
  "mem_free",
  "mem_available",
  "mem_used_avg",
  "swap_used",
  "swap_total",
  "swap_free",
  "fs_used",
  "fs_size",
  "fs_free",
  "reserved",
  "uncommitted",
  "overprovisioned",
  "pagefile_used",
  "pagefile_total",
  "pagefile_used_avg",
  "caches",
]);
const BYTES_PER_SECOND = new Set(["disk_read_throughput", "disk_write_throughput", "if_in_octets", "if_out_octets"]);
const BITS_PER_SECOND = new Set(["if_in_bps", "if_out_bps"]);
const PER_SECOND = new Set(["disk_read_ios", "disk_write_ios", "disk_ios", "if_in_pkts", "if_out_pkts"]);
const SECONDS = new Set([
  "rta",
  "rtmin",
  "rtmax",
  "uptime",
  "disk_average_read_wait",
  "disk_average_write_wait",
  "disk_latency",
  "time_offset",
  "jitter",
  "response_time",
  "execution_time",
  "trend_hoursleft",
]);
const COUNTS = new Set(["load1", "load5", "load15", "threads", "processes"]);

/** Checkmk's unit of a metric it knows, as its graphs show it. */
export function knownUnit(metricId: string): string | null {
  if (PERCENT.has(metricId)) return "%";
  if (BYTES.has(metricId)) return "B";
  if (BYTES_PER_SECOND.has(metricId)) return "B/s";
  if (BITS_PER_SECOND.has(metricId)) return "bit/s";
  if (PER_SECOND.has(metricId)) return "1/s";
  if (SECONDS.has(metricId)) return "s";
  if (COUNTS.has(metricId)) return "";
  if (metricId.startsWith("mem_lnx_")) return "B";
  return null;
}

/** Checkmk accepts metric names like `^\w[_\-\w\d\.]*$`, ASCII only. */
export function validMetricId(id: string): boolean {
  return id.length <= 200 && /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(id);
}

function ruleFor(check: string, label: string): Rule | null {
  for (const translation of TRANSLATIONS) {
    if (!translation.checks.includes(check)) continue;
    for (const [pattern, rule] of translation.rules) {
      if (pattern.startsWith("*") ? label.endsWith(pattern.slice(1)) : label === pattern) return rule;
    }
  }
  return null;
}

/** Rust's `f64::to_string`: no exponent, the shortest form. */
function numberText(value: number): string {
  if (Number.isInteger(value) && Math.abs(value) < 1e21) return String(value);
  const text = String(value);
  if (!/e/i.test(text)) return text;
  return value.toFixed(20).replace(/0+$/, "").replace(/\.$/, "");
}

/** A Nagios range scaled by `factor`; open ends (`~`, empty) and `@` stay as they are. */
export function scaleRange(range: string, factor: number): string | null {
  const [prefix, bounds] = range.startsWith("@") ? ["@", range.slice(1)] : ["", range];
  const scale = (text: string) => {
    if (text === "" || text === "~") return text;
    const value = Number(text);
    if (text.trim() === "" || !Number.isFinite(value)) return null;
    const scaled = value * factor;
    return Number.isFinite(scaled) ? numberText(scaled) : null;
  };
  const colon = bounds.indexOf(":");
  if (colon >= 0) {
    const low = scale(bounds.slice(0, colon));
    const high = scale(bounds.slice(colon + 1));
    return low === null || high === null ? null : `${prefix}${low}:${high}`;
  }
  const single = scale(bounds);
  return single === null ? null : `${prefix}${single}`;
}

/**
 * Gives each metric its Checkmk name (`metricId`) and the value in
 * Checkmk's unit. Thresholds scale with the value; a Nagios range keeps
 * its open ends and inclusion semantics.
 */
export function canonicalize(checkCommand: string, metrics: CheckmkMetric[]): void {
  const check = checkName(checkCommand);
  for (const metric of metrics) {
    const rule = ruleFor(check, metric.name);
    const id = rule?.rename ?? metric.name;
    const factor = rule?.scale;
    if (factor !== undefined) {
      const scale = (value: number | null) => (value === null ? null : value * factor);
      metric.value *= factor;
      metric.warn = scale(metric.warn);
      metric.crit = scale(metric.crit);
      metric.min = scale(metric.min);
      metric.max = scale(metric.max);
      metric.warnRange = metric.warnRange === null ? null : scaleRange(metric.warnRange, factor);
      metric.critRange = metric.critRange === null ? null : scaleRange(metric.critRange, factor);
      // The performance data's unit no longer applies.
      metric.unit = knownUnit(id) ?? "";
    } else if (!metric.unit) {
      metric.unit = knownUnit(id) ?? "";
    }
    metric.metricId = validMetricId(id) ? id : null;
  }
}

function timeField(value: unknown): number | null {
  let seconds: number | null = null;
  if (typeof value === "number") seconds = value;
  else if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
      const parsed = Date.parse(value);
      seconds = Number.isNaN(parsed) ? null : parsed / 1000;
    } else if (value.trim() !== "" && Number.isFinite(Number(value))) seconds = Number(value);
  }
  if (seconds === null || !Number.isFinite(seconds) || !Number.isInteger(seconds) || seconds < 0 || seconds > 253_402_300_799) return null;
  return seconds;
}

/** The samples of a "Get metrics" answer, timestamped from its start and step. */
export function parseHistory(body: unknown): { start: number; end: number; step: number; series: CheckmkSeries[]; truncated: boolean } {
  const unreadable = () => new CheckmkError("backend.theCheckmkSiteSentAn");
  const raw = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const range = (raw.time_range && typeof raw.time_range === "object" ? raw.time_range : {}) as Record<string, unknown>;
  const start = timeField(range.start);
  const end = timeField(range.end);
  const step = typeof raw.step === "number" && Number.isInteger(raw.step) && raw.step >= 1 && raw.step <= 34_560_000 ? raw.step : null;
  if (start === null || end === null || step === null || end < start) throw unreadable();
  if (!Array.isArray(raw.metrics)) throw unreadable();
  let truncated = raw.metrics.length > MAX_SERIES;
  const series = raw.metrics.slice(0, MAX_SERIES).map((curve) => {
    const item = (curve && typeof curve === "object" ? curve : {}) as Record<string, unknown>;
    const samples = Array.isArray(item.data_points) ? item.data_points : [];
    if (samples.length > MAX_POINTS) truncated = true;
    return {
      title: typeof item.title === "string" ? [...item.title].slice(0, 200).join("") : "",
      // Checkmk timestamps each RRD sample at the end of its interval.
      points: samples.slice(0, MAX_POINTS).map((sample, index) => ({
        t: start + step * (index + 1),
        v: typeof sample === "number" && Number.isFinite(sample) ? sample : null,
      })),
    };
  });
  return { start, end, step, series, truncated };
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: checking for control characters is the point
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/** The reduction to ask for, or the problem with the request. */
export function checkHistoryRequest(request: {
  hostName: string;
  serviceDescription: string;
  metricId: string;
  rangeSeconds: number;
  reduce?: string;
}): "average" | "min" | "max" {
  const host = request.hostName;
  if (!host || [...host].length > 255 || CONTROL.test(host)) throw new CheckmkError("backend.enterACheckmkHostName");
  const service = request.serviceDescription;
  if (!service || [...service].length > MAX_SERVICE_LEN || CONTROL.test(service)) throw new CheckmkError("backend.chooseACheckmkService");
  if (!validMetricId(request.metricId)) throw new CheckmkError("backend.checkmkKeepsNoHistoryFor");
  if (!(HISTORY_RANGES as readonly number[]).includes(request.rangeSeconds)) throw new CheckmkError("backend.chooseATimeRange");
  if (request.reduce === undefined || request.reduce === "average") return "average";
  if (request.reduce === "min" || request.reduce === "max") return request.reduce;
  throw new CheckmkError("backend.chooseATimeRange");
}

/** `2025-11-24T16:00:00+00:00`, as Rust's `to_rfc3339_opts(Secs, false)`. */
export function rfc3339(seconds: number): string {
  return new Date(seconds * 1000).toISOString().replace(/\.\d{3}Z$/, "+00:00");
}
