import { workspace } from "@ravelon/plugin-sdk";
import { useMemo, useState } from "react";
import { openServerPane } from "../actions";
import { useT } from "../i18n";
import { visibleServers } from "../model";
import { store, useStore } from "../store";
import { Button, Empty, Loading, SearchField } from "../ui";
import { type Entry, ServerList } from "./ServerList";

/**
 * The workspace tool panel: game servers across panels, favourites first;
 * a click or Enter opens the server's console as a workspace pane.
 */
export function Picker() {
  const { t } = useT();
  const phase = useStore(store, (state) => state.phase);
  const panels = useStore(store, (state) => state.panels);
  const lists = useStore(store, (state) => state.lists);
  const live = useStore(store, (state) => state.live);
  const [query, setQuery] = useState("");
  const entries: Entry[] = useMemo(() => {
    const out: Entry[] = [];
    for (const panel of panels) {
      const shown = visibleServers(lists[panel.id]?.servers ?? [], {
        query,
        filter: "all",
        favorites: panel.favorites,
        live: (server) => live[`${panel.id}/${server.uuid}`] ?? null,
      });
      for (const server of shown) out.push({ panelId: panel.id, server });
    }
    // Favourites of every panel first.
    const favorite = (entry: Entry) => Number(panels.find((panel) => panel.id === entry.panelId)?.favorites.includes(entry.server.uuid));
    return out.sort((a, b) => favorite(b) - favorite(a));
  }, [panels, lists, live, query]);
  const loading = Object.values(lists).some((list) => list.phase === "loading");
  const openPage = () => void workspace.openPage("main").catch(() => {});

  if (phase !== "ready") return <Loading />;
  if (!panels.length) {
    return (
      <Empty title={t("calagopus.picker.empty")} hint={t("calagopus.picker.noPanel")}>
        <Button kind="primary" onClick={openPage}>
          {t("calagopus.picker.openPage")}
        </Button>
      </Empty>
    );
  }
  return (
    <div className="rv-stack" style={{ height: "100%", gap: 0 }}>
      <div className="rv-stack" style={{ padding: 8, gap: 6 }}>
        <div className="rv-row">
          <SearchField value={query} onChange={setQuery} label={t("calagopus.picker.search")} />
          <Button small kind="ghost" icon="server" label={t("calagopus.picker.openPage")} onClick={openPage} />
        </div>
        <p className="rv-hint">{t("calagopus.picker.hintClick")}</p>
      </div>
      {entries.length ? (
        <ServerList
          compact
          entries={entries}
          showPanel={panels.length > 1}
          onOpen={(entry) =>
            void openServerPane({
              panelId: entry.panelId,
              server: entry.server.uuid,
              name: entry.server.name,
              uuidShort: entry.server.uuidShort,
            }).catch(() => {})
          }
        />
      ) : loading ? (
        <Loading />
      ) : (
        <Empty title={query.trim() ? t("calagopus.page.noMatch") : t("calagopus.picker.empty")} />
      )}
    </div>
  );
}
