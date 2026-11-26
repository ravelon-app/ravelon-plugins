import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { parseAnsi, plainText } from "../../ansi";
import { clearLines, hold, lines, reconnect, sendCommand, useConsole } from "../../hub";
import { problemText, useT } from "../../i18n";
import { consoleInput, serverPhase } from "../../model";
import type { ServerTarget } from "../../nav";
import { liveKey, store, useStore } from "../../store";
import type { GameServer } from "../../types";
import { Banner, Button } from "../../ui";

const MAX_HISTORY = 100;
const SHOWN_LINES = 2_000;

/**
 * The live console: Wings' output with its colours, read-only, and one
 * explicit command line under it. Nothing typed into the output goes to
 * the server.
 */
export function ConsoleSection({ target, server }: { target: ServerTarget; server: GameServer }) {
  const { t } = useT();
  useEffect(() => hold(target.panelId, server.uuid), [target.panelId, server.uuid]);
  const snapshot = useConsole(target.panelId, server.uuid);
  const live = useStore(store, (state) => state.live[liveKey(target.panelId, server.uuid)]);
  const phase = serverPhase(server, snapshot.state ?? live);
  const input = consoleInput(phase, server.permissions, snapshot.phase === "connected");
  const output = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [command, setCommand] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(snapshot.denied);
  const [error, setError] = useState("");
  // Follows new output while the view is at the bottom.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `snapshot.revision` is the trigger
  useLayoutEffect(() => {
    const element = output.current;
    if (element && follow.current) element.scrollTop = element.scrollHeight;
  }, [snapshot.revision]);

  const all = lines(target.panelId, server.uuid);
  const shown = all.length > SHOWN_LINES ? all.slice(all.length - SHOWN_LINES) : all;
  const firstIndex = all.length - shown.length;

  const send = async () => {
    const text = command.trim();
    if (!text || input !== "ready") return;
    setError("");
    try {
      await sendCommand(target.panelId, server.uuid, command);
      setHistory((list) => [...list.filter((item) => item !== command), command].slice(-MAX_HISTORY));
      setCommand("");
      setCursor(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    }
  };

  const placeholder =
    input === "ready"
      ? t("calagopus.console.placeholder")
      : input === "readOnly"
        ? t("calagopus.console.readOnly")
        : input === "offline"
          ? t("calagopus.console.offline")
          : t("calagopus.console.disconnected");

  return (
    <div className="rv-stack" style={{ flex: "1 1 auto", minHeight: 0, gap: 0 }}>
      {snapshot.phase === "reconnecting" ? <Banner tone="warn">{t("calagopus.console.reconnecting")}</Banner> : null}
      {snapshot.phase === "closed" ? (
        <Banner
          tone={snapshot.problem ? "err" : undefined}
          action={
            <Button small onClick={() => reconnect(target.panelId, server.uuid)}>
              {t("calagopus.console.connect")}
            </Button>
          }
        >
          {snapshot.problem
            ? t("calagopus.console.closedBecause", { reason: problemText(t, snapshot.problem) })
            : t("calagopus.console.closed")}
        </Banner>
      ) : null}
      {snapshot.denied > dismissed ? (
        <Banner
          tone="warn"
          action={
            <Button small kind="ghost" icon="close" label={t("calagopus.pane.close")} onClick={() => setDismissed(snapshot.denied)} />
          }
        >
          {t("calagopus.console.denied")}
        </Banner>
      ) : null}
      <div
        ref={output}
        className="rv-mono rv-scroll"
        role="log"
        aria-label={t("calagopus.console.output")}
        aria-live="off"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the output scrolls with the keyboard
        tabIndex={0}
        style={{
          flex: "1 1 auto",
          minHeight: 160,
          padding: "8px 12px",
          background: "var(--bg)",
          fontSize: "var(--fs-xs)",
          lineHeight: 1.5,
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
        }}
        onScroll={(event) => {
          const element = event.currentTarget;
          follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
        }}
        onCopy={(event) => {
          const selection = window.getSelection()?.toString();
          if (selection) {
            event.clipboardData.setData("text/plain", plainText(selection));
            event.preventDefault();
          }
        }}
      >
        {snapshot.phase === "connecting" && !shown.length ? <span className="rv-dim">{t("calagopus.loading")}</span> : null}
        {shown.map((line, index) => (
          <div key={firstIndex + index}>
            {parseAnsi(line).map((run, part) => (
              <span
                key={part}
                style={{
                  color: run.color,
                  background: run.background,
                  fontWeight: run.bold ? 600 : undefined,
                  opacity: run.dim ? 0.7 : undefined,
                  fontStyle: run.italic ? "italic" : undefined,
                  textDecoration: run.underline ? "underline" : undefined,
                }}
              >
                {run.text}
              </span>
            ))}
            {line === "" ? " " : null}
          </div>
        ))}
      </div>
      <form
        className="rv-row"
        style={{ padding: 8, borderTop: "1px solid var(--line)", background: "var(--bg-panel)" }}
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <span className="rv-mono rv-dim" aria-hidden="true">
          &gt;
        </span>
        <input
          className="rv-input rv-mono"
          value={command}
          disabled={input !== "ready"}
          placeholder={placeholder}
          aria-label={t("calagopus.console.command")}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setCommand(event.target.value);
            setCursor(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp" && history.length) {
              event.preventDefault();
              const next = cursor === null ? history.length - 1 : Math.max(0, cursor - 1);
              setCursor(next);
              setCommand(history[next]);
            } else if (event.key === "ArrowDown" && cursor !== null) {
              event.preventDefault();
              const next = cursor + 1;
              if (next >= history.length) {
                setCursor(null);
                setCommand("");
              } else {
                setCursor(next);
                setCommand(history[next]);
              }
            }
          }}
        />
        <Button type="submit" small kind="primary" disabled={input !== "ready" || !command.trim()}>
          {t("calagopus.console.send")}
        </Button>
        <Button small kind="ghost" onClick={() => clearLines(target.panelId, server.uuid)}>
          {t("calagopus.console.clear")}
        </Button>
      </form>
      {error ? (
        <p className="rv-error rv-small" style={{ padding: "0 8px 8px" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
