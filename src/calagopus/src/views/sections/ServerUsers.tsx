import { useEffect, useMemo, useState } from "react";
import { directory, loadOwners, loadSubusers, loadUsers, putSubusers, refused, setOwner } from "../../directory";
import { problemText, useT } from "../../i18n";
import type { ServerTarget } from "../../nav";
import { grantable, groupState, toggleGroup, userRights } from "../../people";
import { client, store, useStore } from "../../store";
import { type GameServer, type PanelUser, type PermissionGroup, problemOf, type Subuser } from "../../types";
import { Badge, Banner, Button, Confirm, Dialog, Field, Loading, SearchField } from "../../ui";

const catalogs = new Map<string, Promise<PermissionGroup[]>>();
function permissionCatalog(panelId: string): Promise<PermissionGroup[]> {
  let catalog = catalogs.get(panelId);
  if (!catalog) {
    catalog = client(panelId).permissionCatalog();
    catalog.catch(() => catalogs.delete(panelId));
    catalogs.set(panelId, catalog);
  }
  return catalog;
}

type Editing = null | { kind: "add" } | { kind: "edit"; user: Subuser } | { kind: "remove"; user: Subuser } | { kind: "owner" };

/** The server's users: add by email, edit permissions and remove access when the key allows it. */
export function ServerUsersSection({ target, server }: { target: ServerTarget; server: GameServer }) {
  const { t } = useT();
  const key = `${target.panelId}/${server.uuid}`;
  const subusers = useStore(directory, (state) => state.subusers[key]);
  const panel = useStore(store, (state) => state.panels.find((item) => item.id === target.panelId));
  const owners = useStore(directory, (state) => state.owners[target.panelId]);
  const rights = userRights(server);
  const keyManages = Boolean(panel?.access.manageUsers);
  const [editing, setEditing] = useState<Editing>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    void loadSubusers(target.panelId, server.uuid);
    if (panel?.admin) void loadOwners(target.panelId);
  }, [target.panelId, server.uuid, panel?.admin]);
  const owner = owners?.value?.items.find((item) => item.uuid === server.uuid);
  const list = subusers?.value ?? [];

  const remove = async (user: Subuser) => {
    await client(target.panelId).removeSubuser(server.uuid, user.uuid);
    putSubusers(
      target.panelId,
      server.uuid,
      list.filter((item) => item.uuid !== user.uuid),
    );
    setNotice(t("calagopus.people.removed", { name: user.username }));
  };

  return (
    <div className="rv-stack" style={{ gap: 8 }}>
      <div className="rv-row">
        <h2 className="rv-heading rv-grow">{t("calagopus.overview.people")}</h2>
        {rights.create && keyManages ? (
          <Button small kind="primary" icon="plus" onClick={() => setEditing({ kind: "add" })}>
            {t("calagopus.people.add")}
          </Button>
        ) : null}
      </div>
      {panel?.admin && owner ? (
        <div className="rv-row">
          <span className="rv-label">{t("calagopus.owner.current")}</span>
          <span>{owner.ownerName}</span>
          {panel.access.changeOwners ? (
            <Button small kind="ghost" onClick={() => setEditing({ kind: "owner" })}>
              {t("calagopus.overview.changeOwner")}
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="rv-muted">{server.owner ? t("calagopus.overview.youOwn") : t("calagopus.overview.youShare")}</p>
      )}
      {(rights.create || rights.update || rights.remove) && !keyManages ? (
        <Banner tone="info">{t("calagopus.people.keyReadOnly")}</Banner>
      ) : null}
      {notice ? (
        <p className="rv-small rv-dim" role="status">
          {notice}
        </p>
      ) : null}
      {!rights.read || refused(subusers) ? <p className="rv-muted">{t("calagopus.people.denied")}</p> : null}
      {subusers?.phase === "loading" && !subusers.value ? <Loading /> : null}
      {subusers?.phase === "error" && !refused(subusers) ? (
        <p className="rv-error">{problemText(t, subusers.problem, subusers.message)}</p>
      ) : null}
      {subusers?.phase === "ready" && !list.length ? <p className="rv-muted">{t("calagopus.people.none")}</p> : null}
      {list.length ? (
        <table className="rv-table">
          <tbody>
            {list.map((user) => (
              <tr key={user.uuid}>
                <td className="rv-strong">{user.username}</td>
                <td className="rv-small rv-dim">{t("calagopus.people.permissions", { count: user.permissions.length })}</td>
                <td>{user.twoFactor ? <Badge tone="ok">{t("calagopus.people.twoFactor")}</Badge> : null}</td>
                <td>
                  <div className="rv-row" style={{ justifyContent: "flex-end" }}>
                    {rights.update && keyManages ? (
                      <Button small kind="ghost" onClick={() => setEditing({ kind: "edit", user })}>
                        {t("calagopus.people.edit")}
                      </Button>
                    ) : null}
                    {rights.remove && keyManages ? (
                      <Button small kind="ghost" onClick={() => setEditing({ kind: "remove", user })}>
                        {t("calagopus.people.remove")}
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {editing?.kind === "add" || editing?.kind === "edit" ? (
        <PermissionDialog
          target={target}
          server={server}
          user={editing.kind === "edit" ? editing.user : null}
          onClose={() => setEditing(null)}
          onSaved={(user, added) => {
            putSubusers(target.panelId, server.uuid, added ? [...list, user] : list.map((item) => (item.uuid === user.uuid ? user : item)));
            setNotice(added ? t("calagopus.people.added", { name: user.username, server: server.name }) : t("calagopus.people.saved"));
          }}
        />
      ) : null}
      {editing?.kind === "remove" ? (
        <Confirm
          title={t("calagopus.people.removeTitle", { name: editing.user.username, server: server.name })}
          body={t("calagopus.people.removeBody")}
          confirm={t("calagopus.people.remove")}
          danger
          onClose={() => setEditing(null)}
          onConfirm={() => remove(editing.user)}
        />
      ) : null}
      {editing?.kind === "owner" ? (
        <OwnerDialog
          target={target}
          server={server}
          onClose={() => setEditing(null)}
          onChanged={(user) => setNotice(t("calagopus.owner.changed", { server: server.name, name: user.username }))}
        />
      ) : null}
    </div>
  );
}

function PermissionDialog({
  target,
  server,
  user,
  onClose,
  onSaved,
}: {
  target: ServerTarget;
  server: GameServer;
  user: Subuser | null;
  onClose: () => void;
  onSaved: (user: Subuser, added: boolean) => void;
}) {
  const { t } = useT();
  const [groups, setGroups] = useState<PermissionGroup[] | null | "failed">(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set(user?.permissions ?? []));
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    permissionCatalog(target.panelId).then(
      (catalog) => setGroups(grantable(catalog, server)),
      () => setGroups("failed"),
    );
  }, [target.panelId, server]);
  const total = groups && groups !== "failed" ? groups.reduce((sum, group) => sum + group.permissions.length, 0) : 0;
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const panel = client(target.panelId);
      if (user) {
        await panel.updateSubuser(server.uuid, user.uuid, [...chosen]);
        onSaved({ ...user, permissions: [...chosen] }, false);
      } else {
        onSaved(await panel.addSubuser(server.uuid, email, [...chosen]), true);
      }
      onClose();
    } catch (problem) {
      const code = problemOf(problem);
      setError(`${problemText(t, code, String(problem))}${code === "rejected" ? ` ${t("calagopus.people.rejectedHint")}` : ""}`);
      setBusy(false);
    }
  };
  return (
    <Dialog
      wide
      title={user ? t("calagopus.people.editTitle", { name: user.username }) : t("calagopus.people.addTitle", { server: server.name })}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("calagopus.cancel")}</Button>
          <Button kind="primary" disabled={busy || (!user && !email.trim())} onClick={() => void save()}>
            {user ? t("calagopus.people.save") : t("calagopus.people.add")}
          </Button>
        </>
      }
    >
      {!user ? (
        <Field label={t("calagopus.people.email")} hint={t("calagopus.people.emailHint")}>
          <input className="rv-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" />
        </Field>
      ) : null}
      <div className="rv-stack" style={{ gap: 4 }}>
        <span className="rv-label">{t("calagopus.people.grants")}</span>
        <span className="rv-hint">{t("calagopus.people.grantsHint")}</span>
        {groups === null ? <Loading /> : null}
        {groups === "failed" ? <p className="rv-error">{t("calagopus.people.catalogFailed")}</p> : null}
        {groups && groups !== "failed" ? (
          <>
            <span className="rv-small rv-dim">{t("calagopus.people.selected", { count: chosen.size, total })}</span>
            <div className="rv-scroll rv-stack" style={{ maxHeight: 320, gap: 6 }}>
              {groups.map((group) => {
                const state = groupState(group, chosen);
                return (
                  <fieldset key={group.key} className="rv-card rv-stack" style={{ gap: 4, margin: 0 }}>
                    <label className="rv-check">
                      <input
                        type="checkbox"
                        checked={state === "all"}
                        ref={(element) => {
                          if (element) element.indeterminate = state === "some";
                        }}
                        onChange={() => setChosen(toggleGroup(group, chosen))}
                      />
                      <span>
                        <span className="rv-strong rv-mono">{group.key}</span>
                        <br />
                        <span className="rv-hint">{group.description}</span>
                      </span>
                    </label>
                    {group.permissions.map((permission) => (
                      <label key={permission.key} className="rv-check" style={{ paddingLeft: 20 }}>
                        <input
                          type="checkbox"
                          checked={chosen.has(permission.key)}
                          onChange={() =>
                            setChosen((current) => {
                              const next = new Set(current);
                              if (next.has(permission.key)) next.delete(permission.key);
                              else next.add(permission.key);
                              return next;
                            })
                          }
                        />
                        <span>
                          <span className="rv-mono rv-small">{permission.key}</span>{" "}
                          <span className="rv-hint">{permission.description}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                );
              })}
            </div>
          </>
        ) : null}
      </div>
      {error ? <p className="rv-error">{error}</p> : null}
    </Dialog>
  );
}

function OwnerDialog({
  target,
  server,
  onClose,
  onChanged,
}: {
  target: ServerTarget;
  server: GameServer;
  onClose: () => void;
  onChanged: (user: PanelUser) => void;
}) {
  const { t } = useT();
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<PanelUser | null>(null);
  const [confirming, setConfirming] = useState(false);
  const users = useStore(directory, (state) => state.users[target.panelId]);
  useEffect(() => {
    const timer = setTimeout(() => void loadUsers(target.panelId, search), 300);
    return () => clearTimeout(timer);
  }, [target.panelId, search]);
  const items = useMemo(() => users?.value?.items ?? [], [users]);
  if (confirming && chosen) {
    return (
      <Confirm
        title={t("calagopus.owner.title", { server: server.name })}
        body={t("calagopus.owner.body")}
        confirm={t("calagopus.owner.confirm")}
        danger
        onClose={onClose}
        onConfirm={async () => {
          await setOwner(target.panelId, server.uuid, chosen);
          onChanged(chosen);
        }}
      />
    );
  }
  return (
    <Dialog
      title={t("calagopus.owner.title", { server: server.name })}
      subtitle={t("calagopus.owner.body")}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("calagopus.cancel")}</Button>
          <Button kind="primary" disabled={!chosen} onClick={() => setConfirming(true)}>
            {t("calagopus.owner.confirm")}
          </Button>
        </>
      }
    >
      <SearchField value={search} onChange={setSearch} label={t("calagopus.owner.pick")} />
      <p className="rv-hint">{t("calagopus.owner.searchHint")}</p>
      {refused(users) ? <p className="rv-muted">{t("calagopus.users.adminDenied")}</p> : null}
      <div className="rv-list rv-scroll" role="listbox" aria-label={t("calagopus.owner.pick")} style={{ maxHeight: 260 }}>
        {items.map((user) => (
          <button
            key={user.uuid}
            type="button"
            role="option"
            aria-selected={chosen?.uuid === user.uuid}
            className="rv-list-item"
            onClick={() => setChosen(user)}
          >
            <span className="rv-grow rv-truncate">{user.username}</span>
            <span className="rv-small rv-dim rv-truncate">{user.email}</span>
          </button>
        ))}
      </div>
      {users?.phase === "loading" ? <Loading /> : null}
    </Dialog>
  );
}
