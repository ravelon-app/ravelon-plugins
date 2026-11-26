import { useCallback, useEffect, useState } from "react";
import { openServerFile, openWebPanel } from "../../actions";
import { MAX_FILE_BYTES } from "../../checks";
import { formatBytes, problemText, useT } from "../../i18n";
import { breadcrumb, childPath, parentPath } from "../../model";
import type { ServerTarget } from "../../nav";
import { may } from "../../people";
import { client } from "../../store";
import { type DirectoryPage, type FileEntry, type GameServer, type Problem, problemOf } from "../../types";
import { Banner, Button, Empty, Icon, Loading } from "../../ui";

type Listing =
  | { phase: "loading" }
  | { phase: "ready"; page: DirectoryPage }
  | { phase: "error"; problem: Problem | null; message: string };

/**
 * Folders of the server and its text files in Ravelon's editor. Saving goes
 * back through the panel; Ravelon reads the file again first and asks
 * before replacing a version that changed meanwhile.
 */
export function FilesSection({ target, server }: { target: ServerTarget; server: GameServer }) {
  const { t, locale } = useT();
  const [path, setPath] = useState("/");
  const [listing, setListing] = useState<Listing>({ phase: "loading" });
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  // `revision` reloads on demand.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberate
  useEffect(() => {
    let active = true;
    setListing({ phase: "loading" });
    client(target.panelId)
      .listDirectory(server.uuid, path)
      .then((page) => active && setListing({ phase: "ready", page }))
      .catch((error) => active && setListing({ phase: "error", problem: problemOf(error), message: String(error) }));
    return () => {
      active = false;
    };
  }, [target.panelId, server.uuid, path, revision]);

  if (!may(server, "files.read")) return <Empty title={t("calagopus.files.noAccess")} />;
  const writable = listing.phase === "ready" && listing.page.writable && may(server, "files.update");

  const open = async (entry: FileEntry) => {
    setNotice("");
    const full = childPath(path, entry.name);
    if (entry.directory) {
      setPath(full);
      return;
    }
    if (!entry.editable || entry.size > MAX_FILE_BYTES || !may(server, "files.read-content")) {
      setNotice(entry.size > MAX_FILE_BYTES ? t("calagopus.problem.tooLarge") : t("calagopus.files.notEditable"));
      return;
    }
    try {
      await openServerFile(target, full, writable);
    } catch (error) {
      setNotice(problemText(t, problemOf(error), String(error)));
    }
  };

  const crumbs = breadcrumb(path);
  return (
    <div className="rv-stack" style={{ gap: 8 }}>
      <nav className="rv-row-wrap" aria-label={t("calagopus.files.path")}>
        <Button
          small
          kind="ghost"
          icon="back"
          disabled={path === "/"}
          label={t("filesLeaf.parentFolder")}
          onClick={() => setPath(parentPath(path))}
        />
        <button type="button" className="rv-btn rv-btn-sm rv-btn-ghost rv-mono" onClick={() => setPath("/")}>
          /
        </button>
        {crumbs.map((crumb) => (
          <span key={crumb.path} className="rv-row" style={{ gap: 2 }}>
            <span className="rv-dim">/</span>
            <button type="button" className="rv-btn rv-btn-sm rv-btn-ghost rv-mono" onClick={() => setPath(crumb.path)}>
              {crumb.name}
            </button>
          </span>
        ))}
        <span className="rv-spacer" />
        <Button small kind="ghost" icon="refresh" label={t("filesLeaf.refresh")} onClick={reload} />
      </nav>
      {notice ? (
        <Banner
          tone="info"
          action={
            <Button small icon="external" onClick={() => void openWebPanel(target.panelId, server.uuidShort, "files").catch(() => {})}>
              {t("calagopus.openInPanel")}
            </Button>
          }
        >
          {notice}
        </Banner>
      ) : null}
      {listing.phase === "loading" ? <Loading /> : null}
      {listing.phase === "error" ? (
        <Empty title={t("calagopus.files.loadFailed")} hint={problemText(t, listing.problem, listing.message)}>
          <Button onClick={reload}>{t("calagopus.tryAgain")}</Button>
        </Empty>
      ) : null}
      {listing.phase === "ready" ? (
        listing.page.entries.length ? (
          <table className="rv-table" aria-label={t("calagopus.files.list")}>
            <tbody>
              {[...listing.page.entries]
                .sort((a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name))
                .map((entry) => (
                  <tr key={entry.name}>
                    <td>
                      <button type="button" className="rv-btn rv-btn-sm rv-btn-ghost" onClick={() => void open(entry)}>
                        <Icon name={entry.directory ? "folder" : "file"} size={13} />
                        <span className={entry.directory ? "rv-strong" : undefined}>{entry.name}</span>
                      </button>
                    </td>
                    <td className="rv-dim rv-small">{entry.directory ? "" : formatBytes(entry.size, locale)}</td>
                    <td className="rv-dim rv-small rv-mono">{entry.mode}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        ) : (
          <Empty title={t("calagopus.files.empty")} dashed />
        )
      ) : null}
      {listing.phase === "ready" && listing.page.hasMore ? (
        <p className="rv-small rv-dim">{t("calagopus.files.more", { shown: listing.page.entries.length, total: listing.page.total })}</p>
      ) : null}
    </div>
  );
}
