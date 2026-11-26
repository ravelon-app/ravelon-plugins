import { useEffect, useMemo, useRef, useState } from "react";
import { problemText, useT } from "../i18n";
import { coverage, createPanelSearch, nodeKey, type PanelHits, withHits } from "../inventory";
import { type StatusFilter, visibleServers } from "../model";
import { enterServer, nav, type ServerTarget } from "../nav";
import { client, EMPTY_LIST, loadMoreServers, refreshServers, stopServers, store, useStore } from "../store";
import type { PanelConfig } from "../types";
import { Banner, Button, Empty, Loading, SearchField, Segmented } from "../ui";
import { type Entry, ServerList } from "./ServerList";

/** The server list of the dashboard scope: all panels, favourites, one panel or one node. */
export function Dashboard({ onConnect }: { onConnect: (panel: PanelConfig) => void }) {
  const { t } = useT();
  const scope = useStore(nav, (state) => state.scope);
  const query = useStore(nav, (state) => state.query);
  const filter = useStore(nav, (state) => state.filter);
  const panels = useStore(store, (state) => state.panels);
  const keys = useStore(store, (state) => state.keys);
  const lists = useStore(store, (state) => state.lists);
  const live = useStore(store, (state) => state.live);
  const [hits, setHits] = useState<{ query: string; hits: Record<string, PanelHits> }>({ query: "", hits: {} });

  const inScope = useMemo(
    () => panels.filter((panel) => (scope.kind === "panel" || scope.kind === "node" ? panel.id === scope.panelId : true)),
    [panels, scope],
  );
  const panelIds = inScope.map((panel) => panel.id);
  const cover = coverage(panelIds, lists);

  // While pages are missing, the search also asks the panels, so a server not loaded yet is still found.
  const search = useMemo(
    () =>
      createPanelSearch(
        (panelId, text) => client(panelId).serversPage(1, text),
        (text, found) => setHits({ query: text, hits: found }),
      ),
    [],
  );
  const searchKey = `${query.trim()}|${panelIds.join(",")}|${cover.complete}`;
  const lastSearch = useRef("");
  useEffect(() => {
    if (lastSearch.current === searchKey) return;
    lastSearch.current = searchKey;
    const text = query.trim();
    if (!text || cover.complete) {
      search.cancel();
      setHits({ query: "", hits: {} });
      return;
    }
    const timer = setTimeout(
      () =>
        search.run(
          text,
          panelIds.filter((id) => keys[id]),
        ),
      350,
    );
    return () => clearTimeout(timer);
  });

  const entries: Entry[] = useMemo(() => {
    const out: Entry[] = [];
    for (const panel of inScope) {
      const loaded = lists[panel.id]?.servers ?? [];
      const merged = hits.query && hits.query === query.trim() ? withHits(loaded, hits.hits[panel.id]).servers : loaded;
      const pool = scope.kind === "node" ? merged.filter((server) => nodeKey(panel.id, server) === scope.key) : merged;
      const favorites = scope.kind === "favorites" ? new Set(panel.favorites) : null;
      const shown = visibleServers(favorites ? pool.filter((server) => favorites.has(server.uuid)) : pool, {
        query,
        filter,
        favorites: panel.favorites,
        live: (server) => live[`${panel.id}/${server.uuid}`] ?? null,
      });
      for (const server of shown) out.push({ panelId: panel.id, server });
    }
    return out;
  }, [inScope, lists, hits, query, filter, scope, live]);

  const open = (entry: Entry) => {
    const target: ServerTarget = {
      panelId: entry.panelId,
      server: entry.server.uuid,
      name: entry.server.name,
      uuidShort: entry.server.uuidShort,
    };
    enterServer(target);
  };

  const title =
    scope.kind === "favorites"
      ? t("calagopus.page.favorites")
      : scope.kind === "panel"
        ? (inScope[0]?.label ?? "")
        : scope.kind === "node"
          ? (lists[scope.panelId]?.servers.find((server) => nodeKey(scope.panelId, server) === scope.key)?.nodeName ??
            t("calagopus.nodes.title"))
          : t("calagopus.page.allServers");
  const anyLoading = inScope.some((panel) => lists[panel.id]?.phase === "loading");
  const searchingPanel = Object.values(hits.hits).some((hit) => hit.phase === "loading");
  const foundByPanel = hits.query ? Object.values(hits.hits).reduce((sum, hit) => sum + hit.servers.length, 0) : 0;
  const moreInPanel = Object.values(hits.hits).some((hit) => hit.more);
  const searchFailed = Object.values(hits.hits).some((hit) => hit.phase === "error");

  return (
    <div className="rv-stack" style={{ height: "100%", gap: 0 }}>
      <div className="rv-stack" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
        <div className="rv-row">
          <h1 className="rv-title rv-grow rv-truncate">{title}</h1>
          <Button small icon="refresh" disabled={anyLoading} onClick={() => inScope.forEach((panel) => void refreshServers(panel.id))}>
            {t("calagopus.refresh")}
          </Button>
        </div>
        <div className="rv-row-wrap">
          <div style={{ flex: "1 1 220px", maxWidth: 420 }}>
            <SearchField value={query} onChange={(value) => nav.set({ query: value })} label={t("calagopus.page.search")} />
          </div>
          <Segmented<StatusFilter>
            value={filter}
            onChange={(value) => nav.set({ filter: value })}
            label={t("calagopus.page.statusFilter")}
            options={[
              { value: "all", label: t("calagopus.filter.all") },
              { value: "running", label: t("calagopus.filter.running") },
              { value: "stopped", label: t("calagopus.filter.stopped") },
              { value: "problem", label: t("calagopus.filter.problem") },
            ]}
          />
          {query.trim() ? <span className="rv-small rv-dim">{t("calagopus.list.matches", { count: entries.length })}</span> : null}
        </div>
        <Coverage panelIds={panelIds} />
        {searchingPanel ? <p className="rv-small rv-dim">{t("calagopus.list.searchingPanel")}</p> : null}
        {foundByPanel ? <p className="rv-small rv-dim">{t("calagopus.list.fromPanel", { count: foundByPanel })}</p> : null}
        {moreInPanel ? <p className="rv-small rv-dim">{t("calagopus.list.moreInPanel")}</p> : null}
        {searchFailed ? <p className="rv-small rv-error">{t("calagopus.list.searchFailed")}</p> : null}
        {inScope.map((panel) => (
          <PanelNotice key={panel.id} panel={panel} hasKey={Boolean(keys[panel.id])} onConnect={() => onConnect(panel)} />
        ))}
      </div>
      {entries.length ? (
        <ServerList
          entries={entries}
          onOpen={open}
          showPanel={panels.length > 1 && scope.kind !== "panel" && scope.kind !== "node"}
          initialScroll={nav.get().scrollTop}
          onScroll={(top) => nav.set({ scrollTop: top })}
        />
      ) : anyLoading ? (
        <Loading />
      ) : (
        <Empty title={query.trim() || filter !== "all" ? t("calagopus.page.noMatch") : t("calagopus.page.noServers")} />
      )}
    </div>
  );
}

