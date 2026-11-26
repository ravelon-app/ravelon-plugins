// Ported from ravelon-app's src-tauri/src/checkmk_tests.rs.
import type { FetchInit, FetchResult } from "@ravelon/plugin-sdk";
import { describe, expect, it } from "vitest";
import { checkName, parseHistory, validMetricId } from "../src/metrics";
import { normalizeSiteUrl, parseHostRows, parsePerfData, parseServices, Site, webUrl } from "../src/site";
import { checkDraft, sameCredentialScope } from "../src/store";
import { CheckmkError } from "../src/types";

const problem = (work: () => unknown) => {
  try {
    work();
    return null;
  } catch (error) {
    return error instanceof CheckmkError ? error.problem : String(error);
  }
};

describe("site URLs", () => {
  it("are normalized and must be https off this computer", () => {
    expect(normalizeSiteUrl(" https://mon.example.com/prod/ ")).toBe("https://mon.example.com/prod");
    expect(normalizeSiteUrl("https://mon.example.com/prod/check_mk/index.py?start_url=x#y")).toBe("https://mon.example.com/prod");
    expect(normalizeSiteUrl("https://mon.example.com:8443/a/b/check_mk/api/1.0")).toBe("https://mon.example.com:8443/a/b");
    expect(normalizeSiteUrl("http://localhost:8080/cmk")).toBe("http://localhost:8080/cmk");
    expect(normalizeSiteUrl("http://127.0.0.1:5000/cmk/check_mk/")).toBe("http://127.0.0.1:5000/cmk");
    for (const bad of [
      "",
      "mon.example.com/prod",
      "http://mon.example.com/prod",
      "http://localhost.example.com/prod",
      "ftp://mon.example.com/prod",
      "https://user:pass@mon.example.com/prod",
      "https://user@mon.example.com/prod",
    ]) {
      expect(
        problem(() => normalizeSiteUrl(bad)),
        bad,
      ).not.toBeNull();
    }
  });

  it("checks a site before anything is saved", () => {
    expect(checkDraft({ id: "", name: " Prod ", url: "https://mon.example.com/prod/", username: "automation" })).toEqual({
      id: "",
      name: "Prod",
      url: "https://mon.example.com/prod",
      username: "automation",
    });
    expect(problem(() => checkDraft({ id: "", name: "", url: "https://mon.example.com/prod", username: "automation" }))).toBe(
      "backend.checkmkSiteNameMustBe",
    );
    expect(problem(() => checkDraft({ id: "", name: "x", url: "https://mon.example.com/prod", username: "auto mation" }))).toBe(
      "backend.enterTheCheckmkAutomationUser",
    );
    // The saved secret goes with the origin and the user it was given for.
    const saved = { id: "a", name: "Prod", url: "https://mon.example.com/prod", username: "automation" };
    expect(sameCredentialScope(saved, { ...saved, name: "Renamed", url: "https://mon.example.com/other" })).toBe(true);
    expect(sameCredentialScope(saved, { ...saved, url: "https://evil.example.com/prod" })).toBe(false);
    expect(sameCredentialScope(saved, { ...saved, username: "other" })).toBe(false);
    expect(sameCredentialScope(undefined, saved)).toBe(false);
  });
});

describe("performance data", () => {
  it("is parsed with units and thresholds", () => {
    const metrics = parsePerfData(
      "'fs used'=12.5GB;80;90;0;100 load1=0.42;;;0; rta=0.123ms;200.000;500.000;0; 'it''s'=3 bad usage=U;1;2 temp=-4.5C;~:30;@10:40 count=17 events=2events",
    );
    expect(metrics.map((metric) => metric.name)).toEqual(["fs used", "load1", "rta", "it's", "temp", "count", "events"]);
    expect(metrics[0]).toMatchObject({ value: 12.5, unit: "GB", warn: 80, crit: 90, min: 0, max: 100 });
    expect(metrics[1].warn).toBeNull();
    expect(metrics[2].unit).toBe("ms");
    expect(metrics[4]).toMatchObject({ value: -4.5, warnRange: "~:30", critRange: "@10:40" });
    expect(metrics[5].unit).toBe("");
    expect(metrics[6]).toMatchObject({ value: 2, unit: "events" });
    expect(parsePerfData("")).toEqual([]);
  });
});

