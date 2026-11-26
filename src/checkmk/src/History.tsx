import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { errorText, useT } from "./i18n";
import {
  axisTime,
  type CheckmkHistoryRange,
  chartBounds,
  formatMetricValue,
  HISTORY_RANGES,
  historyRuns,
  historyStats,
  pointTime,
  rangeLabel,
  stepLabel,
} from "./present";
import type { CheckmkHistoryRequest, CheckmkMetric, CheckmkMetricHistory, CheckmkPoint } from "./types";
import { Button, Segmented } from "./ui";

export type LoadHistory = (request: Omit<CheckmkHistoryRequest, "hostName">) => Promise<CheckmkMetricHistory>;

/** The range the last history used; the next one opens with it. */
let lastRange: CheckmkHistoryRange = HISTORY_RANGES[1];

type State = { kind: "loading" } | { kind: "ready"; history: CheckmkMetricHistory } | { kind: "error"; message: string };

const WIDTH = 600;
const HEIGHT = 160;

/**
 * The history of one metric: a range choice, the samples as a line that
 * breaks where Checkmk recorded nothing, and the last, lowest, average and
 * highest value. Loads only while open.
 */
export function MetricHistory({
  serviceDescription,
  metric,
  load,
  onClose,
}: {
  serviceDescription: string;
  metric: CheckmkMetric & { metricId: string };
  load: LoadHistory;
  onClose: () => void;
}) {
  const { t, locale } = useT();
  const [range, setRange] = useState<CheckmkHistoryRange>(lastRange);
  const [state, setState] = useState<State>({ kind: "loading" });
  const request = useRef(0);

  const fetchHistory = useCallback(async () => {
    const current = ++request.current;
    setState({ kind: "loading" });
    try {
      const history = await load({ serviceDescription, metricId: metric.metricId, rangeSeconds: range, unit: metric.unit });
      if (request.current === current) setState({ kind: "ready", history });
    } catch (error) {
      if (request.current === current) setState({ kind: "error", message: errorText(error) });
    }
  }, [load, serviceDescription, metric.metricId, metric.unit, range]);

  useEffect(() => {
    void fetchHistory();
    return () => {
      request.current += 1;
    };
  }, [fetchHistory]);

  const label = `${serviceDescription} · ${metric.name}`;
  return (
    <section aria-label={t("checkmkPage.historyOf", { metric: label })} className="rv-section" style={{ background: "var(--bg)" }}>
      <div className="rv-row-wrap">
        <h3 className="rv-heading rv-grow rv-truncate" title={label}>
          {t("checkmkPage.history")}{" "}
          <span className="rv-mono rv-muted" style={{ fontWeight: 400 }}>
            {label}
          </span>
        </h3>
        <Segmented
          value={String(range)}
          onChange={(value) => {
            lastRange = Number(value) as CheckmkHistoryRange;
            setRange(lastRange);
          }}
          label={t("checkmkPage.historyRange")}
          options={HISTORY_RANGES.map((seconds) => ({ value: String(seconds), label: rangeLabel(seconds, locale) }))}
        />
        <Button small kind="ghost" icon="close" label={t("checkmkPage.closeHistory")} onClick={onClose} />
      </div>
      {state.kind === "loading" ? (
        <p className="rv-dim" style={{ padding: "32px 0", textAlign: "center" }}>
          {t("checkmkPage.historyLoading")}
        </p>
      ) : null}
      {state.kind === "error" ? (
        <div role="alert" className="rv-row" style={{ justifyContent: "center", padding: "24px 0" }}>
          <span className="rv-muted">{state.message}</span>
          <Button small onClick={() => void fetchHistory()}>
            {t("checkmkPage.tryAgain")}
          </Button>
        </div>
      ) : null}
      {state.kind === "ready" ? <HistoryBody history={state.history} metric={metric} label={label} locale={locale} /> : null}
    </section>
  );
}

