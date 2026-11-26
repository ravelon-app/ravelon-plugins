import { useCallback, useEffect, useState } from "react";
import { openWebPanel } from "../../actions";
import { onBackup } from "../../hub";
import { formatBytes, formatDate, problemText, useT } from "../../i18n";
import { backupState } from "../../model";
import type { ServerTarget } from "../../nav";
import { may } from "../../people";
import { client } from "../../store";
import { type BackupList, type GameServer, type Problem, problemOf } from "../../types";
import { Badge, Button, Dialog, Empty, Field, Loading, Meter } from "../../ui";

type State = { phase: "loading" } | { phase: "ready"; list: BackupList } | { phase: "error"; problem: Problem | null; message: string };

/**
 * Backups: list, create and follow progress (also of backups started
 * elsewhere) through the server's console socket. Restore, download and
 * delete open the panel's page.
 */
export function BackupsSection({ target, server }: { target: ServerTarget; server: GameServer }) {
  const { t, locale } = useT();
  const [state, setState] = useState<State>({ phase: "loading" });
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  // `revision` reloads on demand.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberate
  useEffect(() => {
    let active = true;
    client(target.panelId)
      .backups(server.uuid)
      .then((list) => active && setState({ phase: "ready", list }))
      .catch((error) => active && setState({ phase: "error", problem: problemOf(error), message: String(error) }));
    return () => {
      active = false;
    };
  }, [target.panelId, server.uuid, revision]);

  // Backup events come over the console socket, shared with the console view.
  const listen = may(server, "control.read-console") && !server.suspended;
  useEffect(() => {
    if (!listen) return;
    return onBackup(target.panelId, server.uuid, (event) => {
      if (event.phase === "progress" && event.progress !== undefined)
        setProgress((current) => ({ ...current, [event.uuid]: event.progress as number }));
      if (event.phase === "started" || event.phase === "completed" || event.phase === "deleted") reload();
    });
  }, [target.panelId, server.uuid, listen, reload]);

  if (!may(server, "backups.read")) return <Empty title={t("calagopus.backups.noAccess")} />;
  const running = state.phase === "ready" && state.list.backups.some((backup) => backupState(backup) === "running");
  return (
    <div className="rv-stack" style={{ gap: 8 }}>
      <div className="rv-row">
        <h2 className="rv-heading rv-grow">
          {t("calagopus.backups.list")}{" "}
          {state.phase === "ready" ? (
            <span className="rv-small rv-dim">{t("calagopus.backups.count", { count: state.list.total })}</span>
          ) : null}
        </h2>
        <Button small kind="ghost" icon="refresh" label={t("calagopus.refresh")} onClick={reload} />
        <Button small icon="external" onClick={() => void openWebPanel(target.panelId, server.uuidShort, "backups").catch(() => {})}>
          {t("calagopus.openInPanel")}
        </Button>
        {may(server, "backups.create") ? (
          <Button
            small
            kind="primary"
            icon="plus"
            disabled={running}
            title={running ? t("calagopus.backups.oneRunning") : undefined}
            onClick={() => setCreating(true)}
          >
            {t("calagopus.backups.create")}
          </Button>
        ) : null}
      </div>
      {notice ? (
        <p className="rv-small rv-dim" role="status">
          {notice}
        </p>
      ) : null}
      {state.phase === "loading" ? <Loading /> : null}
      {state.phase === "error" ? (
        <Empty title={t("calagopus.backups.loadFailed")} hint={problemText(t, state.problem, state.message)}>
          <Button onClick={reload}>{t("calagopus.tryAgain")}</Button>
        </Empty>
      ) : null}
      {state.phase === "ready" && !state.list.backups.length ? (
        <Empty title={t("calagopus.backups.empty")} hint={t("calagopus.backups.emptyHint")} dashed />
      ) : null}
      {state.phase === "ready" && state.list.backups.length ? (
        <table className="rv-table">
          <tbody>
            {state.list.backups.map((backup) => {
              const phase = backupState(backup);
              const percent = progress[backup.uuid] !== undefined ? Math.round(progress[backup.uuid] * 100) : null;
              return (
                <tr key={backup.uuid}>
                  <td>
                    <div className="rv-stack" style={{ gap: 2 }}>
                      <span className="rv-strong">{backup.name || backup.uuid.slice(0, 8)}</span>
                      <span className="rv-small rv-dim">{formatDate(backup.created, locale)}</span>
                    </div>
                  </td>
                  <td className="rv-small rv-dim">{phase === "done" ? formatBytes(backup.bytes, locale) : ""}</td>
                  <td style={{ minWidth: 140 }}>
                    {phase === "running" ? (
                      <div className="rv-stack" style={{ gap: 4 }}>
                        <span className="rv-small">
                          {percent !== null ? t("calagopus.backups.runningPercent", { percent }) : t("calagopus.backups.running")}
                        </span>
                        {percent !== null ? <Meter percent={percent} /> : null}
                      </div>
                    ) : phase === "done" ? (
                      <Badge tone="ok">{t("calagopus.backups.done")}</Badge>
                    ) : phase === "failed" ? (
                      <Badge tone="err">{t("calagopus.backups.failed")}</Badge>
                    ) : (
                      <Badge tone="warn">{t("calagopus.backups.deleting")}</Badge>
                    )}{" "}
                    {backup.isLocked ? <Badge tone="accent">{t("calagopus.backups.locked")}</Badge> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      {creating ? (
        <CreateBackup
          onClose={() => setCreating(false)}
          onCreate={async (name) => {
            await client(target.panelId).createBackup(server.uuid, name);
            setNotice(t("calagopus.backups.started"));
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

function CreateBackup({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string) => Promise<void> }) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await onCreate(name);
      onClose();
    } catch (problem) {
      const code = problemOf(problem);
      setError(code === "unavailable" ? t("calagopus.backups.oneRunning") : problemText(t, code, String(problem)));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t("calagopus.backups.createTitle")}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("calagopus.cancel")}</Button>
          <Button kind="primary" disabled={busy} onClick={() => void submit()}>
            {t("calagopus.backups.create")}
          </Button>
        </>
      }
    >
      <Field label={t("calagopus.backups.name")}>
        <input
          className="rv-input"
          value={name}
          maxLength={255}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void submit();
          }}
        />
      </Field>
      {error ? <p className="rv-error">{error}</p> : null}
    </Dialog>
  );
}
