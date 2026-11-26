import type { InitEvent } from "@ravelon/plugin-sdk";
import { useRavelonEvent } from "@ravelon/plugin-sdk/react";
import { useEffect, useState } from "react";
import { openWebPanel } from "./actions";
import { closePanel, forgetGrants } from "./hub";
import { useT } from "./i18n";
import { enterServer, nav, type ServerSection, sectionFromParams, targetFromParams } from "./nav";
import { EMPTY_LIST, enablePalette, ensureLists, loadPanels, onForgetPanel, refreshServers, store, useStore } from "./store";
import type { PanelConfig } from "./types";
import { Button, Dot, Empty, Icon, Loading, Menu } from "./ui";
import { Dashboard } from "./views/Dashboard";
import { NodesView } from "./views/Nodes";
import { type PanelDialogState, PanelDialogs } from "./views/PanelDialogs";
import { Picker } from "./views/Picker";
import { ServerView } from "./views/Server";
import { UsersView } from "./views/Users";

onForgetPanel(closePanel);

/** The frame: the Game servers page, a server pane or the tool panel, as `init` says. */
export function App({ init }: { init: InitEvent }) {
  useEffect(() => {
    void loadPanels().then(() => {
      if (init.surface !== "pane") ensureLists();
      if (init.surface === "page") enablePalette();
    });
  }, [init.surface]);
  // Another frame may have changed the panels meanwhile.
  useRavelonEvent("visibility", (payload) => {
    if (!payload?.visible) return;
    forgetGrants();
    void loadPanels().then(() => {
      if (init.surface !== "pane") ensureLists();
    });
  });
  if (init.surface === "pane") return <Pane params={init.params} />;
  if (init.surface === "panel") return <Picker />;
  return <Page params={init.params} />;
}

function Pane({ params }: { params: unknown }) {
  const { t } = useT();
  const target = targetFromParams(params);
  const [section, setSection] = useState<ServerSection>(sectionFromParams(params) ?? "console");
  const phase = useStore(store, (state) => state.phase);
  if (!target) return <Empty title={t("calagopus.pane.gone")} />;
  if (phase !== "ready") return <Loading />;
  return <ServerView target={target} section={section} onSection={setSection} surface="pane" />;
}

function Page({ params }: { params: unknown }) {
  const { t } = useT();
  const phase = useStore(store, (state) => state.phase);
  const panels = useStore(store, (state) => state.panels);
  const active = useStore(nav, (state) => state.active);
  const section = useStore(nav, (state) => state.section);
  const scope = useStore(nav, (state) => state.scope);
  const [dialog, setDialog] = useState<PanelDialogState>(null);

  const openFromParams = (next: unknown) => {
    const target = targetFromParams(next);
    if (target) enterServer(target, sectionFromParams(next) ?? "console");
  };
  // The params the page was opened with, once; later ones arrive as `params` events.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once on mount
  useEffect(() => openFromParams(params), []);
  useRavelonEvent("params", openFromParams);

  if (phase === "idle" || phase === "loading") return <Loading />;
  if (!panels.length) {
    return (
      <div className="rv-page">
        <Empty title={t("calagopus.page.emptyTitle")} hint={t("calagopus.page.emptyHint")}>
          <Button kind="primary" icon="plus" onClick={() => setDialog({ kind: "add" })}>
            {t("calagopus.panel.add")}
          </Button>
        </Empty>
        <PanelDialogs state={dialog} onChange={setDialog} />
      </div>
    );
  }
  return (
    <div className="rv-page">
      {active ? (
        <ServerView target={active} section={section} onSection={(next) => nav.set({ section: next })} surface="page" />
      ) : (
        <div className="rv-split" style={{ height: "100%" }}>
          <Sidebar onDialog={setDialog} />
          <main className="rv-grow" style={{ minHeight: 0, display: "flex", flexDirection: "column", overflow: "auto" }}>
            {scope.kind === "nodes" ? (
              <NodesView />
            ) : scope.kind === "users" ? (
              <UsersView />
            ) : (
              <Dashboard onConnect={(panel) => setDialog({ kind: "key", panel })} />
            )}
          </main>
        </div>
      )}
      <PanelDialogs state={dialog} onChange={setDialog} />
    </div>
  );
}

