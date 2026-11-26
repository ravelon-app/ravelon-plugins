import { Fragment, type ReactNode, useState } from "react";
import { type LoadHistory, MetricHistory } from "./History";
import { useT } from "./i18n";
import {
  ageText,
  formatMetricValue,
  hostStateName,
  hostTone,
  hostVitals,
  metricLevel,
  metricPercent,
  type ServiceFilter,
  serviceStateName,
  serviceTone,
  type Vital,
  visibleServices,
} from "./present";
import type { CheckmkCounts, CheckmkHostStatus, CheckmkMetric, CheckmkService } from "./types";
import { Button, Dot, Meter, SearchField, Segmented, tone } from "./ui";

interface OpenHistory {
  origin: "vital" | "service";
  serviceDescription: string;
  metricId: string;
}

/** Service state counts as small chips; zero counts other than OK are left out. */
export function Counts({ counts }: { counts: CheckmkCounts }) {
  const { t } = useT();
  const chip = (dot: "ok" | "warn" | "err" | "info" | "idle", name: string, value: number, always = false) =>
    !value && !always ? null : (
      <span className="rv-badge" style={{ gap: 6 }}>
        <Dot tone={dot} />
        <span className="rv-mono" style={{ color: "var(--fg)" }}>
          {value}
        </span>
        {name}
      </span>
    );
  return (
    <div role="group" className="rv-row-wrap" style={{ gap: 6 }} aria-label={t("checkmkPage.serviceStates")}>
      {chip("err", "CRIT", counts.crit)}
      {chip("warn", "WARN", counts.warn)}
      {chip("info", "UNKN", counts.unknown)}
      {chip("ok", "OK", counts.ok, true)}
      {chip("idle", "PEND", counts.pending)}
    </div>
  );
}

function Flags({ acknowledged, inDowntime, age }: { acknowledged: boolean; inDowntime: boolean; age?: string | null }) {
  const { t } = useT();
  if (!acknowledged && !inDowntime && !age) return null;
  return (
    <p className="rv-row-wrap rv-tiny rv-dim">
      {acknowledged ? <span>{t("checkmkPage.acknowledged")}</span> : null}
      {inDowntime ? <span>{t("checkmkPage.inDowntime")}</span> : null}
      {age ? <span>{t("checkmkPage.checkedAgo", { age })}</span> : null}
    </p>
  );
}

const levelTone = (level: "ok" | "warn" | "crit") => (level === "crit" ? "err" : level === "warn" ? "warn" : undefined);

/**
 * One host: its state, the current values it leads with, and its services
 * worst first, each opening to its metrics and their history.
 */
