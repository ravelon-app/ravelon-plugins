import { useState } from "react";
import { openWebPanel } from "../actions";
import { NO_EXTRA_ACCESS } from "../checks";
import { closePanel } from "../hub";
import { problemText, useT } from "../i18n";
import { addPanel, cancelKeyRequest, connectInBrowser, connectWithPrompt, forgetKey, removePanel, renamePanel, store } from "../store";
import { type KeyAccess, type PanelConfig, problemOf } from "../types";
import { Button, Confirm, Dialog, Field } from "../ui";

/** Step one: the panel's address and a name; Ravelon asks whether the plugin may reach it. */
export function AddPanelDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (panel: PanelConfig) => void }) {
  const { t } = useT();
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      onAdded(await addPanel(label, url));
    } catch (problem) {
      const code = problemOf(problem);
      setError(code === "cancelled" ? t("calagopus.access.panelDeclined") : problemText(t, code, String(problem)));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t("calagopus.panel.addTitle")}
      subtitle={t("calagopus.panel.addSubtitle")}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("calagopus.cancel")}</Button>
          <Button kind="primary" disabled={busy || !url.trim()} onClick={() => void submit()}>
            {t("calagopus.panel.continue")}
          </Button>
        </>
      }
    >
      <form
        className="rv-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (url.trim() && !busy) void submit();
        }}
      >
        <Field label={t("calagopus.panel.url")} hint={t("calagopus.panel.urlHint")}>
          <input
            className="rv-input"
            value={url}
            placeholder="https://panel.example.com"
            onChange={(event) => setUrl(event.target.value)}
            aria-invalid={error ? true : undefined}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field label={t("calagopus.panel.name")} hint={t("calagopus.panel.nameHint")}>
          <input className="rv-input" value={label} onChange={(event) => setLabel(event.target.value)} autoComplete="off" />
        </Field>
        <button type="submit" hidden />
      </form>
      {error ? <p className="rv-error">{error}</p> : null}
    </Dialog>
  );
}

/** Step two (or a new key later): approve in the browser, or paste a copied key into Ravelon's own dialog. */
export function KeyDialog({
  panel,
  onClose,
  onConnected,
}: {
  panel: PanelConfig;
  onClose: () => void;
  onConnected?: (panel: PanelConfig) => void;
}) {
  const { t } = useT();
  const [access, setAccess] = useState<KeyAccess>(panel.access ?? NO_EXTRA_ACCESS);
  const [phase, setPhase] = useState<"idle" | "browser" | "prompt" | "checking">("idle");
  const [error, setError] = useState("");
  const [connected, setConnected] = useState<PanelConfig | null>(null);
  const run = async (mode: "browser" | "prompt") => {
    setPhase(mode);
    setError("");
    try {
      closePanel(panel.id);
      const next = mode === "browser" ? await connectInBrowser(panel.id, access) : await connectWithPrompt(panel.id, access);
      setConnected(next);
      onConnected?.(next);
    } catch (problem) {
      const code = problemOf(problem);
      if (code !== "cancelled") setError(problemText(t, code, String(problem)));
    }
    setPhase("idle");
  };
  const toggle = (name: keyof KeyAccess) => setAccess((current) => ({ ...current, [name]: !current[name] }));
  const waiting = phase !== "idle";
  return (
    <Dialog
      title={t("calagopus.panel.replaceKeyTitle", { panel: panel.label })}
      subtitle={t("calagopus.panel.keySubtitle")}
      onClose={() => {
        if (phase === "browser") cancelKeyRequest(panel.id);
        onClose();
      }}
      actions={
        connected ? (
          <Button kind="primary" onClick={onClose}>
            {t("calagopus.panel.done")}
          </Button>
        ) : (
          <>
            <Button
              onClick={() => {
                if (phase === "browser") cancelKeyRequest(panel.id);
                onClose();
              }}
            >
              {store.get().keys[panel.id] ? t("calagopus.cancel") : t("calagopus.panel.later")}
            </Button>
            <Button disabled={waiting} onClick={() => void run("prompt")} icon="key">
              {t("calagopus.panel.pasteKey")}
            </Button>
            <Button kind="primary" disabled={waiting} onClick={() => void run("browser")} icon="external">
              {t("calagopus.panel.approveInBrowser")}
            </Button>
          </>
        )
      }
    >
      {connected ? (
        <p role="status">{t("calagopus.panel.connectedAs", { panel: connected.label, account: connected.account ?? "" })}</p>
      ) : (
        <>
          <fieldset className="rv-stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="rv-label">{t("calagopus.access.title")}</legend>
            <p className="rv-small rv-muted">{t("calagopus.access.standard")}</p>
            {(
              [
                ["manageUsers", "calagopus.access.manageUsers", "calagopus.access.manageUsersHint"],
                ["admin", "calagopus.access.admin", "calagopus.access.adminHint"],
                ["changeOwners", "calagopus.access.owners", "calagopus.access.ownersHint"],
              ] as const
            ).map(([name, title, hint]) => (
              <label key={name} className="rv-check">
                <input type="checkbox" checked={access[name]} onChange={() => toggle(name)} disabled={waiting} />
                <span>
                  <span>{t(title)}</span>
                  <br />
                  <span className="rv-hint">{t(hint)}</span>
                </span>
              </label>
            ))}
            <p className="rv-hint">{t("calagopus.access.review")}</p>
          </fieldset>
          <p className="rv-small rv-muted">{t("calagopus.panel.keyExplain")}</p>
          <p className="rv-small rv-muted">{t("calagopus.key.pasteExplain")}</p>
          {phase === "browser" ? (
            <p className="rv-row" role="status">
              <span className="rv-spinner" aria-hidden="true" /> {t("calagopus.panel.waitingBrowser")}
            </p>
          ) : null}
          {phase === "prompt" || phase === "checking" ? (
            <p className="rv-row" role="status">
              <span className="rv-spinner" aria-hidden="true" /> {t("calagopus.panel.checkingKey")}
            </p>
          ) : null}
          <Button small kind="ghost" icon="external" onClick={() => void openWebPanel(panel.id, null, "apiKeys").catch(() => {})}>
            {t("calagopus.panel.manageKeys")}
          </Button>
        </>
      )}
      {error ? <p className="rv-error">{error}</p> : null}
    </Dialog>
  );
}