function HistoryBody({
  history,
  metric,
  label,
  locale,
}: {
  history: CheckmkMetricHistory;
  metric: CheckmkMetric;
  label: string;
  locale: string;
}) {
  const { t } = useT();
  const [hover, setHover] = useState<CheckmkPoint | null>(null);
  if (history.outcome === "unsupported")
    return (
      <p className="rv-dim" style={{ padding: "24px 0", textAlign: "center" }}>
        {t("checkmkPage.historyUnsupported")}
      </p>
    );
  const points = history.series[0]?.points ?? [];
  const stats = historyStats(points);
  const span = (
    <p className="rv-tiny rv-dim">
      {t("checkmkPage.historySpan", {
        start: pointTime(history.start, locale, history.rangeSeconds),
        end: pointTime(history.end, locale, history.rangeSeconds),
      })}
    </p>
  );
  if (history.outcome === "noData" || !stats.count) {
    return (
      <div className="rv-stack" style={{ alignItems: "center", padding: "24px 0" }}>
        <p className="rv-muted">{t("checkmkPage.historyNoData")}</p>
        {span}
      </div>
    );
  }
  const unit = history.unit;
  const format = (value: number | null) => (value === null ? "–" : formatMetricValue(value, unit, locale));
  // Level lines only when the current value is in the history's unit.
  const levels = metric.unit === unit ? [metric.warn, metric.crit] : [];
  const { low, high } = chartBounds(stats, unit, levels);
  const duration = Math.max(1, history.end - history.start);
  const x = (time: number) => ((time - history.start) / duration) * WIDTH;
  const y = (value: number) => HEIGHT - ((value - low) / (high - low)) * HEIGHT;
  const runs = historyRuns(points);
  const line = runs
    .map((run) =>
      run.length === 1
        ? `M${x(run[0].t).toFixed(1)},${y(run[0].v).toFixed(1)}h0.01`
        : run.map((point, index) => `${index ? "L" : "M"}${x(point.t).toFixed(1)},${y(point.v).toFixed(1)}`).join(""),
    )
    .join("");
  const area = runs
    .filter((run) => run.length > 1)
    .map(
      (run) =>
        `M${x(run[0].t).toFixed(1)},${y(Math.max(low, 0)).toFixed(1)}` +
        run.map((point) => `L${x(point.t).toFixed(1)},${y(point.v).toFixed(1)}`).join("") +
        `L${x(run[run.length - 1].t).toFixed(1)},${y(Math.max(low, 0)).toFixed(1)}Z`,
    )
    .join("");
  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const time = history.start + ((event.clientX - box.left) / box.width) * duration;
    const index = Math.round((time - (points[0]?.t ?? history.start)) / Math.max(1, history.step));
    setHover(points[Math.min(points.length - 1, Math.max(0, index))] ?? null);
  };
  const shown = hover ?? stats.last;
  const middle = history.start + duration / 2;
  return (
    <div className="rv-stack">
      <p className="rv-mono rv-small rv-muted" aria-live="polite">
        {shown ? (
          <>
            <span className="rv-strong" style={{ color: "var(--fg)" }}>
              {format(shown.v)}
            </span>
            {" · "}
            {pointTime(shown.t, locale, history.rangeSeconds)}
            {shown.v === null ? ` · ${t("checkmkPage.historyMissingSample")}` : ""}
          </>
        ) : null}
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: 8 }}>
        <div
          className="rv-mono rv-tiny rv-dim"
          aria-hidden="true"
          style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", textAlign: "right" }}
        >
          <span>{format(high)}</span>
          <span>{format(low)}</span>
        </div>
        <div style={{ position: "relative", height: 140 }} onPointerMove={onPointer} onPointerLeave={() => setHover(null)}>
          <svg
            role="img"
            aria-label={t("checkmkPage.historyChart", {
              metric: label,
              min: format(stats.min),
              max: format(stats.max),
              last: format(stats.last?.v ?? null),
            })}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
            style={{ width: "100%", height: "100%", overflow: "visible" }}
          >
            <line x1={0} x2={WIDTH} y1={HEIGHT} y2={HEIGHT} stroke="var(--line-strong)" vectorEffect="non-scaling-stroke" />
            <line x1={0} x2={WIDTH} y1={0} y2={0} stroke="var(--line)" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
            {levels.map((level, index) =>
              level === null || level < low || level > high ? null : (
                <line
                  key={index ? "crit" : "warn"}
                  x1={0}
                  x2={WIDTH}
                  y1={y(level)}
                  y2={y(level)}
                  stroke={index ? "var(--err)" : "var(--warn)"}
                  strokeDasharray="6 4"
                  vectorEffect="non-scaling-stroke"
                />
              ),
            )}
            <path d={area} fill="color-mix(in srgb, var(--accent) 16%, transparent)" stroke="none" />
            <path
              d={line}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={1.75}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            {hover ? (
              <line
                x1={x(hover.t)}
                x2={x(hover.t)}
                y1={0}
                y2={HEIGHT}
                stroke="var(--fg-dim)"
                strokeDasharray="2 3"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
        </div>
        <span />
        <div
          className="rv-mono rv-tiny rv-dim"
          aria-hidden="true"
          style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}
        >
          <span>{axisTime(history.start, history.rangeSeconds, locale)}</span>
          <span>{axisTime(middle, history.rangeSeconds, locale)}</span>
          <span>{axisTime(history.end, history.rangeSeconds, locale)}</span>
        </div>
      </div>
      <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8, margin: 0 }}>
        {(
          [
            ["historyLast", stats.last?.v ?? null],
            ["historyMin", stats.min],
            ["historyAvg", stats.avg],
            ["historyMax", stats.max],
          ] as const
        ).map(([key, value]) => (
          <div key={key} className="rv-card" style={{ padding: "6px 8px" }}>
            <dt className="rv-tiny rv-dim">{t(`checkmkPage.${key}`)}</dt>
            <dd className="rv-mono rv-strong" style={{ margin: 0 }}>
              {format(value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="rv-tiny rv-dim">
        {[
          t("checkmkPage.historySpan", {
            start: pointTime(history.start, locale, history.rangeSeconds),
            end: pointTime(history.end, locale, history.rangeSeconds),
          }),
          t("checkmkPage.historyStep", { interval: stepLabel(history.step, locale) }),
          stats.gaps ? t("checkmkPage.historyGaps", { count: stats.gaps }) : "",
          history.truncated ? t("checkmkPage.historyTruncated") : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  );
}