export function HostDetail({
  status,
  onBack,
  onConnect,
  connectLabel,
  onOpenWeb,
  loadHistory,
}: {
  status: CheckmkHostStatus;
  onBack?: () => void;
  onConnect?: () => void;
  connectLabel?: string;
  onOpenWeb?: () => void;
  loadHistory: LoadHistory;
}) {
  const { t, locale } = useT();
  const problems = status.counts.warn + status.counts.crit + status.counts.unknown;
  const [filter, setFilter] = useState<ServiceFilter>(problems ? "problems" : "all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenHistory | null>(null);
  const shown = visibleServices(status.services, filter, query);
  const { host } = status;
  const vitals = hostVitals(status.services, locale);
  const age = ageText(host.lastCheck, status.fetchedAt);

  const findMetric = (history: OpenHistory) =>
    status.services
      .find((service) => service.description === history.serviceDescription)
      ?.metrics.find((metric) => metric.metricId === history.metricId) as (CheckmkMetric & { metricId: string }) | undefined;
  const openMetric = open ? findMetric(open) : undefined;
  const toggle = (next: OpenHistory) =>
    setOpen((current) =>
      current &&
      current.origin === next.origin &&
      current.serviceDescription === next.serviceDescription &&
      current.metricId === next.metricId
        ? null
        : next,
    );
  const historyFor = (origin: OpenHistory["origin"], serviceDescription: string) =>
    open && openMetric && open.origin === origin && open.serviceDescription === serviceDescription ? (
      <MetricHistory
        key={`${open.serviceDescription}\u0000${open.metricId}`}
        serviceDescription={open.serviceDescription}
        metric={openMetric}
        load={loadHistory}
        onClose={() => setOpen(null)}
      />
    ) : null;

  return (
    <div className="rv-stack" style={{ gap: 14 }}>
      <header className="rv-stack" style={{ gap: 6 }}>
        <div className="rv-row" style={{ alignItems: "flex-start" }}>
          {onBack ? <Button small kind="ghost" icon="back" label={t("checkmkPage.back")} onClick={onBack} /> : null}
          <div className="rv-grow">
            <h2 className="rv-row rv-title">
              <Dot tone={tone(hostTone(host))} />
              <span className="rv-mono rv-truncate" title={host.name}>
                {host.name}
              </span>
              <span className="rv-small rv-muted">{hostStateName(host)}</span>
            </h2>
            <p className="rv-mono rv-small rv-dim rv-truncate">
              {[host.address, host.alias !== host.name ? host.alias : "", status.siteName].filter(Boolean).join(" · ")}
            </p>
          </div>
          <div className="rv-row-wrap" style={{ justifyContent: "flex-end" }}>
            {onConnect ? (
              <Button small icon="terminal" onClick={onConnect} title={connectLabel}>
                {t("checkmkPage.connect")}
              </Button>
            ) : null}
            {onOpenWeb ? (
              <Button small icon="external" onClick={onOpenWeb}>
                {t("checkmkPage.openInCheckmk")}
              </Button>
            ) : null}
          </div>
        </div>
        {host.pluginOutput ? <p className="rv-small rv-muted">{host.pluginOutput}</p> : null}
        <Flags acknowledged={host.acknowledged} inDowntime={host.inDowntime} age={age} />
        <Counts counts={status.counts} />
      </header>

      {vitals.length ? (
        <section className="rv-stack" aria-label={t("checkmkPage.currentValues")}>
          <h3 className="rv-label">{t("checkmkPage.currentValues")}</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 8 }}>
            {vitals.map((vital) => (
              <VitalCard
                key={vital.kind}
                vital={vital}
                open={open}
                onHistory={(metric) => toggle({ origin: "vital", serviceDescription: vital.service.description, metricId: metric })}
              />
            ))}
          </div>
          {open?.origin === "vital" ? historyFor("vital", open.serviceDescription) : null}
        </section>
      ) : null}

      <section className="rv-stack" aria-label={t("checkmkPage.services")}>
        <div className="rv-row-wrap">
          <h3 className="rv-label rv-grow">{t("checkmkPage.services")}</h3>
          <div style={{ width: 220 }}>
            <SearchField value={query} onChange={setQuery} label={t("checkmkPage.searchServices")} />
          </div>
          <Segmented<ServiceFilter>
            value={filter}
            onChange={setFilter}
            label={t("checkmkPage.services")}
            options={[
              { value: "problems", label: `${t("checkmkPage.problems")} ${problems}` },
              { value: "all", label: `${t("checkmkPage.all")} ${status.services.length}` },
            ]}
          />
        </div>
        {shown.length ? (
          <ul className="rv-list" style={{ gap: 2 }}>
            {shown.map((service) => (
              <ServiceRow
                key={service.description}
                service={service}
                fetchedAt={status.fetchedAt}
                expanded={expanded === service.description}
                onToggle={() => setExpanded((current) => (current === service.description ? null : service.description))}
                onHistory={(metric) => toggle({ origin: "service", serviceDescription: service.description, metricId: metric })}
                history={historyFor("service", service.description)}
              />
            ))}
          </ul>
        ) : (
          <p className="rv-muted">{filter === "problems" && !query ? t("checkmkPage.noProblems") : t("checkmkPage.noServices")}</p>
        )}
        {status.truncated ? <p className="rv-small rv-dim">{t("checkmkPage.truncated", { count: status.services.length })}</p> : null}
      </section>
    </div>
  );
}

