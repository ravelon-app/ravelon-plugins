import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { copyAddress, openServerPane } from "../actions";
import { useT } from "../i18n";
import { limitsText, PHASE_LABEL, toneOf } from "../labels";
import { phaseTone, serverPhase } from "../model";
import { connectAddress } from "../people";
import { liveKey, setFavorite, store, useStore } from "../store";
import type { GameServer } from "../types";
import { Badge, Button, Dot, Icon } from "../ui";

export interface Entry {
  panelId: string;
  server: GameServer;
}

const ROW = 52;
const OVERSCAN = 8;

/**
 * The servers as rows; only the rows in view are rendered, so tens of
 * thousands stay fast. Arrow keys, Page Up/Down, Home and End walk the
 * whole list; Enter opens the selected server.
 */
export function ServerList({
  entries,
  onOpen,
  showPanel,
  initialScroll = 0,
  onScroll,
  compact,
}: {
  entries: Entry[];
  onOpen: (entry: Entry) => void;
  showPanel: boolean;
  initialScroll?: number;
  onScroll?: (top: number) => void;
  compact?: boolean;
}) {
  const { t } = useT();
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(initialScroll);
  const [height, setHeight] = useState(600);
  const [selected, setSelected] = useState(0);

  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = initialScroll;
  }, [initialScroll]);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (selected >= entries.length) setSelected(Math.max(0, entries.length - 1));
  }, [entries.length, selected]);

  const first = Math.max(0, Math.floor(top / ROW) - OVERSCAN);
  const last = Math.min(entries.length, Math.ceil((top + height) / ROW) + OVERSCAN);
  const shown = entries.slice(first, last);

  const move = (index: number) => {
    const next = Math.max(0, Math.min(entries.length - 1, index));
    setSelected(next);
    const element = box.current;
    if (!element) return;
    if (next * ROW < element.scrollTop) element.scrollTop = next * ROW;
    else if ((next + 1) * ROW > element.scrollTop + element.clientHeight) element.scrollTop = (next + 1) * ROW - element.clientHeight;
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    const page = Math.max(1, Math.floor(height / ROW) - 1);
    const targets: Record<string, number> = {
      ArrowDown: selected + 1,
      ArrowUp: selected - 1,
      PageDown: selected + page,
      PageUp: selected - page,
      Home: 0,
      End: entries.length - 1,
    };
    if (event.key in targets) {
      event.preventDefault();
      move(targets[event.key]);
    } else if (event.key === "Enter" && entries[selected]) {
      event.preventDefault();
      onOpen(entries[selected]);
    }
  };

  return (
    <div
      ref={box}
      className="rv-scroll"
      style={{ flex: "1 1 auto", position: "relative", outline: "none" }}
      tabIndex={0}
      role="listbox"
      aria-label={t("calagopus.page.servers")}
      aria-activedescendant={entries[selected] ? `srv-${entries[selected].panelId}-${entries[selected].server.uuid}` : undefined}
      onKeyDown={onKey}
      onScroll={(event) => {
        const value = event.currentTarget.scrollTop;
        setTop(value);
        onScroll?.(value);
      }}
    >
      <div style={{ height: entries.length * ROW, position: "relative" }}>
        {shown.map((entry, offset) => {
          const index = first + offset;
          return (
            <Row
              key={`${entry.panelId}/${entry.server.uuid}`}
              entry={entry}
              top={index * ROW}
              selected={index === selected}
              showPanel={showPanel}
              compact={compact}
              onOpen={() => {
                setSelected(index);
                onOpen(entry);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function Row({
  entry,
  top,
  selected,
  showPanel,
  compact,
  onOpen,
}: {
  entry: Entry;
  top: number;
  selected: boolean;
  showPanel: boolean;
  compact?: boolean;
  onOpen: () => void;
}) {
  const { t, locale } = useT();
  const { server, panelId } = entry;
  const live = useStore(store, (state) => state.live[liveKey(panelId, server.uuid)]);
  const panel = useStore(store, (state) => state.panels.find((item) => item.id === panelId));
  const favorite = Boolean(panel?.favorites.includes(server.uuid));
  const phase = serverPhase(server, live);
  const address = connectAddress(server.allocation);
  const target = { panelId, server: server.uuid, name: server.name, uuidShort: server.uuidShort };
  return (
    <div
      id={`srv-${panelId}-${server.uuid}`}
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      className="rv-list-item"
      style={{ position: "absolute", top, left: 0, right: 0, height: 52, borderRadius: 0, borderBottom: "1px solid var(--line)" }}
      onClick={onOpen}
      onKeyDown={() => {}}
    >
      {!compact ? (
        <Button
          small
          kind="ghost"
          icon={favorite ? "starFilled" : "star"}
          label={favorite ? t("calagopus.server.unfavorite") : t("calagopus.server.favorite")}
          onClick={(event) => {
            event.stopPropagation();
            void setFavorite(panelId, server.uuid, !favorite).catch(() => {});
          }}
        />
      ) : null}
      <Dot tone={toneOf(phaseTone(phase))} />
      <div className="rv-grow rv-stack" style={{ gap: 0 }}>
        <div className="rv-row">
          <span className="rv-truncate rv-strong">{server.name}</span>
          <span className="rv-dim rv-mono rv-tiny">{server.uuidShort}</span>
          {!server.owner ? <Badge>{t("calagopus.owner.shared")}</Badge> : null}
          {showPanel && panel ? <Badge tone="accent">{panel.label}</Badge> : null}
        </div>
        <div className="rv-row rv-small rv-dim">
          <span>{t(PHASE_LABEL[phase])}</span>
          {!compact ? <span className="rv-truncate">· {limitsText(server.limits, t, locale)}</span> : null}
          <span className="rv-truncate">· {server.nodeName}</span>
        </div>
      </div>
      {address && !compact ? (
        <button
          type="button"
          className="rv-btn rv-btn-sm rv-btn-ghost rv-mono"
          title={t("calagopus.address.copy", { address })}
          aria-label={t("calagopus.address.copy", { address })}
          onClick={(event) => {
            event.stopPropagation();
            void copyAddress(address).catch(() => {});
          }}
        >
          {address} <Icon name="copy" size={12} />
        </button>
      ) : null}
      <Button
        small
        kind="ghost"
        icon="pane"
        label={t("calagopus.openInWorkspace")}
        onClick={(event) => {
          event.stopPropagation();
          void openServerPane(target).catch(() => {});
        }}
      />
    </div>
  );
}