export function RenameDialog({ panel, onClose }: { panel: PanelConfig; onClose: () => void }) {
  const { t } = useT();
  const [label, setLabel] = useState(panel.label);
  const [error, setError] = useState("");
  const save = async () => {
    try {
      await renamePanel(panel.id, label);
      onClose();
    } catch (problem) {
      setError(problemText(t, problemOf(problem), String(problem)));
    }
  };
  return (
    <Dialog
      title={t("calagopus.panel.rename")}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("calagopus.cancel")}</Button>
          <Button kind="primary" onClick={() => void save()}>
            {t("calagopus.people.save")}
          </Button>
        </>
      }
    >
      <Field label={t("calagopus.panel.name")}>
        <input
          className="rv-input"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void save();
          }}
        />
      </Field>
      {error ? <p className="rv-error">{error}</p> : null}
    </Dialog>
  );
}

export function RemovePanelDialog({ panel, onClose }: { panel: PanelConfig; onClose: () => void }) {
  const { t } = useT();
  return (
    <Confirm
      title={t("calagopus.panel.removeTitle", { panel: panel.label })}
      body={t("calagopus.panel.removeBody")}
      confirm={t("calagopus.panel.remove")}
      danger
      onClose={onClose}
      onConfirm={async () => {
        closePanel(panel.id);
        await removePanel(panel.id);
      }}
    />
  );
}

export function ForgetKeyDialog({ panel, onClose }: { panel: PanelConfig; onClose: () => void }) {
  const { t } = useT();
  return (
    <Confirm
      title={t("calagopus.panel.forgetKeyTitle", { panel: panel.label })}
      body={t("calagopus.panel.forgetKeyBody")}
      confirm={t("calagopus.panel.forgetKey")}
      danger
      onClose={onClose}
      onConfirm={async () => {
        closePanel(panel.id);
        await forgetKey(panel.id);
      }}
    />
  );
}

/** Which panel dialog is open on the page. */
export type PanelDialogState =
  | null
  | { kind: "add" }
  | { kind: "key"; panel: PanelConfig }
  | { kind: "rename"; panel: PanelConfig }
  | { kind: "remove"; panel: PanelConfig }
  | { kind: "forget"; panel: PanelConfig };

export function PanelDialogs({ state, onChange }: { state: PanelDialogState; onChange: (next: PanelDialogState) => void }) {
  if (!state) return null;
  const close = () => onChange(null);
  switch (state.kind) {
    case "add":
      return <AddPanelDialog onClose={close} onAdded={(panel) => onChange({ kind: "key", panel })} />;
    case "key":
      return <KeyDialog panel={state.panel} onClose={close} />;
    case "rename":
      return <RenameDialog panel={state.panel} onClose={close} />;
    case "remove":
      return <RemovePanelDialog panel={state.panel} onClose={close} />;
    case "forget":
      return <ForgetKeyDialog panel={state.panel} onClose={close} />;
  }
}
