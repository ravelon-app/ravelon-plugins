/**
 * A fake Checkmk site for `npm run dev`: REST API `1.0` only (so the `v1`
 * fallback runs), four hosts with CPU, memory, filesystem, disk IO and
 * interface services, and metric history with a gap. Never part of a
 * built plugin.
 */
import type { MockRoute } from "@ravelon/plugin-sdk/mock";

const HOSTS = [
  { name: "web01", alias: "Web 01", address: "10.0.0.11", state: 0, crit: 0, warn: 1 },
  { name: "db01", alias: "Database", address: "10.0.0.21", state: 0, crit: 1, warn: 0 },
  { name: "backup01", alias: "Backup", address: "10.0.0.31", state: 1, crit: 0, warn: 0 },
  { name: "edge-router", alias: "Edge", address: "10.0.0.1", state: 0, crit: 0, warn: 0 },
];

function services(host: string) {
  const busy = host === "db01" ? 96 : 23.4;
  return [
    {
      description: "CPU utilization",
      check_command: "check_mk-kernel_util",
      state: busy > 90 ? 2 : 0,
      plugin_output: `Total CPU: ${busy}%`,
      perf_data: `user=${busy - 4};;;; system=3.1;;;; wait=0.9;;;; util=${busy};80;90;0;100`,
    },
    {
      description: "Memory",
      check_command: "check_mk-mem_linux",
      state: host === "web01" ? 1 : 0,
      plugin_output: "RAM: 61.2% - 9.79 GB of 16.0 GB",
      perf_data: "mem_used=10511138816;;;0;17179869184 mem_used_percent=61.2;80;90;0;",
    },
    {
      description: "Filesystem /",
      check_command: "check_mk-df",
      state: 0,
      plugin_output: "Used: 48.6% - 48.6 GiB of 100 GiB",
      perf_data: "fs_used=49766.4;81920;92160;0;102400 fs_used_percent=48.6;80;90;0;100 fs_size=102400;;;;",
    },
    {
      description: "Filesystem /var",
      check_command: "check_mk-df",
      state: 0,
      plugin_output: "Used: 71% - 14.2 GiB of 20 GiB",
      perf_data: "fs_used=14540.8;16384;18432;0;20480 fs_used_percent=71;80;90;0;100",
    },
    {
      description: "Disk IO SUMMARY",
      check_command: "check_mk-diskstat_io",
      state: 0,
      plugin_output: "Read: 5.0 MiB/s, Write: 1.2 MiB/s",
      perf_data: "disk_utilization=0.12;;;; disk_read_throughput=5242880;;;; disk_write_throughput=1258291;;;;",
    },
    {
      description: "Interface eth0",
      check_command: "check_mk-if64",
      state: 0,
      plugin_output: "[eth0] (up) speed 1 Gbit/s",
      perf_data: "in=125000;;;0;125000000 out=62500;;;0;125000000",
    },
    {
      description: "PING",
      check_command: "check-mk-ping",
      state: 0,
      plugin_output: "OK - rta 0.5ms, lost 0%",
      perf_data: "rta=0.5ms;200;500;0; pl=0%;80;100;;",
    },
    { description: "NTP Time", check_command: "check_mk-chrony", state: 0, has_been_checked: 0, plugin_output: "", perf_data: "" },
  ].map((service) => ({
    has_been_checked: 1,
    acknowledged: 0,
    scheduled_downtime_depth: 0,
    last_check: Math.floor(Date.now() / 1000) - 42,
    host_name: host,
    ...service,
  }));
}

const filterOf = (url: URL, key: string) => {
  const query = url.searchParams.get("query");
  if (!query) return null;
  const parsed = JSON.parse(query) as { left: string; right: string };
  return parsed.left === key ? parsed.right : null;
};

export function mockRoutes(): MockRoute[] {
  return [
    // Checkmk 2.4: no `v1`.
    { match: /^\/[^/]+\/check_mk\/api\/v1\//, respond: () => ({ status: 404 }) },
    {
      match: /\/check_mk\/api\/1\.0\/version$/,
      respond: () => ({ body: { site: "prod", edition: "cre", versions: { checkmk: "2.4.0p2" } } }),
    },
    {
      match: /\/check_mk\/api\/1\.0\/domain-types\/host\/collections\/all/,
      respond: ({ url }) => {
        const name = filterOf(url, "name");
        return {
          body: {
            value: HOSTS.filter((host) => !name || host.name === name).map((host) => ({
              extensions: {
                name: host.name,
                alias: host.alias,
                address: host.address,
                state: host.state,
                has_been_checked: 1,
                plugin_output: host.state ? "CRIT - Host unreachable" : "OK - 10.0.0.1 rta 0.5ms",
                last_check: Math.floor(Date.now() / 1000) - 30,
                acknowledged: 0,
                scheduled_downtime_depth: host.name === "backup01" ? 1 : 0,
                num_services_ok: 6 - host.crit - host.warn,
                num_services_warn: host.warn,
                num_services_crit: host.crit,
                num_services_unknown: 0,
                num_services_pending: 1,
              },
            })),
          },
        };
      },
    },
    {
      match: /\/check_mk\/api\/1\.0\/domain-types\/service\/collections\/all/,
      respond: ({ url }) => ({ body: { value: services(filterOf(url, "host_name") ?? "web01").map((extensions) => ({ extensions })) } }),
    },
    {
      method: "POST",
      match: /\/check_mk\/api\/1\.0\/domain-types\/metric\/actions\/get\/invoke$/,
      respond: ({ body }) => {
        const request = JSON.parse(body ?? "{}") as { time_range: { start: string; end: string }; metric_id: string };
        const start = Math.floor(Date.parse(request.time_range.start) / 1000);
        const end = Math.floor(Date.parse(request.time_range.end) / 1000);
        const count = 120;
        const step = Math.max(60, Math.round((end - start) / count));
        const base = request.metric_id.includes("percent") || request.metric_id === "util" ? 40 : 1_000_000;
        return {
          body: {
            time_range: { start: request.time_range.start, end: request.time_range.end },
            step,
            metrics: [
              {
                title: request.metric_id,
                data_points: Array.from({ length: count }, (_, index) =>
                  index > 60 && index < 68
                    ? null
                    : Math.round((base + Math.sin(index / 8) * base * 0.4 + Math.random() * base * 0.1) * 100) / 100,
                ),
              },
            ],
          },
        };
      },
    },
  ];
}

export const mockHosts = [
  { id: "h1", name: "web01", hostname: "10.0.0.11", group: "Production" },
  { id: "h2", name: "Database", hostname: "db01.example.com", group: "Production" },
];

/** First run of `npm run dev`: one site with a stored secret. */
export function seedMockSites() {
  const prefix = "ravelon-mock:app.ravelon.checkmk:";
  try {
    if (localStorage.getItem(`${prefix}store:sites`)) return;
    const site = { id: "prod", name: "Production", url: "https://monitoring.example.com/prod", username: "automation" };
    localStorage.setItem(`${prefix}store:sites`, JSON.stringify([site.id]));
    localStorage.setItem(`${prefix}store:site.${site.id}`, JSON.stringify(site));
    localStorage.setItem(
      `${prefix}secrets`,
      JSON.stringify({ [`site.${site.id}`]: { origin: "https://monitoring.example.com", value: "mock-secret" } }),
    );
    localStorage.setItem(`${prefix}origins`, JSON.stringify(["https://monitoring.example.com"]));
  } catch {
    // Storage blocked: start empty.
  }
}
