// Ported from ravelon-app's checkmk_tests.rs (metrics) and src/lib/checkmk.test.ts.
import { describe, expect, it } from "vitest";
import { canonicalize } from "../src/metrics";
import {
  chartBounds,
  formatMetricValue,
  historyRuns,
  historyStats,
  hostVitals,
  metricLevel,
  metricPercent,
  savedHostFor,
  visibleHosts,
} from "../src/present";
import { parsePerfData } from "../src/site";
import type { CheckmkHostRow, CheckmkService } from "../src/types";

const perf = (checkCommand: string, raw: string) => {
  const list = parsePerfData(raw);
  canonicalize(checkCommand, list);
  return list;
};

describe("canonicalize", () => {
  it("gives metrics Checkmk's names and units when the check sends none", () => {
    const cpu = perf("check_mk-kernel_util", "user=3.1;;;; system=1.2;;;; wait=0.4;;;; util=4.7;80;90;0;100");
    expect(cpu[2].metricId).toBe("io_wait");
    expect(cpu[3].metricId).toBe("util");
    expect(cpu.every((metric) => metric.unit === "%")).toBe(true);
    expect(cpu[3].crit).toBe(90);

    const memory = perf("check_mk-mem_linux", "mem_used=4120000000;;;0;8240000000 mem_used_percent=50;80;90;0;");
    expect(memory[0].unit).toBe("B");
    expect(memory[1].unit).toBe("%");

    const fs = perf("check_mk-df", "fs_used=1024;2048;3072;0;4096 fs_free=10;@~:20;30:;;");
    expect(fs[0].value).toBe(1024 * 1_048_576);
    expect(fs[0].warn).toBe(2048 * 1_048_576);
    expect(fs[0].max).toBe(4096 * 1_048_576);
    expect(fs[0].unit).toBe("B");
    expect(fs[1].warnRange).toBe("@~:20971520");
    expect(fs[1].critRange).toBe("31457280:");

    const io = perf("check_mk-diskstat_io", "disk_utilization=0.25;;;; disk_read_throughput=5242880;;;; disk_write_throughput=1024;;;;");
    expect(io[0].value).toBe(25);
    expect(io[0].unit).toBe("%");
    expect(io[1].unit).toBe("B/s");

    const net = perf("check_mk-if64", "in=1000;;;0;125000000 out=500;;;;");
    expect(net[0].metricId).toBe("if_in_bps");
    expect(net[0].value).toBe(8000);
    expect(net[0].unit).toBe("bit/s");

    const ping = perf("check_mk_active-icmp!-w 200,80%", "rta=0.5ms;200;500;0; pl=0%;80;100;;");
    expect(ping[0].value).toBe(0.0005);
    expect(ping[0].unit).toBe("s");
    expect(ping[1].unit).toBe("%");

    expect(perf("check_mk-winperf_processor_util", "util=7;;;0;100")[0].metricId).toBe("util_numcpu_as_max");

    const other = perf("check_mk-postgres_connections", "connections=37;160;190;0;200 'a b'=1s");
    expect(other[0].metricId).toBe("connections");
    expect(other[0].unit).toBe("");
    expect(other[1].metricId).toBeNull();
    expect(other[1].unit).toBe("s");
  });
});

const service = (description: string, raw: string, checkCommand: string, extra: Partial<CheckmkService> = {}): CheckmkService => ({
  description,
  state: 0,
  hasBeenChecked: true,
  pluginOutput: "",
  lastCheck: 0,
  acknowledged: false,
  inDowntime: false,
  metrics: perf(checkCommand, raw),
  ...extra,
});

describe("presentation", () => {
  it("reads levels, ranges and percentages", () => {
    const [util] = perf("check_mk-kernel_util", "util=85;80;90;0;100");
    expect(metricPercent(util)).toBe(85);
    expect(metricLevel(util)).toBe("warn");
    const [ranged] = parsePerfData("temp=45;~:30;@10:40");
    expect(metricLevel(ranged)).toBe("warn");
    expect(formatMetricValue(1_610_612_736, "B", "en")).toBe("1.5 GiB");
    expect(formatMetricValue(8000, "bit/s", "en")).toBe("8 kbit/s");
    expect(formatMetricValue(0.0005, "s", "en")).toBe("0.5 ms");
    expect(formatMetricValue(90_061, "s", "en")).toBe("1d 1h");
  });

  it("leads a host with its current values", () => {
    const vitals = hostVitals(
      [
        service("CPU utilization", "util=23.4;80;90;0;100", "check_mk-kernel_util"),
        service("Memory", "mem_used=10511138816;;;0;17179869184 mem_used_percent=61.2;80;90;0;", "check_mk-mem_linux"),
        service("Filesystem /", "fs_used=49766.4;81920;92160;0;102400 fs_used_percent=48.6;80;90;0;100", "check_mk-df"),
        service("Filesystem /var", "fs_used_percent=71;80;90;0;100", "check_mk-df"),
        service("Disk IO SUMMARY", "disk_utilization=0.12;;;; disk_read_throughput=5242880;;;;", "check_mk-diskstat_io"),
      ],
      "en",
    );
    expect(vitals.map((vital) => vital.kind)).toEqual(["cpu", "memory", "filesystem", "io"]);
    expect(vitals[2]).toMatchObject({ count: 2, percent: 71 });
    expect(vitals[1].detail).toBe("9.8 GiB / 16 GiB");
    expect(vitals[3].percent).toBe(12);
  });

  it("finds the saved SSH host a Checkmk host stands for", () => {
    const saved = [
      { id: "1", name: "Database", hostname: "db01.example.com", group: "" },
      { id: "2", name: "web01", hostname: "192.0.2.1", group: "" },
    ];
    expect(savedHostFor({ name: "db01.example.com", alias: "", address: "10.0.0.5" }, saved)?.id).toBe("1");
    expect(savedHostFor({ name: "WEB01", alias: "", address: "10.0.0.6" }, saved)?.id).toBe("2");
    expect(savedHostFor({ name: "mail", alias: "", address: "" }, saved)).toBeUndefined();
  });

  it("shows problem hosts worst first", () => {
    const row = (name: string, state: number, crit = 0, warn = 0): CheckmkHostRow => ({
      name,
      alias: "",
      address: "",
      state,
      hasBeenChecked: true,
      pluginOutput: "",
      lastCheck: 0,
      acknowledged: false,
      inDowntime: false,
      counts: { ok: 1, warn, crit, unknown: 0, pending: 0 },
    });
    const rows = [row("a", 0, 0, 1), row("b", 0), row("c", 1), row("d", 0, 2)];
    expect(visibleHosts(rows, "problems", "").map((host) => host.name)).toEqual(["c", "d", "a"]);
    expect(visibleHosts(rows, "all", "b").map((host) => host.name)).toEqual(["b"]);
  });

  it("keeps gaps in a history and bounds its chart", () => {
    const points = [
      { t: 1, v: 10 },
      { t: 2, v: null },
      { t: 3, v: 30 },
      { t: 4, v: 20 },
    ];
    expect(historyRuns(points)).toEqual([
      [{ t: 1, v: 10 }],
      [
        { t: 3, v: 30 },
        { t: 4, v: 20 },
      ],
    ]);
    const stats = historyStats(points);
    expect(stats).toMatchObject({ count: 3, missing: 1, gaps: 1, min: 10, max: 30, avg: 20, last: { t: 4, v: 20 } });
    expect(chartBounds(stats, "%")).toEqual({ low: 0, high: 100 });
    expect(chartBounds(stats, "", [45])).toEqual({ low: 0, high: 45 });
  });
});
