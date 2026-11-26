import { useState } from "react";
import { errorText, useT } from "./i18n";
import { learnVersion, removeSite, type SiteDraft, sameCredentialScope, saveSite, siteClient } from "./store";
import type { SiteConfig, SiteInfo } from "./types";
import { Badge, Button, Confirm, Field } from "./ui";

export type SitesView = { kind: "sites" } | { kind: "edit"; siteId: string | null };

/**
 * The Checkmk sites: URL, automation user and name in plugin storage; the
 * automation secret goes into Ravelon's own dialog and the vault, never
 * into this page.
 */
export function Sites({
  view,
  sites,
  keys,
  onView,
  onChanged,
}: {
  view: SitesView;
  sites: SiteConfig[];
  keys: Record<string, boolean>;
  onView: (view: { kind: "monitor" } | SitesView) => void;
  onChanged: (focus?: string) => Promise<void>;
}) {
  const { t } = useT();
  const [removing, setRemoving] = useState<SiteConfig | null>(null);
  if (view.kind === "edit") {
    const saved = sites.find((site) => site.id === view.siteId);
    return (
      <SiteForm
        key={view.siteId ?? "new"}
        saved={saved}
        hasSecret={saved ? Boolean(keys[saved.id]) : false}
        sites={sites}
        onCancel={() => onView(sites.length ? { kind: "sites" } : { kind: "monitor" })}
        onSaved={async (site) => {
          await onChanged(site.id);
          onView({ kind: "monitor" });
        }}
      />
    );
  }
  return (
    <div className="rv-page">
      <div className="rv-bar">
        <Button small kind="ghost" icon="back" label={t("checkmkPage.back")} onClick={() => onView({ kind: "monitor" })} />
        <h1 className="rv-heading rv-grow">{t("checkmkPage.sites")}</h1>
        <Button small kind="primary" icon="plus" onClick={() => onView({ kind: "edit", siteId: null })}>
          {t("checkmkPage.addSite")}
        </Button>
      </div>
      <div className="rv-content rv-stack">
        {sites.map((site) => (
          <div key={site.id} className="rv-card rv-row">
            <div className="rv-grow rv-stack" style={{ gap: 2 }}>
              <span className="rv-strong">{site.name}</span>
              <span className="rv-mono rv-small rv-dim rv-truncate">
                {site.username} · {site.url}
              </span>
            </div>
            {site.apiVersion ? <Badge>REST API {site.apiVersion}</Badge> : null}
            {!keys[site.id] ? <Badge tone="warn">{t("checkmkPage.automationSecret")}</Badge> : null}
            <Button small onClick={() => onView({ kind: "edit", siteId: site.id })}>
              {t("checkmkPage.editSite", { name: site.name })}
            </Button>
            <Button small kind="ghost" onClick={() => setRemoving(site)}>
              {t("checkmkPage.remove")}
            </Button>
          </div>
        ))}
      </div>
      {removing ? (
        <Confirm
          title={t("checkmkPage.removeTitle", { name: removing.name })}
          body={t("checkmkPage.removeBody")}
          confirm={t("checkmkPage.remove")}
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await removeSite(removing.id, sites);
            await onChanged();
          }}
        />
      ) : null}
    </div>
  );
}

