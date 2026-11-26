import { workspace } from "@ravelon/plugin-sdk";
import { useEffect, useMemo, useState } from "react";
import { linkedHostId, openNodeSsh, openServerPage, openServerPane, openWebPanel, panelSectionFor } from "../actions";
import { problemText, useT } from "../i18n";
import { PHASE_LABEL, toneOf } from "../labels";
import { type PowerAction, phaseTone, powerChoices, serverPhase } from "../model";
import { leaveServer, type ServerSection, type ServerTarget, switchServer } from "../nav";
import { client, linkNode, liveKey, loadHosts, setFavorite, setLive, store, useStore } from "../store";
import { type GameServer, problemOf } from "../types";
import { Banner, Button, Confirm, Dot, Empty, Icon, Loading } from "../ui";
import { NodeLinkDialog } from "./NodeLink";
import { BackupsSection } from "./sections/Backups";
import { ConsoleSection } from "./sections/Console";
import { FilesSection } from "./sections/Files";
import { NetworkSection } from "./sections/Network";
import { OverviewSection } from "./sections/Overview";
import { ServerUsersSection } from "./sections/ServerUsers";
import { useServer } from "./useServer";

const SECTION_LABEL: Record<ServerSection, string> = {
  console: "calagopus.view.console",
  overview: "calagopus.view.overview",
  files: "calagopus.view.files",
  backups: "calagopus.view.backups",
  users: "calagopus.panelSection.subusers",
  network: "calagopus.panelSection.network",
};

const BANNER: Partial<Record<ReturnType<typeof serverPhase>, string>> = {
  installing: "calagopus.banner.installing",
  installFailed: "calagopus.banner.installFailed",
  restoring: "calagopus.banner.restoring",
  restoreFailed: "calagopus.banner.restoreFailed",
  transferring: "calagopus.banner.transferring",
  suspended: "calagopus.banner.suspended",
};

/**
 * A server: status and power, then one section at a time. On the page it
 * has a sidebar with the sections, a server switcher and Back; as a
 * workspace pane it has tabs for the sections a pane shows.
 */
export function ServerView({
  target,
  section,
  onSection,
  surface,
}: {
  target: ServerTarget;
  section: ServerSection;
  onSection: (section: ServerSection) => void;
  surface: "page" | "pane";
}) {
  const { t } = useT();
  const { state, refresh } = useServer(target.panelId, target.server);
  const server = "server" in state ? state.server : undefined;

  const name = server?.name;
  useEffect(() => {
    if (surface === "pane" && name) void workspace.setTitle(name.slice(0, 80)).catch(() => {});
  }, [surface, name]);

  const sections: ServerSection[] =
    surface === "pane" ? ["console", "overview", "files", "backups"] : ["console", "overview", "files", "backups", "users", "network"];
  const body = !server ? (
    state.phase === "gone" ? (
      <Empty title={t("calagopus.pane.gone")}>
        {surface === "page" ? <Button onClick={leaveServer}>{t("calagopus.backToServers")}</Button> : null}
      </Empty>
    ) : state.phase === "error" ? (
      <Empty title={t("calagopus.pane.loadFailed")} hint={problemText(t, state.problem, state.message)}>
        <Button onClick={refresh}>{t("calagopus.tryAgain")}</Button>
      </Empty>
    ) : (
      <Loading />
    )
  ) : (
    <SectionBody target={target} server={server} section={section} surface={surface} onSection={onSection} />
  );

  if (surface === "pane") {
    return (
      <div className="rv-page">
        {server ? <ServerHeader target={target} server={server} section={section} surface={surface} onRefresh={refresh} /> : null}
        <div className="rv-tabs" role="tablist" style={{ padding: "0 8px" }}>
          {sections.map((item) => (
            <button key={item} type="button" role="tab" className="rv-tab" aria-selected={item === section} onClick={() => onSection(item)}>
              {t(SECTION_LABEL[item])}
            </button>
          ))}
        </div>
        <div className="rv-content" style={{ display: "flex", flexDirection: "column", padding: section === "console" ? 0 : undefined }}>
          {body}
        </div>
      </div>
    );
  }
  return (
    <div className="rv-split" style={{ height: "100%" }}>
      <nav className="rv-sidebar" aria-label={t("calagopus.serverSidebar.label", { name: target.name })}>
        <Button small kind="ghost" icon="back" onClick={leaveServer}>
          {t("calagopus.backToServers")}
        </Button>
        <div className="rv-list-group">{t("calagopus.serverSidebar.menu")}</div>
        {sections.map((item) => (
          <button
            key={item}
            type="button"
            className="rv-list-item"
            aria-current={item === section ? "page" : undefined}
            onClick={() => onSection(item)}
          >
            {t(SECTION_LABEL[item])}
          </button>
        ))}
        <span className="rv-spacer" />
        <ServerSwitcher target={target} />
      </nav>
      <div className="rv-page" style={{ flex: "1 1 auto", minWidth: 0 }}>
        {server ? <ServerHeader target={target} server={server} section={section} surface={surface} onRefresh={refresh} /> : null}
        <div className="rv-content" style={{ display: "flex", flexDirection: "column", padding: section === "console" ? 0 : undefined }}>
          {body}
        </div>
      </div>
    </div>
  );
}

