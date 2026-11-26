import { openExternal, type SavedHost, hosts as savedHosts } from "@ravelon/plugin-sdk";
import { useInterval, useRavelonEvent } from "@ravelon/plugin-sdk/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { HostDetail } from "./Detail";
import type { LoadHistory } from "./History";
import { errorText, useT } from "./i18n";
import { hostStateName, hostTone, type ServiceFilter, savedHostFor, siteTotals, visibleHosts } from "./present";
import { Sites, type SitesView } from "./Sites";
import { webUrl } from "./site";
import { learnVersion, loadSites, rememberSite, siteClient } from "./store";
import type { CheckmkHostRow, CheckmkHostStatus, CheckmkSiteHosts, SiteConfig } from "./types";
import { Banner, Button, Dot, Empty, Loading, SearchField, Segmented, tone } from "./ui";

/** Checkmk keeps its own check interval; a minute is often enough to follow it. */
const REFRESH_MS = 60_000;

type Hosts = { kind: "loading" } | { kind: "ready"; data: CheckmkSiteHosts; stale: boolean } | { kind: "error"; message: string };
type Detail =
  | { kind: "none" }
  | { kind: "loading"; name: string }
  | { kind: "ready"; status: CheckmkHostStatus }
  | { kind: "gone"; name: string }
  | { kind: "error"; name: string; message: string };
type View = { kind: "monitor" } | SitesView;

/**
 * The Checkmk page: the hosts of one site with their service counts, and
 * the services, current values and metric history of the host picked from
 * the list. Read only.
 */