function SiteForm({
  saved,
  hasSecret,
  sites,
  onCancel,
  onSaved,
}: {
  saved: SiteConfig | undefined;
  hasSecret: boolean;
  sites: SiteConfig[];
  onCancel: () => void;
  onSaved: (site: SiteConfig) => Promise<void>;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState<SiteDraft>({
    id: saved?.id ?? "",
    name: saved?.name ?? "",
    url: saved?.url ?? "",
    username: saved?.username ?? "automation",
  });
  const [replaceSecret, setReplaceSecret] = useState(!hasSecret);
  const [busy, setBusy] = useState<"idle" | "saving" | "testing">("idle");
  const [error, setError] = useState("");
  const [info, setInfo] = useState<SiteInfo | null>(null);
  const complete = Boolean(draft.name.trim() && draft.url.trim() && draft.username.trim());
  // The saved secret only goes with the site and user it was given for.
  let keepsSecret = false;
  try {
    keepsSecret = Boolean(saved && hasSecret && sameCredentialScope(saved, { ...draft, url: new URL(draft.url.trim()).toString() }));
  } catch {
    keepsSecret = false;
  }

  const test = async (site: SiteConfig) => {
    setBusy("testing");
    setError("");
    setInfo(null);
    const client = siteClient(site);
    try {
      setInfo(await client.info());
      await learnVersion(site, client);
    } catch (problem) {
      setError(errorText(problem));
    }
    setBusy("idle");
  };

  const save = async () => {
    setBusy("saving");
    setError("");
    try {
      const site = await saveSite(draft, sites, replaceSecret || !keepsSecret);
      setBusy("testing");
      const client = siteClient(site);
      try {
        await client.info();
        await learnVersion(site, client);
      } catch (problem) {
        // Saved, but the site does not answer as expected: say so and stay.
        setError(errorText(problem));
        setDraft((current) => ({ ...current, id: site.id }));
        setReplaceSecret(false);
        setBusy("idle");
        return;
      }
      await onSaved(site);
    } catch (problem) {
      setError(errorText(problem));
      setBusy("idle");
    }
  };

  return (
    <div className="rv-page">
      <div className="rv-bar">
        <Button small kind="ghost" icon="back" label={t("checkmkPage.back")} onClick={onCancel} />
        <h1 className="rv-heading">{saved ? t("checkmkPage.editSiteTitle") : t("checkmkPage.newSite")}</h1>
      </div>
      <form
        className="rv-content rv-stack"
        style={{ maxWidth: 560, gap: 12 }}
        onSubmit={(event) => {
          event.preventDefault();
          if (complete && busy === "idle") void save();
        }}
      >
        <Field label={t("checkmkPage.name")}>
          <input
            className="rv-input"
            value={draft.name}
            maxLength={64}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </Field>
        <Field label={t("checkmkPage.siteUrl")} hint={t("checkmkPage.siteUrlHint")}>
          <input
            className="rv-input rv-mono"
            value={draft.url}
            placeholder="https://monitoring.example.com/mysite"
            spellCheck={false}
            onChange={(event) => setDraft({ ...draft, url: event.target.value })}
          />
        </Field>
        <Field label={t("checkmkPage.automationUser")}>
          <input
            className="rv-input rv-mono"
            value={draft.username}
            spellCheck={false}
            onChange={(event) => setDraft({ ...draft, username: event.target.value })}
          />
        </Field>
        <div className="rv-stack" style={{ gap: 4 }}>
          <span className="rv-label">{t("checkmkPage.automationSecret")}</span>
          {keepsSecret ? (
            <label className="rv-check">
              <input type="checkbox" checked={replaceSecret} onChange={(event) => setReplaceSecret(event.target.checked)} />
              <span>{t("checkmk.replaceSecret")}</span>
            </label>
          ) : null}
          <span className="rv-hint">{t("checkmk.secret.explain")}</span>
        </div>
        {info ? (
          <p role="status" className="rv-small">
            {info.checkmkVersion
              ? t("checkmkPage.connected", { version: info.checkmkVersion, api: info.apiVersion })
              : t("checkmkPage.connectedNoVersion", { api: info.apiVersion })}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="rv-error">
            {error}
          </p>
        ) : null}
        <div className="rv-row">
          <Button type="submit" kind="primary" disabled={!complete || busy !== "idle"}>
            {busy === "saving" ? t("checkmkPage.testing") : t("checkmkPage.save")}
          </Button>
          {saved && hasSecret ? (
            <Button disabled={busy !== "idle"} onClick={() => void test(saved)}>
              {busy === "testing" ? t("checkmkPage.testing") : t("checkmkPage.testConnection")}
            </Button>
          ) : null}
          <Button kind="ghost" onClick={onCancel}>
            {t("checkmk.cancel")}
          </Button>
        </div>
      </form>
    </div>
  );
}
