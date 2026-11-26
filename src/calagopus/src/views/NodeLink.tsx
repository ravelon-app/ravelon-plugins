import { useEffect, useMemo, useState } from "react";
import { problemText, useT } from "../i18n";
import { suggestedNodeHosts } from "../model";
import { loadHosts, store, useStore } from "../store";
import { problemOf } from "../types";
import { Badge, Button, Dialog, SearchField } from "../ui";

/** Links a node to one of the saved SSH hosts (`hosts.list`); its login stays as it is. */
export function NodeLinkDialog({
  nodeName,
  sftpHost,
  currentHost,
  onClose,
  onLink,
}: {
  nodeName: string;
  sftpHost: string;
  currentHost: string | null;
  onClose: () => void;
  onLink: (hostId: string | null) => Promise<void>;
}) {
  const { t } = useT();
  const hosts = useStore(store, (state) => state.hosts);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(currentHost);
  const [error, setError] = useState("");
  useEffect(() => {
    void loadHosts(true);
  }, []);
  const suggested = useMemo(
    () => new Set(suggestedNodeHosts({ sftpHost, nodeName }, hosts ?? []).map((host) => host.id)),
    [hosts, sftpHost, nodeName],
  );
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (hosts ?? [])
      .filter((host) => !needle || `${host.name} ${host.hostname} ${host.group}`.toLowerCase().includes(needle))
      .sort((a, b) => Number(suggested.has(b.id)) - Number(suggested.has(a.id)) || a.name.localeCompare(b.name));
  }, [hosts, query, suggested]);
  const save = async (hostId: string | null) => {
    try {
      await onLink(hostId);
      onClose();
    } catch (problem) {
      setError(problemText(t, problemOf(problem), String(problem)));
    }
  };
  return (
    <Dialog
      title={t("calagopus.node.linkTitle", { node: nodeName })}
      subtitle={t("calagopus.node.linkSubtitle")}
      onClose={onClose}
      actions={
        <>
          {currentHost ? (
            <Button kind="ghost" onClick={() => void save(null)}>
              {t("calagopus.node.unlink")}
            </Button>
          ) : null}
          <span className="rv-spacer" />
          <Button onClick={onClose}>{t("calagopus.cancel")}</Button>
          <Button kind="primary" disabled={!chosen || chosen === currentHost} onClick={() => void save(chosen)}>
            {chosen
              ? t("calagopus.node.linkHost", { host: hosts?.find((host) => host.id === chosen)?.name ?? "" })
              : t("calagopus.node.link")}
          </Button>
        </>
      }
    >
      <SearchField value={query} onChange={setQuery} label={t("calagopus.node.search")} />
      {hosts && !hosts.length ? <p className="rv-muted">{t("calagopus.node.noHosts")}</p> : null}
      {hosts?.length && !shown.length ? <p className="rv-muted">{t("calagopus.node.noMatch")}</p> : null}
      <div className="rv-list rv-scroll" role="listbox" aria-label={t("calagopus.node.pick")} style={{ maxHeight: 280 }}>
        {shown.map((host) => (
          <button
            key={host.id}
            type="button"
            role="option"
            aria-selected={chosen === host.id}
            className="rv-list-item"
            onClick={() => setChosen(host.id)}
            onDoubleClick={() => void save(host.id)}
          >
            <span className="rv-grow rv-stack" style={{ gap: 0 }}>
              <span className="rv-truncate">{host.name}</span>
              <span className="rv-small rv-dim rv-mono rv-truncate">{host.hostname}</span>
            </span>
            {suggested.has(host.id) ? <Badge tone="accent">{t("calagopus.node.suggested")}</Badge> : null}
          </button>
        ))}
      </div>
      {error ? <p className="rv-error">{error}</p> : null}
    </Dialog>
  );
}
