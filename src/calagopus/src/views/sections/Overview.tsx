import { useEffect, useState } from "react";
import { copyAddress } from "../../actions";
import { directory, loadCapacity, loadSubusers, refused } from "../../directory";
import { hold, useConsole } from "../../hub";
import { formatBytes, formatDuration, useT } from "../../i18n";
import { cores, limitBytes } from "../../labels";
import { percentOf, serverPhase, usageTone } from "../../model";
import type { ServerTarget } from "../../nav";
import { aliasTarget, connectAddress, may } from "../../people";
import { client, liveKey, store, useStore } from "../../store";
import { type AllocationList, type GameServer, problemOf, type Resources } from "../../types";
import { Badge, Button, Icon, Meter } from "../../ui";

/**
 * The server at a glance: the address players join, the limits beside
 * current usage (live from the console, else one reading; nothing while it
 * is off), its node and who else has access.
 */
export function OverviewSection({ target, server, onUsers }: { target: ServerTarget; server: GameServer; onUsers?: () => void }) {
  const { t, locale } = useT();
  const address = connectAddress(server.allocation);
  const alias = aliasTarget(server.allocation);
  const live = useStore(store, (state) => state.live[liveKey(target.panelId, server.uuid)]);
  const admin = useStore(store, (state) => Boolean(state.panels.find((panel) => panel.id === target.panelId)?.admin));
  const holdConsole = may(server, "control.read-console") && !server.suspended;
  useEffect(() => (holdConsole ? hold(target.panelId, server.uuid) : undefined), [target.panelId, server.uuid, holdConsole]);
  const consoleState = useConsole(target.panelId, server.uuid);
  const [reading, setReading] = useState<Resources | null | "failed">(null);
  const phase = serverPhase(server, consoleState.state ?? live);
  const stats = consoleState.stats ?? (reading && reading !== "failed" ? reading : null);

  // One reading when the server is opened; the console takes over once it streams.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberate
  useEffect(() => {
    if (consoleState.stats || server.suspended) return;
    let active = true;
    client(target.panelId)
      .resources(server.uuid)
      .then((value) => active && setReading(value))
      .catch(() => active && setReading("failed"));
    return () => {
      active = false;
    };
  }, [target.panelId, server.uuid]);

  const capacityKey = `${target.panelId}/${server.nodeUuid}`;
  const capacity = useStore(directory, (state) => state.capacity[capacityKey]);
  useEffect(() => {
    if (admin && server.nodeUuid) void loadCapacity(target.panelId, server.nodeUuid);
  }, [admin, target.panelId, server.nodeUuid]);
  const subusers = useStore(directory, (state) => state.subusers[`${target.panelId}/${server.uuid}`]);
  const readUsers = may(server, "subusers.read");
  useEffect(() => {
    if (readUsers) void loadSubusers(target.panelId, server.uuid);
  }, [target.panelId, server.uuid, readUsers]);

  const running = phase === "running" || phase === "starting" || phase === "stopping";
  const row = (label: string, limit: string, now: string | null, percent: number | null) => (
    <tr>
      <th scope="row">{label}</th>
      <td>{limit}</td>
      <td>
        {now ?? "–"}
        {percent !== null ? (
          <Meter percent={percent} tone={usageTone(percent) === "danger" ? "err" : usageTone(percent) === "warning" ? "warn" : undefined} />
        ) : null}
      </td>
    </tr>
  );
  const cpuPercent = stats && server.limits.cpu > 0 ? percentOf(stats.cpuAbsolute, server.limits.cpu) : null;
  const memoryPercent = stats ? percentOf(stats.memoryBytes, server.limits.memory * 1024 * 1024) : null;
  const diskPercent = stats ? percentOf(stats.diskBytes, server.limits.disk * 1024 * 1024) : null;

  return (
    <div className="rv-stack" style={{ gap: 12 }}>
      <section className="rv-section" aria-label={t("calagopus.overview.connect")}>
        <h2 className="rv-heading">{t("calagopus.overview.connect")}</h2>
        {address ? (
          <div className="rv-row-wrap">
            <span className="rv-mono rv-strong" style={{ fontSize: "var(--fs-md)" }}>
              {address}
            </span>
            <Button small icon="copy" onClick={() => void copyAddress(address).catch(() => {})}>
              {t("calagopus.server.copyAddress")}
            </Button>
            {alias ? <span className="rv-small rv-dim">{t("calagopus.overview.aliasOf", { address: alias })}</span> : null}
          </div>
        ) : (
          <p className="rv-muted">{t("calagopus.overview.noAddress")}</p>
        )}
        <p className="rv-hint">{t("calagopus.overview.connectHint")}</p>
      </section>

      <section className="rv-section" aria-label={t("calagopus.overview.resources")}>
        <h2 className="rv-heading">{t("calagopus.overview.resources")}</h2>
        <table className="rv-table">
          <thead>
            <tr>
              <th />
              <th>{t("calagopus.overview.limit")}</th>
              <th>{t("calagopus.overview.now")}</th>
            </tr>
          </thead>
          <tbody>
            {row(
              t("calagopus.overview.cpu"),
              server.limits.cpu > 0
                ? t("calagopus.overview.cores", { cores: cores(server.limits.cpu, locale) })
                : t("calagopus.limits.unlimited"),
              stats && running
                ? t("calagopus.overview.cpuNow", { percent: stats.cpuAbsolute.toLocaleString(locale, { maximumFractionDigits: 1 }) })
                : null,
              running ? cpuPercent : null,
            )}
            {row(
              t("calagopus.overview.memory"),
              limitBytes(server.limits.memory, t, locale),
              stats && running ? formatBytes(stats.memoryBytes, locale) : null,
              running ? memoryPercent : null,
            )}
            {row(
              t("calagopus.overview.swap"),
              server.limits.swap === 0
                ? t("calagopus.overview.noSwap")
                : server.limits.swap < 0
                  ? t("calagopus.limits.unlimited")
                  : limitBytes(server.limits.swap, t, locale),
              null,
              null,
            )}
            {row(
              t("calagopus.overview.disk"),
              limitBytes(server.limits.disk, t, locale),
              stats ? formatBytes(stats.diskBytes, locale) : null,
              diskPercent,
            )}
            {stats && running ? (
              <>
                <tr>
                  <th scope="row">{t("calagopus.overview.network")}</th>
                  <td />
                  <td>
                    {t("calagopus.overview.traffic", {
                      rx: formatBytes(stats.network.rxBytes, locale),
                      tx: formatBytes(stats.network.txBytes, locale),
                    })}
                  </td>
                </tr>
                <tr>
                  <th scope="row">{t("calagopus.overview.uptime")}</th>
                  <td />
                  <td>{formatDuration(stats.uptime / 1000)}</td>
                </tr>
              </>
            ) : null}
          </tbody>
        </table>
        <p className="rv-hint">
          {consoleState.stats
            ? t("calagopus.overview.usageLive")
            : !running && phase !== "unknown"
              ? t("calagopus.overview.usageOffline")
              : reading === "failed"
                ? t("calagopus.overview.usageUnavailable")
                : ""}
        </p>
      </section>

      <section className="rv-section" aria-label={t("calagopus.overview.node")}>
        <h2 className="rv-heading">{t("calagopus.overview.node")}</h2>
        <dl className="rv-stack" style={{ gap: 4, margin: 0 }}>
          <div className="rv-row">
            <dt className="rv-label" style={{ width: 120 }}>
              {t("calagopus.overview.node")}
            </dt>
            <dd style={{ margin: 0 }}>
              {server.nodeName} {server.nodeMaintenance ? <Badge tone="warn">{t("calagopus.nodes.maintenance")}</Badge> : null}
            </dd>
          </div>
          <div className="rv-row">
            <dt className="rv-label" style={{ width: 120 }}>
              {t("calagopus.overview.location")}
            </dt>
            <dd style={{ margin: 0 }}>{server.location || "–"}</dd>
          </div>
          <div className="rv-row">
            <dt className="rv-label" style={{ width: 120 }}>
              {t("calagopus.overview.sftp")}
            </dt>
            <dd className="rv-mono" style={{ margin: 0 }}>
              {server.sftpHost ? `${server.sftpHost}:${server.sftpPort}` : "–"}
            </dd>
          </div>
          {admin && capacity?.phase === "ready" ? (
            <div className="rv-row">
              <dt className="rv-label" style={{ width: 120 }}>
                {t("calagopus.overview.capacity")}
              </dt>
              <dd style={{ margin: 0 }}>
                {t("calagopus.overview.capacityLine", {
                  servers: capacity.value.allocated.servers,
                  memory: limitBytes(capacity.value.allocated.memory, t, locale),
                  memoryLimit: limitBytes(capacity.value.limits.memory, t, locale),
                  disk: limitBytes(capacity.value.allocated.disk, t, locale),
                  diskLimit: limitBytes(capacity.value.limits.disk, t, locale),
                })}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className="rv-section" aria-label={t("calagopus.overview.people")}>
        <div className="rv-row">
          <h2 className="rv-heading rv-grow">{t("calagopus.overview.people")}</h2>
          {onUsers ? (
            <Button small kind="ghost" icon="users" onClick={onUsers}>
              {t("calagopus.panelSection.subusers")}
            </Button>
          ) : null}
        </div>
        <p className="rv-muted">{server.owner ? t("calagopus.overview.youOwn") : t("calagopus.overview.youShare")}</p>
        {refused(subusers) ? (
          <p className="rv-small rv-dim">{t("calagopus.people.denied")}</p>
        ) : subusers?.phase === "ready" ? (
          subusers.value.length ? (
            <ul className="rv-list">
              {subusers.value.map((user) => (
                <li key={user.uuid} className="rv-row rv-small" style={{ padding: "2px 0" }}>
                  <Icon name="users" size={12} />
                  <span>{user.username}</span>
                  <span className="rv-dim">{t("calagopus.people.permissions", { count: user.permissions.length })}</span>
                  {user.twoFactor ? <Badge tone="ok">{t("calagopus.people.twoFactor")}</Badge> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rv-small rv-dim">{t("calagopus.people.none")}</p>
          )
        ) : null}
      </section>
    </div>
  );
}

/** Every port of the server, the primary one first (`allocations.read`). */
export function usePorts(target: ServerTarget, server: GameServer) {
  const [ports, setPorts] = useState<AllocationList | "denied" | "failed" | null>(null);
  useEffect(() => {
    let active = true;
    client(target.panelId)
      .allocations(server.uuid)
      .then((list) => active && setPorts(list))
      .catch((error) => active && setPorts(problemOf(error) === "forbidden" ? "denied" : "failed"));
    return () => {
      active = false;
    };
  }, [target.panelId, server.uuid]);
  return ports;
}