function VitalCard({ vital, open, onHistory }: { vital: Vital; open: OpenHistory | null; onHistory: (metricId: string) => void }) {
  const { t } = useT();
  const label = {
    cpu: "checkmkPage.vitalCpu",
    memory: "checkmkPage.vitalMemory",
    filesystem: "checkmkPage.vitalFilesystem",
    io: "checkmkPage.vitalDiskIo",
  }[vital.kind];
  return (
    <div className="rv-card rv-stack" style={{ gap: 4 }}>
      <div className="rv-row">
        <span className="rv-label rv-grow">{t(label)}</span>
        <Dot tone={vital.level === "crit" ? "err" : vital.level === "warn" ? "warn" : "ok"} />
      </div>
      <span className="rv-mono rv-strong" style={{ fontSize: "var(--fs-lg)" }}>
        {vital.value || "–"}
      </span>
      <Meter percent={vital.percent} tone={levelTone(vital.level)} />
      {vital.detail ? <span className="rv-mono rv-small rv-dim">{vital.detail}</span> : null}
      <span className="rv-tiny rv-dim rv-truncate" title={vital.service.description}>
        {vital.kind === "filesystem" && vital.count > 1
          ? t("checkmkPage.fullestOf", { name: vital.service.description, count: vital.count })
          : vital.service.description}
        {vital.fromOutput ? ` · ${t("checkmkPage.fromOutput")}` : ""}
      </span>
      {vital.metrics.some((metric) => metric.metricId) ? (
        <div className="rv-row-wrap" style={{ gap: 4 }}>
          {vital.metrics
            .filter((metric): metric is CheckmkMetric & { metricId: string } => Boolean(metric.metricId))
            .map((metric) => (
              <Button
                key={metric.metricId}
                small
                kind={
                  open?.origin === "vital" && open.metricId === metric.metricId && open.serviceDescription === vital.service.description
                    ? "primary"
                    : "ghost"
                }
                label={t("checkmkPage.showHistory", { metric: metric.name })}
                onClick={() => onHistory(metric.metricId)}
              >
                {metric.name}
              </Button>
            ))}
        </div>
      ) : null}
    </div>
  );
}

function ServiceRow({
  service,
  fetchedAt,
  expanded,
  onToggle,
  onHistory,
  history,
}: {
  service: CheckmkService;
  fetchedAt: number;
  expanded: boolean;
  onToggle: () => void;
  onHistory: (metricId: string) => void;
  history: ReactNode;
}) {
  const { t, locale } = useT();
  const age = ageText(service.lastCheck, fetchedAt);
  return (
    <li className="rv-card" style={{ padding: "6px 10px" }}>
      <button
        type="button"
        className="rv-row"
        style={{
          width: "100%",
          background: "none",
          border: 0,
          color: "inherit",
          font: "inherit",
          padding: 0,
          cursor: "pointer",
          textAlign: "left",
        }}
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <Dot tone={tone(serviceTone(service))} />
        <span className="rv-mono rv-tiny rv-strong" style={{ width: 40 }}>
          {serviceStateName(service)}
        </span>
        <span className="rv-grow rv-stack" style={{ gap: 0 }}>
          <span className="rv-truncate">{service.description}</span>
          <span className="rv-small rv-dim rv-truncate">{service.pluginOutput}</span>
        </span>
        {service.metrics.length ? <span className="rv-tiny rv-dim">{service.metrics.length}</span> : null}
      </button>
      {expanded ? (
        <div className="rv-stack" style={{ marginTop: 8, gap: 6 }}>
          <Flags acknowledged={service.acknowledged} inDowntime={service.inDowntime} age={age} />
          {service.pluginOutput ? (
            <p className="rv-small rv-muted" style={{ whiteSpace: "pre-wrap" }}>
              {service.pluginOutput}
            </p>
          ) : null}
          {service.metrics.length ? (
            <table className="rv-table">
              <tbody>
                {service.metrics.map((metric) => {
                  const percent = metricPercent(metric);
                  const level = metricLevel(metric);
                  return (
                    <Fragment key={metric.name}>
                      <tr>
                        <td className="rv-mono rv-small">{metric.name}</td>
                        <td className="rv-mono rv-strong">{formatMetricValue(metric.value, metric.unit, locale)}</td>
                        <td style={{ width: 120 }}>
                          <Meter percent={percent} tone={levelTone(level)} />
                        </td>
                        <td className="rv-tiny rv-dim rv-mono">
                          {metric.warn !== null ? `W ${formatMetricValue(metric.warn, metric.unit, locale)}` : ""}
                          {metric.crit !== null ? ` C ${formatMetricValue(metric.crit, metric.unit, locale)}` : ""}
                        </td>
                        <td>
                          {metric.metricId ? (
                            <Button
                              small
                              kind="ghost"
                              label={t("checkmkPage.showHistory", { metric: metric.name })}
                              onClick={() => onHistory(metric.metricId as string)}
                            >
                              {t("checkmkPage.history")}
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          ) : null}
          {history}
        </div>
      ) : null}
    </li>
  );
}
