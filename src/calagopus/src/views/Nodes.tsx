import { useEffect, useMemo, useState } from "react";
import { openNodeSsh } from "../actions";
import { checkSocketUrl, socketGrantOrigin } from "../checks";
import { allowNodeOrigins } from "../hub";
import { useT } from "../i18n";
import { coverage, type NodeSummary, summarizeNodes } from "../inventory";
import { nav } from "../nav";
import { client, linkNode, loadHosts, store, useStore } from "../store";
import { Badge, Button, Empty, Icon } from "../ui";
import { NodeLinkDialog } from "./NodeLink";

/**
 * Nodes your servers run on, by panel (the client API has no node list, so
 * the panel may have more), with server counts, problems, maintenance and
 * the SSH host each is linked to.
 */
export function NodesView() {
  const { t } = useT();
  const panels = useStore(store, (state) => state.panels);
  const lists = useStore(store, (state) => state.lists);
  const hosts = useStore(store, (state) => state.hosts);
  const [linking, setLinking] = useState<NodeSummary | null>(null);
  const [allowing, setAllowing] = useState<"idle" | "busy" | string>("idle");
  useEffect(() => {
    void loadHosts();
  }, []);
  const nodes = useMemo(
    () => summarizeNodes(panels, lists, (id) => !hosts || hosts.some((host) => host.id === id)),
    [panels, lists, hosts],
  );
  const cover = coverage(
    panels.map((panel) => panel.id),
    lists,
  );
  const hostName = (id: string | null) => (id ? (hosts?.find((host) => host.id === id)?.name ?? id) : "");

  /** One ticket per node tells its Wings address; then one dialog asks for all of them. */
  const allowConsoles = async () => {
    setAllowing("busy");
    const origins = new Set<string>();
    for (const node of nodes) {
      const server = lists[node.panelId]?.servers.find(
        (item) => (item.nodeUuid ?? item.nodeName) === (node.nodeUuid ?? node.name) && !item.suspended && !item.status,
      );
      if (!server) continue;
      try {
        const ticket = await client(node.panelId).websocket(server.uuid);
        origins.add(socketGrantOrigin(checkSocketUrl(ticket.url)));
      } catch {
        // A node whose console the key may not open is left out.
      }
    }
    const granted = origins.size ? await allowNodeOrigins([...origins]).catch(() => []) : [];
    setAllowing(t("calagopus.nodes.allowed", { count: granted.length }));
  };

  if (!nodes.length) return <Empty title={t("calagopus.nodes.title")} hint={t("calagopus.nodes.known")} />;
  const many = panels.length > 1;
  return (
    <div className="rv-stack" style={{ padding: "12px 16px" }}>
      <div className="rv-row">
        <h1 className="rv-title rv-grow">{t("calagopus.nodes.title")}</h1>
        <Button small icon="terminal" disabled={allowing === "busy"} onClick={() => void allowConsoles()}>
          {t("calagopus.nodes.allowConsoles")}
        </Button>
      </div>
      <p className="rv-small rv-muted">{t("calagopus.nodes.known")}</p>
      {!cover.complete ? (
        <p className="rv-small rv-dim">{t("calagopus.nodes.partial", { loaded: cover.loaded, total: cover.total })}</p>
      ) : null}
      {allowing !== "idle" && allowing !== "busy" ? (
        <p className="rv-small rv-dim" role="status">
          {allowing}
        </p>
      ) : null}
      <p className="rv-hint">{t("calagopus.nodes.allowConsolesHint")}</p>
      <table className="rv-table">
        <thead>
          <tr>
            <th>{t("calagopus.overview.node")}</th>
            {many ? <th>{t("calagopus.page.panels")}</th> : null}
            <th>{t("calagopus.overview.location")}</th>
            <th>{t("calagopus.page.servers")}</th>
            <th>SSH</th>
          </tr>
        </thead>
        <tbody>
          {nodes.map((node) => (
            <tr key={node.key}>
              <td>
                <button
                  type="button"
                  className="rv-btn rv-btn-ghost rv-btn-sm"
                  onClick={() => nav.set({ scope: { kind: "node", panelId: node.panelId, key: node.key } })}
                >
                  <Icon name="server" size={12} />
                  <span className="rv-strong">{node.name}</span>
                  {node.sameName && node.shortId ? <span className="rv-mono rv-dim rv-tiny">{node.shortId}</span> : null}
                </button>
                {node.maintenance ? <Badge tone="warn">{t("calagopus.nodes.maintenance")}</Badge> : null}
              </td>
              {many ? <td className="rv-muted">{node.panelLabel}</td> : null}
              <td className="rv-muted">{node.location}</td>
              <td>
                {node.partial
                  ? t("calagopus.nodes.serversAtLeast", { count: node.servers })
                  : t("calagopus.nodes.servers", { count: node.servers })}
                {node.problems ? (
                  <>
                    {" "}
                    <Badge tone="err">{t("calagopus.nodes.problems", { count: node.problems })}</Badge>
                  </>
                ) : null}
              </td>
              <td>
                <div className="rv-row">
                  {node.hostId ? (
                    <Button small icon="terminal" onClick={() => void openNodeSsh(node.hostId as string).catch(() => {})}>
                      {hostName(node.hostId)}
                    </Button>
                  ) : null}
                  {node.linkMissing ? <span className="rv-small rv-error">{t("calagopus.nodes.linkMissing")}</span> : null}
                  {node.nodeUuid ? (
                    <Button small kind="ghost" icon="link" onClick={() => setLinking(node)}>
                      {node.hostId || node.linkMissing ? t("calagopus.nodes.relink") : t("calagopus.nodes.link")}
                    </Button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {linking?.nodeUuid ? (
        <NodeLinkDialog
          nodeName={linking.name}
          sftpHost={linking.sftpHost}
          currentHost={linking.hostId}
          onClose={() => setLinking(null)}
          onLink={(hostId) => linkNode(linking.panelId, linking.nodeUuid as string, hostId)}
        />
      ) : null}
    </div>
  );
}
