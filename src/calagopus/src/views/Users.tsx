import { useEffect, useMemo, useState } from "react";
import { directory, loadOwners, loadUsers, refused, scanSubusers } from "../directory";
import { useT } from "../i18n";
import { enterServer } from "../nav";
import { matchPeople, may, peopleOf } from "../people";
import { store, useStore } from "../store";
import type { Subuser } from "../types";
import { Badge, Button, Empty, Loading, SearchField } from "../ui";

/**
 * People with access to your servers and which servers each reaches,
 * read in batches of 40 servers; with an administrator's key also every
 * panel account and each server's owner.
 */
export function UsersView() {
  const { t } = useT();
  const panels = useStore(store, (state) => state.panels);
  const keys = useStore(store, (state) => state.keys);
  const connected = panels.filter((panel) => keys[panel.id]);
  const [panelId, setPanelId] = useState(connected[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const panel = connected.find((item) => item.id === panelId) ?? connected[0];
  const list = useStore(store, (state) => (panel ? state.lists[panel.id] : undefined));
  const subusers = useStore(directory, (state) => state.subusers);
  const owners = useStore(directory, (state) => (panel ? state.owners[panel.id] : undefined));
  const servers = useMemo(() => (list?.servers ?? []).filter((server) => may(server, "subusers.read")), [list]);
  const ids = servers.map((server) => server.uuid);

  // Only when the panel or the number of servers changes, not for every list update.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberate
  useEffect(() => {
    if (!panel) return;
    void scanSubusers(panel.id, ids);
    if (panel.admin) void loadOwners(panel.id);
    // Only when the panel or the number of servers changes.
  }, [panel?.id, ids.length]);

  if (!panel) return <Empty title={t("calagopus.users.title")} hint={t("calagopus.picker.noPanel")} />;
  const read: Record<string, readonly Subuser[] | undefined> = {};
  let readCount = 0;
  let denied = 0;
  for (const uuid of ids) {
    const entry = subusers[`${panel.id}/${uuid}`];
    if (entry?.phase === "ready") {
      read[uuid] = entry.value;
      readCount += 1;
    } else if (entry?.phase === "error") denied += 1;
  }
  const people = matchPeople(
    peopleOf({ panelId: panel.id, servers: list?.servers ?? [], subusers: read, owners: owners?.value?.items }),
    query,
  );
  const scanning = ids.some((uuid) => subusers[`${panel.id}/${uuid}`]?.phase === "loading");
  return (
    <div className="rv-stack" style={{ padding: "12px 16px" }}>
      <div className="rv-row-wrap">
        <h1 className="rv-title rv-grow">{t("calagopus.users.title")}</h1>
        {connected.length > 1 ? (
          <select
            className="rv-select"
            style={{ width: "auto" }}
            value={panel.id}
            onChange={(event) => setPanelId(event.target.value)}
            aria-label={t("calagopus.page.panels")}
          >
            {connected.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      <SearchField value={query} onChange={setQuery} label={t("calagopus.users.search")} />
      <div className="rv-row rv-small rv-dim">
        {scanning ? <span className="rv-spinner" aria-hidden="true" /> : null}
        <span>{t("calagopus.users.scanned", { read: readCount, total: ids.length })}</span>
        {readCount + denied < ids.length && !scanning ? (
          <Button small onClick={() => void scanSubusers(panel.id, ids)}>
            {t("calagopus.users.readMore")}
          </Button>
        ) : null}
      </div>
      {owners?.phase === "loading" && owners.value ? (
        <p className="rv-small rv-dim">
          {t("calagopus.users.ownersPartial", { loaded: owners.value.items.length, total: owners.value.total })}
        </p>
      ) : null}
      {denied && !readCount ? <p className="rv-muted">{t("calagopus.users.noAccess")}</p> : null}
      {people.length ? (
        <ul className="rv-list" style={{ gap: 4 }}>
          {people.map((person) => (
            <li key={person.uuid} className="rv-card rv-stack" style={{ gap: 4 }}>
              <div className="rv-row">
                <span className="rv-strong">{person.username || person.uuid.slice(0, 8)}</span>
                <span className="rv-small rv-dim">{t("calagopus.users.servers", { count: person.servers.length })}</span>
              </div>
              <div className="rv-row-wrap">
                {person.servers.map((server) => (
                  <button
                    key={`${server.key}/${server.role}`}
                    type="button"
                    className="rv-btn rv-btn-sm"
                    onClick={() =>
                      enterServer({ panelId: server.panelId, server: server.uuid, name: server.name, uuidShort: server.uuidShort }, "users")
                    }
                  >
                    {server.name}
                    <Badge tone={server.role === "owner" ? "accent" : undefined}>
                      {server.role === "owner"
                        ? t("calagopus.users.owner")
                        : t("calagopus.people.permissions", { count: server.permissions })}
                    </Badge>
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : scanning ? (
        <Loading />
      ) : (
        <p className="rv-muted">{t("calagopus.users.empty")}</p>
      )}
      {panel.admin ? <PanelAccounts panelId={panel.id} /> : null}
    </div>
  );
}

function PanelAccounts({ panelId }: { panelId: string }) {
  const { t } = useT();
  const [search, setSearch] = useState("");
  const users = useStore(directory, (state) => state.users[panelId]);
  useEffect(() => {
    const timer = setTimeout(() => void loadUsers(panelId, search), 300);
    return () => clearTimeout(timer);
  }, [panelId, search]);
  return (
    <section className="rv-section" aria-label={t("calagopus.access.admin")}>
      <h2 className="rv-heading">{t("calagopus.access.admin")}</h2>
      {refused(users) ? (
        <p className="rv-muted">{t("calagopus.users.adminDenied")}</p>
      ) : (
        <>
          <SearchField value={search} onChange={setSearch} label={t("calagopus.users.search")} />
          {users?.value?.items.length ? (
            <table className="rv-table">
              <tbody>
                {users.value.items.map((user) => (
                  <tr key={user.uuid}>
                    <td className="rv-strong">{user.username}</td>
                    <td className="rv-muted">{user.email}</td>
                    <td>
                      <div className="rv-row">
                        {user.admin ? <Badge tone="accent">{t("calagopus.users.admin")}</Badge> : null}
                        {user.suspended ? <Badge tone="err">{t("calagopus.users.suspended")}</Badge> : null}
                        {user.twoFactor ? <Badge tone="ok">{t("calagopus.people.twoFactor")}</Badge> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : users?.phase === "loading" ? (
            <Loading />
          ) : null}
          {users?.phase === "ready" && users.value.nextPage ? (
            <Button small onClick={() => void loadUsers(panelId, search, true)}>
              {t("calagopus.users.loadMore")}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}