describe("hosts and services", () => {
  it("come worst first with counts", () => {
    const { services, counts, truncated } = parseServices({
      value: [
        { extensions: { description: "CPU load", state: 0, has_been_checked: 1, perf_data: "load1=0.5;4;8;0;" } },
        { extensions: { description: "Filesystem /", state: 2, has_been_checked: 1, plugin_output: "93% used", acknowledged: 1 } },
        { extensions: { description: "NTP", state: 0, has_been_checked: 0 } },
        { extensions: { description: "Memory", state: 1, has_been_checked: 1, scheduled_downtime_depth: 1 } },
        { extensions: { description: "Agent", state: 3, has_been_checked: 1 } },
        { extensions: { description: "", state: 0 } },
      ],
    });
    expect(services.map((service) => service.description)).toEqual(["Filesystem /", "Agent", "Memory", "NTP", "CPU load"]);
    expect(counts).toEqual({ ok: 1, warn: 1, crit: 1, unknown: 1, pending: 1 });
    expect(truncated).toBe(false);
    expect(services[0].acknowledged).toBe(true);
    expect(services[2].inDowntime).toBe(true);
    expect(services[4].metrics[0].crit).toBe(8);
    expect(problem(() => parseServices({ nothing: [] }))).toBe("backend.theCheckmkSiteSentAn");
  });

  it("list hosts sorted with service counts", () => {
    const { hosts, truncated } = parseHostRows({
      value: [
        { extensions: { name: "web02", state: 1, has_been_checked: 1, num_services_crit: 3 } },
        { extensions: { name: "", state: 0 } },
        { extensions: { name: "DB01", address: "10.0.0.5", state: 0, num_services_ok: 12, num_services_pending: "1" } },
      ],
    });
    expect(truncated).toBe(false);
    expect(hosts.map((host) => host.name)).toEqual(["DB01", "web02"]);
    expect(hosts[0].counts.ok).toBe(12);
    expect(hosts[0].counts.pending).toBe(1);
    expect(hosts[1].counts.crit).toBe(3);
    expect(hosts[1].state).toBe(1);
  });

  it("link to a host with its name escaped", () => {
    expect(webUrl("https://a.example/prod", "web 01&x")).toBe("https://a.example/prod/check_mk/view.py?view_name=host&host=web+01%26x");
  });
});

/** A site on API `1.0` only, answering like Checkmk 2.4. */
function oldSite(status = 200) {
  const seen: { url: URL; init: FetchInit }[] = [];
  const fetcher = async (raw: string, init: FetchInit): Promise<FetchResult> => {
    const url = new URL(raw);
    seen.push({ url, init });
    if (url.pathname.includes("/api/v1/")) return { status: 404, headers: {}, body: "" };
    if (status !== 200) return { status, headers: {}, body: "" };
    if (url.pathname.endsWith("/version"))
      return { status: 200, headers: {}, body: JSON.stringify({ versions: { checkmk: "2.4.0p2" }, edition: "cre", site: "cmk" }) };
    if (url.pathname.endsWith("/metric/actions/get/invoke")) {
      return {
        status: 200,
        headers: {},
        body: JSON.stringify({
          time_range: { start: 1_764_000_000, end: 1_764_000_300 },
          step: 60,
          metrics: [{ title: "Total CPU utilization", data_points: [12.5, 14.0, null, null, 9.25] }],
        }),
      };
    }
    return { status: 200, headers: {}, body: JSON.stringify({ value: [] }) };
  };
  return { site: new Site("s1", "https://mon.example.com/cmk", "automation", fetcher), seen };
}