export function App() {
  const { t, locale } = useT();
  const [sites, setSites] = useState<SiteConfig[] | null>(null);
  const [keys, setKeys] = useState<Record<string, boolean>>({});
  const [failure, setFailure] = useState("");
  const [siteId, setSiteId] = useState<string | null>(null);
  const [hosts, setHosts] = useState<Hosts>({ kind: "loading" });
  const [detail, setDetail] = useState<Detail>({ kind: "none" });
  const [view, setView] = useState<View>({ kind: "monitor" });
  const [filter, setFilter] = useState<ServiceFilter>("all");
  const [query, setQuery] = useState("");
  const [saved, setSaved] = useState<SavedHost[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const hostsRequest = useRef(0);
  const detailRequest = useRef(0);
  const narrow = useNarrow();

  const site = sites?.find((item) => item.id === siteId) ?? sites?.[0] ?? null;
  const selected = detail.kind === "none" ? null : detail.kind === "ready" ? detail.status.host.name : detail.name;

  const reloadSites = useCallback(async () => {
    try {
      const loaded = await loadSites();
      setSites(loaded.sites);
      setKeys(loaded.keys);
      setSiteId((current) => current ?? loaded.last);
      setFailure("");
    } catch (error) {
      setFailure(errorText(error));
      setSites([]);
    }
  }, []);
  useEffect(() => {
    void reloadSites();
    savedHosts.list().then(setSaved, () => setSaved([]));
  }, [reloadSites]);
  useRavelonEvent("visibility", (payload) => {
    if (payload?.visible) void reloadSites();
  });

  const updateSite = useCallback(
    (next: SiteConfig) => setSites((list) => list?.map((item) => (item.id === next.id ? next : item)) ?? list),
    [],
  );

  const loadHosts = useCallback(
    async (target: SiteConfig, keep: boolean) => {
      const request = ++hostsRequest.current;
      if (!keep) setHosts({ kind: "loading" });
      const client = siteClient(target);
      try {
        const list = await client.hostList();
        if (request !== hostsRequest.current) return;
        setHosts({
          kind: "ready",
          data: { siteId: target.id, hosts: list.hosts, truncated: list.truncated, fetchedAt: Date.now() },
          stale: false,
        });
      } catch (error) {
        if (request !== hostsRequest.current) return;
        setHosts((current) =>
          keep && current.kind === "ready" ? { ...current, stale: true } : { kind: "error", message: errorText(error) },
        );
      }
      updateSite(await learnVersion(target, client));
    },
    [updateSite],
  );

  const loadDetail = useCallback(async (target: SiteConfig, name: string, keep: boolean) => {
    const request = ++detailRequest.current;
    if (!keep) setDetail({ kind: "loading", name });
    const client = siteClient(target);
    try {
      const host = await client.host(name);
      if (!host) {
        if (request === detailRequest.current) setDetail({ kind: "gone", name });
        return;
      }
      const { services, counts, truncated } = await client.services(host.name);
      if (request !== detailRequest.current) return;
      setDetail({
        kind: "ready",
        status: {
          siteId: target.id,
          siteName: target.name,
          webUrl: webUrl(target.url, host.name),
          host,
          counts,
          services,
          truncated,
          fetchedAt: Date.now(),
        },
      });
    } catch (error) {
      if (request !== detailRequest.current) return;
      setDetail((current) => (keep && current.kind === "ready" ? current : { kind: "error", name, message: errorText(error) }));
    }
  }, []);

  // A new list when another site is chosen or its address, user or secret changed; not when only its API version was learnt.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberate
  useEffect(() => {
    setDetail({ kind: "none" });
    if (site && keys[site.id]) void loadHosts(site, false);
  }, [site?.id, site?.url, site?.username, keys, loadHosts]);

  const refresh = async () => {
    if (!site) return;
    setRefreshing(true);
    await Promise.all([loadHosts(site, true), selected ? loadDetail(site, selected, true) : Promise.resolve()]);
    setRefreshing(false);
  };
  useInterval(() => void refresh(), site && view.kind === "monitor" ? REFRESH_MS : null);

  const loadHistory: LoadHistory = useCallback(
    async (request) => {
      if (!site || detail.kind !== "ready") throw new Error("no host");
      const client = siteClient(site);
      const history = await client.metricHistory({ ...request, hostName: detail.status.host.name }, Math.floor(Date.now() / 1000));
      updateSite(await learnVersion(site, client));
      return history;
    },
    [site, detail, updateSite],
  );

  if (!sites) return <Loading />;
  if (view.kind !== "monitor") {
    return (
      <Sites
        view={view}
        sites={sites}
        keys={keys}
        onView={setView}
        onChanged={async (focus) => {
          await reloadSites();
          if (focus) {
            setSiteId(focus);
            void rememberSite(focus);
          }
        }}
      />
    );
  }
  if (!sites.length) {
    return (
      <div className="rv-page">
        {failure ? <Banner tone="err">{failure}</Banner> : null}
        <Empty title={t("checkmkPage.noSitesTitle")} hint={t("checkmkPage.noSitesHint")}>
          <Button kind="primary" icon="plus" onClick={() => setView({ kind: "edit", siteId: null })}>
            {t("checkmkPage.addSite")}
          </Button>
        </Empty>
      </div>
    );
  }
  const rows = hosts.kind === "ready" ? visibleHosts(hosts.data.hosts, filter, query) : [];
  const totals = hosts.kind === "ready" ? siteTotals(hosts.data.hosts) : null;
  const match = detail.kind === "ready" ? savedHostFor(detail.status.host, saved) : undefined;
  const showList = !narrow || detail.kind === "none";
  const showDetail = !narrow || detail.kind !== "none";

  return (
    <div className="rv-page">
      <div className="rv-bar">
        <h1 className="rv-heading">{t("checkmkPage.title")}</h1>
        <select
          className="rv-select"
          style={{ width: "auto", maxWidth: 240 }}
          aria-label={t("checkmkPage.site")}
          value={site?.id ?? ""}
          onChange={(event) => {
            setSiteId(event.target.value);
            void rememberSite(event.target.value);
          }}
        >
          {sites.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        {totals ? <span className="rv-small rv-dim">{t("checkmkPage.hostCount", { count: totals.hosts })}</span> : null}
        <span className="rv-spacer" />
        {hosts.kind === "ready" ? (
          <span className="rv-small rv-dim">
            {t("checkmkPage.updated", { time: new Date(hosts.data.fetchedAt).toLocaleTimeString(locale) })}
          </span>
        ) : null}
        <Button small icon="refresh" disabled={refreshing || !site || !keys[site.id]} onClick={() => void refresh()}>
          {t("checkmkPage.refresh")}
        </Button>
        <Button small kind="ghost" onClick={() => setView({ kind: "sites" })}>
          {t("checkmkPage.manageSites")}
        </Button>
        <Button small kind="ghost" icon="plus" label={t("checkmkPage.addSite")} onClick={() => setView({ kind: "edit", siteId: null })} />
      </div>
      {site && !keys[site.id] ? (
        <Banner
          tone="info"
          action={
            <Button small kind="primary" onClick={() => setView({ kind: "edit", siteId: site.id })}>
              {t("checkmkPage.editSiteTitle")}
            </Button>
          }
        >
          {t("backend.enterTheAutomationSecret")}
        </Banner>
      ) : null}
      {hosts.kind === "ready" && hosts.stale ? (
        <Banner tone="warn">{t("checkmkPage.stale", { time: new Date(hosts.data.fetchedAt).toLocaleTimeString(locale) })}</Banner>
      ) : null}
      <div className="rv-split">
        {showList ? (
          <section
            className="rv-stack"
            aria-label={t("checkmkPage.hosts")}
            style={{
              width: narrow ? "100%" : 340,
              flex: "none",
              borderRight: narrow ? 0 : "1px solid var(--line)",
              padding: 8,
              minHeight: 0,
            }}
          >
            <SearchField value={query} onChange={setQuery} label={t("checkmkPage.searchHosts")} />
            {totals ? (
              <Segmented<ServiceFilter>
                value={filter}
                onChange={setFilter}
                label={t("checkmkPage.hosts")}
                options={[
                  { value: "problems", label: `${t("checkmkPage.problems")} ${totals.hostsWithProblems}` },
                  { value: "all", label: `${t("checkmkPage.all")} ${totals.hosts}` },
                ]}
              />
            ) : null}
            {hosts.kind === "loading" && site && keys[site.id] ? <Loading /> : null}
            {hosts.kind === "error" ? (
              <div className="rv-stack" role="alert">
                <p className="rv-error">{hosts.message}</p>
                <div className="rv-row">
                  <Button small onClick={() => site && void loadHosts(site, false)}>
                    {t("checkmkPage.tryAgain")}
                  </Button>
                  <Button small kind="ghost" onClick={() => site && setView({ kind: "edit", siteId: site.id })}>
                    {t("checkmkPage.editSiteTitle")}
                  </Button>
                </div>
              </div>
            ) : null}
            {hosts.kind === "ready" ? (
              rows.length ? (
                <div className="rv-list rv-scroll" role="listbox" aria-label={t("checkmkPage.hosts")} style={{ flex: "1 1 auto" }}>
                  {rows.map((row) => (
                    <HostRow
                      key={row.name}
                      row={row}
                      selected={row.name === selected}
                      onSelect={() => site && void loadDetail(site, row.name, false)}
                    />
                  ))}
                </div>
              ) : (
                <p className="rv-muted" style={{ padding: 8 }}>
                  {!hosts.data.hosts.length
                    ? t("checkmkPage.noHostsTitle")
                    : filter === "problems" && !query
                      ? t("checkmkPage.noProblems")
                      : t("checkmkPage.noMatchingHosts")}
                </p>
              )
            ) : null}
            {hosts.kind === "ready" && hosts.data.truncated ? (
              <p className="rv-small rv-dim">{t("checkmkPage.hostsTruncated", { count: hosts.data.hosts.length })}</p>
            ) : null}
          </section>
        ) : null}
        {showDetail ? (
          <section className="rv-content" aria-label={t("checkmkPage.details")}>
            {detail.kind === "none" ? (
              <Empty dashed title={t("checkmkPage.selectHostTitle")} hint={t("checkmkPage.selectHostHint")} />
            ) : null}
            {detail.kind === "loading" ? <Loading /> : null}
            {detail.kind === "gone" ? <Empty dashed title={detail.name} hint={t("checkmkPage.hostGone")} /> : null}
            {detail.kind === "error" ? (
              <div className="rv-stack" role="alert">
                <p className="rv-error">{detail.message}</p>
                <Button small onClick={() => site && void loadDetail(site, detail.name, false)}>
                  {t("checkmkPage.tryAgain")}
                </Button>
              </div>
            ) : null}
            {detail.kind === "ready" ? (
              <HostDetail
                status={detail.status}
                onBack={narrow ? () => setDetail({ kind: "none" }) : undefined}
                onConnect={match ? () => void savedHosts.open(match.id, "tab").catch(() => {}) : undefined}
                connectLabel={match ? t("checkmkPage.connectTo", { host: match.name }) : undefined}
                onOpenWeb={
                  detail.status.webUrl.startsWith("https://") ? () => void openExternal(detail.status.webUrl).catch(() => {}) : undefined
                }
                loadHistory={loadHistory}
              />
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}

function HostRow({ row, selected, onSelect }: { row: CheckmkHostRow; selected: boolean; onSelect: () => void }) {
  const problems = row.counts.crit + row.counts.warn + row.counts.unknown;
  return (
    <button type="button" role="option" aria-selected={selected} className="rv-list-item" onClick={onSelect}>
      <Dot tone={tone(hostTone(row))} />
      <span className="rv-grow rv-stack" style={{ gap: 0 }}>
        <span className="rv-mono rv-truncate">{row.name}</span>
        <span className="rv-tiny rv-dim rv-truncate">{[row.address, hostStateName(row)].filter(Boolean).join(" · ")}</span>
      </span>
      {row.counts.crit ? (
        <span className="rv-badge" data-tone="err">
          {row.counts.crit}
        </span>
      ) : null}
      {row.counts.warn ? (
        <span className="rv-badge" data-tone="warn">
          {row.counts.warn}
        </span>
      ) : null}
      {row.counts.unknown ? (
        <span className="rv-badge" data-tone="info">
          {row.counts.unknown}
        </span>
      ) : null}
      {!problems ? <span className="rv-tiny rv-dim">{row.counts.ok}</span> : null}
    </button>
  );
}

/** Below 64 rem the host list and a host's details take turns. */
function useNarrow(): boolean {
  const query = "(max-width: 63.99rem)";
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return;
    const update = () => setNarrow(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return narrow;
}