function SectionBody({
  target,
  server,
  section,
  surface,
  onSection,
}: {
  target: ServerTarget;
  server: GameServer;
  section: ServerSection;
  surface: "page" | "pane";
  onSection: (section: ServerSection) => void;
}) {
  switch (section) {
    case "console":
      return <ConsoleSection target={target} server={server} />;
    case "overview":
      return <OverviewSection target={target} server={server} onUsers={surface === "page" ? () => onSection("users") : undefined} />;
    case "files":
      return <FilesSection target={target} server={server} />;
    case "backups":
      return <BackupsSection target={target} server={server} />;
    case "users":
      return <ServerUsersSection target={target} server={server} />;
    case "network":
      return <NetworkSection target={target} server={server} />;
  }
}

function ServerHeader({
  target,
  server,
  section,
  surface,
  onRefresh,
}: {
  target: ServerTarget;
  server: GameServer;
  section: ServerSection;
  surface: "page" | "pane";
  onRefresh: () => void;
}) {
  const { t } = useT();
  const live = useStore(store, (state) => state.live[liveKey(target.panelId, server.uuid)]);
  const favorite = useStore(store, (state) =>
    Boolean(state.panels.find((panel) => panel.id === target.panelId)?.favorites.includes(server.uuid)),
  );
  useStore(store, (state) => state.hosts);
  const [busy, setBusy] = useState(false);
  const [kill, setKill] = useState(false);
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void loadHosts();
  }, []);
  const phase = serverPhase(server, live);
  const choices = powerChoices(phase, server.permissions, busy);
  const nodeHost = linkedHostId(target.panelId, server.nodeUuid);
  const banner = BANNER[phase];

  const power = async (action: PowerAction) => {
    setBusy(true);
    setError("");
    try {
      await client(target.panelId).power(server.uuid, action);
      if (action === "start" || action === "restart") setLive(target.panelId, server.uuid, "starting");
      if (action === "stop") setLive(target.panelId, server.uuid, "stopping");
      if (action === "kill") setLive(target.panelId, server.uuid, "offline");
    } catch (problem) {
      setError(problemText(t, problemOf(problem), String(problem)));
    }
    setBusy(false);
  };
  const run = (work: () => Promise<unknown>) => () => {
    setError("");
    work().catch((problem) => setError(problemText(t, problemOf(problem), String(problem))));
  };

  return (
    <div className="rv-stack" style={{ padding: "10px 16px", borderBottom: "1px solid var(--line)", gap: 6 }}>
      <div className="rv-row-wrap">
        <Dot tone={toneOf(phaseTone(phase))} />
        <h1 className="rv-title rv-truncate" style={{ maxWidth: "50%" }}>
          {server.name}
        </h1>
        <span className="rv-small rv-muted">{t(PHASE_LABEL[phase])}</span>
        <span className="rv-spacer" />
        {choices.map((choice) => (
          <Button
            key={choice.action}
            small
            kind={choice.action === "kill" ? "danger" : choice.action === "start" ? "primary" : undefined}
            disabled={choice.disabled}
            title={choice.denied ? t("calagopus.permission.missingShort") : undefined}
            onClick={() => (choice.action === "kill" ? setKill(true) : void power(choice.action))}
          >
            {t(`calagopus.power.${choice.action}`)}
          </Button>
        ))}
      </div>
      <div className="rv-row-wrap">
        <Button
          small
          kind="ghost"
          icon={favorite ? "starFilled" : "star"}
          onClick={run(() => setFavorite(target.panelId, server.uuid, !favorite))}
        >
          {favorite ? t("calagopus.server.unfavorite") : t("calagopus.server.favorite")}
        </Button>
        <Button
          small
          kind="ghost"
          icon="external"
          onClick={run(() => openWebPanel(target.panelId, server.uuidShort, panelSectionFor(section)))}
        >
          {t("calagopus.webPanel.openInRavelon")}
        </Button>
        {surface === "page" ? (
          <Button
            small
            kind="ghost"
            icon="pane"
            onClick={run(() => openServerPane(target, section === "users" || section === "network" ? "overview" : section))}
          >
            {t("calagopus.openInWorkspace")}
          </Button>
        ) : (
          <Button small kind="ghost" icon="server" onClick={run(() => openServerPage(target, section))}>
            {t("calagopus.openFullView")}
          </Button>
        )}
        {nodeHost ? (
          <Button small kind="ghost" icon="terminal" onClick={run(() => openNodeSsh(nodeHost))}>
            {t("calagopus.node.openSsh")}
          </Button>
        ) : server.nodeUuid ? (
          <Button small kind="ghost" icon="link" onClick={() => setLinking(true)}>
            {t("calagopus.node.link")}
          </Button>
        ) : null}
        <Button small kind="ghost" icon="refresh" label={t("calagopus.refresh")} onClick={onRefresh} />
      </div>
      {banner ? (
        <Banner tone={phase === "installing" || phase === "restoring" || phase === "transferring" ? "info" : "err"}>{t(banner)}</Banner>
      ) : null}
      {error ? <Banner tone="err">{error}</Banner> : null}
      {kill ? (
        <Confirm
          title={t("calagopus.power.killTitle", { name: server.name })}
          body={t("calagopus.power.killBody")}
          confirm={t("calagopus.power.kill")}
          danger
          onClose={() => setKill(false)}
          onConfirm={() => power("kill")}
        />
      ) : null}
      {linking && server.nodeUuid ? (
        <NodeLinkDialog
          nodeName={server.nodeName}
          sftpHost={server.sftpHost}
          currentHost={nodeHost}
          onClose={() => setLinking(false)}
          onLink={(hostId) => linkNode(target.panelId, server.nodeUuid as string, hostId)}
        />
      ) : null}
    </div>
  );
}