describe("the REST API", () => {
  it("falls back to 1.0 and keeps the version that answered", async () => {
    const { site, seen } = oldSite();
    const info = await site.info();
    expect(info).toEqual({ apiVersion: "1.0", checkmkVersion: "2.4.0p2", edition: "cre", site: "cmk" });
    expect(seen.map((call) => call.url.pathname)).toEqual(["/cmk/check_mk/api/v1/version", "/cmk/check_mk/api/1.0/version"]);
    // The secret is a reference Ravelon fills in for the site's origin only.
    expect(seen[1].init.headers?.Authorization).toBe("Bearer automation {{secret:site.s1}}");
    await site.hostList();
    expect(seen[2].url.pathname).toBe("/cmk/check_mk/api/1.0/domain-types/host/collections/all");
    expect(seen[2].url.searchParams.getAll("columns")).toContain("num_services_crit");
  });

  it("says a rejected secret and a missing API apart", async () => {
    await expect(oldSite(401).site.info()).rejects.toMatchObject({ problem: "backend.checkmkRejectedTheUserName" });
    await expect(oldSite(403).site.info()).rejects.toMatchObject({ problem: "backend.theCheckmkUserMayNot" });
    const nothing = new Site("s1", "https://mon.example.com/cmk", "automation", async () => ({ status: 404, headers: {}, body: "" }));
    await expect(nothing.info()).rejects.toMatchObject({ problem: "backend.noCheckmkRestApiWas" });
    const broken = new Site("s1", "https://mon.example.com/cmk", "automation", async () => ({ status: 500, headers: {}, body: "" }));
    await expect(broken.info()).rejects.toMatchObject({ problem: "backend.theCheckmkSiteAnsweredWith", detail: "HTTP 500" });
    const garbage = new Site("s1", "https://mon.example.com/cmk", "automation", async () => ({ status: 200, headers: {}, body: "<html>" }));
    await expect(garbage.info()).rejects.toMatchObject({ problem: "backend.theCheckmkSiteSentAn" });
  });

  it("asks for metric history in one read-only POST scoped to host, service and metric", async () => {
    const { site, seen } = oldSite();
    const history = await site.metricHistory(
      { hostName: "web01", serviceDescription: "CPU utilization", metricId: "util", rangeSeconds: 4 * 3_600 },
      1_764_000_400,
    );
    expect(history.outcome).toBe("data");
    expect(history.unit).toBe("%");
    expect(history.start).toBe(1_764_000_000);
    expect(history.step).toBe(60);
    expect(history.series[0].title).toBe("Total CPU utilization");
    expect(history.series[0].points.map((point) => point.v)).toEqual([12.5, 14, null, null, 9.25]);
    expect(history.series[0].points[4].t).toBe(1_764_000_300);
    const post = seen.find((call) => call.init.method === "POST");
    expect(JSON.parse(post?.init.body ?? "")).toEqual({
      type: "single_metric",
      host_name: "web01",
      service_description: "CPU utilization",
      metric_id: "util",
      time_range: { start: "2025-11-24T12:06:40+00:00", end: "2025-11-24T16:06:40+00:00" },
      reduce: "average",
    });
    await expect(
      site.metricHistory({ hostName: "web01", serviceDescription: "CPU", metricId: "a b", rangeSeconds: 14_400 }, 1),
    ).rejects.toMatchObject({
      problem: "backend.checkmkKeepsNoHistoryFor",
    });
    await expect(
      site.metricHistory({ hostName: "web01", serviceDescription: "CPU", metricId: "util", rangeSeconds: 60 }, 1),
    ).rejects.toMatchObject({
      problem: "backend.chooseATimeRange",
    });
  });

  it("reports an old site without history and a graph Checkmk could not build", async () => {
    const old = new Site("s1", "https://mon.example.com/cmk", "automation", async () => ({ status: 404, headers: {}, body: "" }));
    const request = { hostName: "web01", serviceDescription: "CPU", metricId: "util", rangeSeconds: 14_400 };
    expect((await old.metricHistory(request, 1_764_000_400)).outcome).toBe("unsupported");
    const empty = new Site("s1", "https://mon.example.com/cmk", "automation", async () => ({ status: 400, headers: {}, body: "" }), "v1");
    expect((await empty.metricHistory(request, 1_764_000_400)).outcome).toBe("noData");
  });
});

describe("metric names", () => {
  it("come from the check command", () => {
    expect(checkName("check_mk-df")).toBe("df");
    expect(checkName("check_mk_active-http!-u /")).toBe("http");
    expect(checkName("check-mk-host-ping!-w 200")).toBe("ping");
    expect(checkName("")).toBe("");
    expect(validMetricId("fs_used_percent")).toBe(true);
    expect(validMetricId("if_in_bps.1")).toBe(true);
    expect(validMetricId("-x")).toBe(false);
    expect(validMetricId("a b")).toBe(false);
    expect(validMetricId("über")).toBe(false);
    expect(validMetricId("")).toBe(false);
  });
});

describe("history samples", () => {
  it("get real timestamps and gaps stay gaps", () => {
    const body = {
      time_range: { start: "2025-11-24T16:00:00+00:00", end: 1_764_000_300 },
      step: 60,
      metrics: [{ title: "CPU", data_points: [1.5, null, 3.0, "x"] }],
    };
    const { start, end, step, series, truncated } = parseHistory(body);
    expect([start, end, step, truncated]).toEqual([1_764_000_000, 1_764_000_300, 60, false]);
    expect(series[0].points).toEqual([
      { t: 1_764_000_060, v: 1.5 },
      { t: 1_764_000_120, v: null },
      { t: 1_764_000_180, v: 3 },
      { t: 1_764_000_240, v: null },
    ]);
    for (const invalid of ["NaN", Number.MAX_SAFE_INTEGER * 1000, "inf"]) {
      expect(() => parseHistory({ ...body, time_range: { ...body.time_range, start: invalid } })).toThrow(CheckmkError);
    }
    expect(() => parseHistory({ metrics: [] })).toThrow(CheckmkError);
    expect(() => parseHistory({ time_range: { start: 1, end: 2 }, step: 0, metrics: [] })).toThrow(CheckmkError);
  });
});
