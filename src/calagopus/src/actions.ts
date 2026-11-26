/**
 * What the page, the panes and the tool panel share: opening a server in
 * the workspace, a server file in Ravelon's editor, the panel's own web
 * pages in Ravelon's isolated browser pane, a node over SSH, copying the
 * join address.
 */
import { browser, clipboard, editor, hosts, notify, type Placement, workspace } from "@ravelon/plugin-sdk";
import { panelWebUrl } from "./checks";
import { i18n } from "./i18n";
import type { ServerSection, ServerTarget } from "./nav";
import { client, store } from "./store";
import { CalagopusError, type PanelSection } from "./types";

/** Opens the server as a workspace pane (`workspace:open`). */
export function openServerPane(target: ServerTarget, section: ServerSection = "console", placement: Placement = "tab") {
  return workspace.openPane("server", {
    params: { panelId: target.panelId, server: target.server, name: target.name, uuidShort: target.uuidShort, section },
    title: target.name.slice(0, 80),
    placement,
  });
}

/** Opens the server on the Game servers page. */
export function openServerPage(target: ServerTarget, section: ServerSection = "console") {
  return workspace.openPage("main", { ...target, section });
}

/** The web panel's matching page in Ravelon's isolated browser pane; no key or token goes along. */
export async function openWebPanel(panelId: string, serverShort: string | null, section: PanelSection = "dashboard") {
  const panel = store.get().panels.find((item) => item.id === panelId);
  if (!panel) throw new CalagopusError("panelNotFound");
  const url = panelWebUrl(panel.url, serverShort, section);
  if (!url) throw new CalagopusError("invalidUrl");
  await browser.open(url);
}

export function panelSectionFor(section: ServerSection): PanelSection {
  switch (section) {
    case "files":
      return "files";
    case "backups":
      return "backups";
    case "users":
      return "subusers";
    case "network":
      return "network";
    default:
      return "server";
  }
}

const LANGUAGES: Record<string, string> = {
  json: "json",
  yml: "yaml",
  yaml: "yaml",
  toml: "toml",
  properties: "properties",
  cfg: "ini",
  ini: "ini",
  conf: "ini",
  xml: "xml",
  js: "javascript",
  ts: "typescript",
  lua: "lua",
  py: "python",
  sh: "shell",
  md: "markdown",
  html: "html",
  css: "css",
};

export function editorLanguage(path: string): string {
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  return LANGUAGES[extension] ?? "plaintext";
}

/**
 * Opens a server file in Ravelon's editor. Ravelon reads and writes it
 * with the templates; before saving it reads again and asks when the file
 * changed on the server meanwhile.
 */
export async function openServerFile(target: ServerTarget, path: string, writable: boolean) {
  const { read, write } = client(target.panelId).fileTemplates(target.server, path);
  await editor.open({
    title: `${target.name}: ${path}`.slice(0, 120),
    language: editorLanguage(path),
    read,
    ...(writable ? { write } : {}),
  });
}

export async function copyAddress(address: string) {
  await clipboard.writeText(address);
  void notify(i18n.t("calagopus.address.copied", { address }), "ok").catch(() => {});
}

/** Opens the node's saved SSH host as the person would. */
export function openNodeSsh(hostId: string, placement: Placement = "right") {
  return hosts.open(hostId, placement);
}

/** The SSH host linked to the server's node, if it still exists. */
export function linkedHostId(panelId: string, nodeUuid: string | undefined): string | null {
  if (!nodeUuid) return null;
  const state = store.get();
  const hostId = state.panels.find((panel) => panel.id === panelId)?.nodeHosts[nodeUuid];
  if (!hostId) return null;
  return !state.hosts || state.hosts.some((host) => host.id === hostId) ? hostId : null;
}