function Sidebar({ onDialog }: { onDialog: (state: PanelDialogState) => void }) {
  const { t } = useT();
  const panels = useStore(store, (state) => state.panels);
  const scope = useStore(nav, (state) => state.scope);
  const item = (label: string, icon: string, current: boolean, go: () => void) => (
    <button type="button" className="rv-list-item" aria-current={current ? "page" : undefined} onClick={go}>
      <Icon name={icon} />
      <span className="rv-truncate">{label}</span>
    </button>
  );
  return (
    <nav className="rv-sidebar" aria-label={t("calagopus.page.title")}>
      {item(t("calagopus.page.allServers"), "server", scope.kind === "all", () => nav.set({ scope: { kind: "all" } }))}
      {item(t("calagopus.page.favorites"), "star", scope.kind === "favorites", () => nav.set({ scope: { kind: "favorites" } }))}
      {item(t("calagopus.nodes.title"), "nodes", scope.kind === "nodes" || scope.kind === "node", () =>
        nav.set({ scope: { kind: "nodes" } }),
      )}
      {item(t("calagopus.users.title"), "users", scope.kind === "users", () => nav.set({ scope: { kind: "users" } }))}
      <div className="rv-list-group">{t("calagopus.page.panels")}</div>
      {panels.map((panel) => (
        <PanelEntry key={panel.id} panel={panel} current={scope.kind === "panel" && scope.panelId === panel.id} onDialog={onDialog} />
      ))}
      <Button small kind="ghost" icon="plus" onClick={() => onDialog({ kind: "add" })}>
        {t("calagopus.panel.add")}
      </Button>
    </nav>
  );
}

function PanelEntry({ panel, current, onDialog }: { panel: PanelConfig; current: boolean; onDialog: (state: PanelDialogState) => void }) {
  const { t } = useT();
  const hasKey = useStore(store, (state) => Boolean(state.keys[panel.id]));
  const list = useStore(store, (state) => state.lists[panel.id] ?? EMPTY_LIST);
  const tone = !hasKey ? undefined : list.phase === "error" ? "err" : list.phase === "ready" ? "ok" : "info";
  const status = !hasKey
    ? t("calagopus.panel.noKey")
    : list.phase === "error"
      ? t("calagopus.panel.unreachable")
      : t("calagopus.panel.connected");
  return (
    <div className="rv-row" style={{ gap: 2 }}>
      <button
        type="button"
        className="rv-list-item rv-grow"
        aria-current={current ? "page" : undefined}
        title={`${panel.url} · ${status}`}
        onClick={() => nav.set({ scope: { kind: "panel", panelId: panel.id } })}
      >
        <Dot tone={tone} />
        <span className="rv-truncate">{panel.label}</span>
      </button>
      <Menu
        label={t("calagopus.panel.actions", { panel: panel.label })}
        items={[
          {
            label: hasKey ? t("calagopus.panel.replaceKey") : t("calagopus.panel.connectKey"),
            run: () => onDialog({ kind: "key", panel }),
          },
          { label: t("calagopus.refresh"), run: () => void refreshServers(panel.id), hidden: !hasKey },
          { label: t("calagopus.webPanel.openInRavelon"), run: () => void openWebPanel(panel.id, null, "dashboard").catch(() => {}) },
          { label: t("calagopus.panel.manageKeys"), run: () => void openWebPanel(panel.id, null, "apiKeys").catch(() => {}) },
          { label: t("calagopus.panel.rename"), run: () => onDialog({ kind: "rename", panel }) },
          { label: t("calagopus.panel.forgetKey"), run: () => onDialog({ kind: "forget", panel }), hidden: !hasKey, tone: "err" },
          { label: t("calagopus.panel.remove"), run: () => onDialog({ kind: "remove", panel }), tone: "err" },
        ]}
      />
    </div>
  );
}