/** Switches to another server of the loaded lists, keeping the section. */
function ServerSwitcher({ target }: { target: ServerTarget }) {
  const { t } = useT();
  const lists = useStore(store, (state) => state.lists);
  const panels = useStore(store, (state) => state.panels);
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const out: ServerTarget[] = [];
    for (const panel of panels) {
      for (const server of lists[panel.id]?.servers ?? []) {
        if (server.uuid === target.server) continue;
        if (needle && !`${server.name} ${server.uuidShort}`.toLowerCase().includes(needle)) continue;
        out.push({ panelId: panel.id, server: server.uuid, name: server.name, uuidShort: server.uuidShort });
        if (out.length >= 30) return out;
      }
    }
    return out;
  }, [lists, panels, query, target.server]);
  return (
    <div className="rv-stack" style={{ gap: 4 }}>
      <div className="rv-list-group">{t("calagopus.switcher.label")}</div>
      <input
        className="rv-input"
        type="search"
        value={query}
        placeholder={t("calagopus.switcher.search")}
        aria-label={t("calagopus.switcher.search")}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="rv-list rv-scroll" style={{ maxHeight: 200 }}>
        {matches.length ? (
          matches.map((item) => (
            <button
              key={`${item.panelId}/${item.server}`}
              type="button"
              className="rv-list-item rv-small"
              onClick={() => switchServer(item)}
            >
              <Icon name="server" size={12} />
              <span className="rv-truncate">{item.name}</span>
            </button>
          ))
        ) : (
          <p className="rv-small rv-dim">{t("calagopus.switcher.empty")}</p>
        )}
      </div>
    </div>
  );
}