/** "Loaded X of Y", Stop loading, Load more. */
function Coverage({ panelIds }: { panelIds: string[] }) {
  const { t } = useT();
  const lists = useStore(store, (state) => state.lists);
  const cover = coverage(panelIds, lists);
  if (cover.complete || (!cover.loaded && !cover.fetching)) return null;
  return (
    <div className="rv-row rv-small rv-dim" role="status">
      {cover.fetching ? <span className="rv-spinner" aria-hidden="true" /> : null}
      <span>
        {cover.fetching
          ? t("calagopus.list.loading", { loaded: cover.loaded, total: cover.total })
          : t("calagopus.list.partial", { loaded: cover.loaded, total: cover.total })}
      </span>
      {cover.fetching ? (
        <Button small onClick={() => panelIds.forEach(stopServers)}>
          {t("calagopus.list.stop")}
        </Button>
      ) : null}
      {cover.paused.length ? (
        <Button small onClick={() => cover.paused.forEach((id) => void loadMoreServers(id))}>
          {t("calagopus.list.loadMore")}
        </Button>
      ) : null}
    </div>
  );
}

function PanelNotice({ panel, hasKey, onConnect }: { panel: PanelConfig; hasKey: boolean; onConnect: () => void }) {
  const { t } = useT();
  const list = useStore(store, (state) => state.lists[panel.id] ?? EMPTY_LIST);
  if (!hasKey) {
    return (
      <Banner
        tone="info"
        action={
          <Button small kind="primary" onClick={onConnect}>
            {t("calagopus.panel.connectKey")}
          </Button>
        }
      >
        {t("calagopus.panel.needsKey", { panel: panel.label })}
      </Banner>
    );
  }
  if (list.phase === "error") {
    return (
      <Banner
        tone="err"
        action={
          list.problem === "keyRejected" ? (
            <Button small onClick={onConnect}>
              {t("calagopus.panel.replaceKey")}
            </Button>
          ) : (
            <Button small onClick={() => void refreshServers(panel.id)}>
              {t("calagopus.tryAgain")}
            </Button>
          )
        }
      >
        {t("calagopus.panel.failed", { panel: panel.label, reason: problemText(t, list.problem, list.error ?? "") })}
      </Banner>
    );
  }
  if (list.phase === "ready" && list.problem) {
    return (
      <Banner
        tone="warn"
        action={
          <Button small onClick={() => void loadMoreServers(panel.id)}>
            {t("calagopus.list.continue")}
          </Button>
        }
      >
        {t("calagopus.panel.stopped", {
          panel: panel.label,
          loaded: list.servers.length,
          total: list.total ?? list.servers.length,
          reason: problemText(t, list.problem, list.error ?? ""),
        })}
      </Banner>
    );
  }
  return null;
}
