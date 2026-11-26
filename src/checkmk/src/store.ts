/**
 * The Checkmk sites of this device: plugin storage keeps the site URL,
 * name and automation user; the automation secret is a secret slot
 * (`site.<id>`) Ravelon keeps in the vault, bound to the site's origin.
 */
import { net, secrets, storage } from "@ravelon/plugin-sdk";
import { i18n } from "./i18n";
import { checkSiteName, MAX_SITES, normalizeSiteUrl, Site, secretSlot, validUsername } from "./site";
import { CheckmkError, type SiteConfig } from "./types";

const SITES_KEY = "sites";
const LAST_KEY = "lastSite";
const siteKey = (id: string) => `site.${id}`;

export async function loadSites(): Promise<{ sites: SiteConfig[]; keys: Record<string, boolean>; last: string | null }> {
  const ids = await storage.getJSON<string[]>(SITES_KEY, []);
  const sites: SiteConfig[] = [];
  for (const id of ids) {
    const site = await storage.getJSON<SiteConfig | null>(siteKey(id), null);
    if (site?.id === id && typeof site.url === "string") sites.push(site);
  }
  const keys: Record<string, boolean> = {};
  await Promise.all(sites.map(async (site) => (keys[site.id] = await secrets.has(secretSlot(site.id)).catch(() => false))));
  const last = await storage.get(LAST_KEY).catch(() => null);
  return { sites, keys, last };
}

export const rememberSite = (id: string) => storage.set(LAST_KEY, id).catch(() => {});

export function siteClient(site: SiteConfig): Site {
  return new Site(site.id, site.url, site.username, (url, init) => net.fetch(url, init), site.apiVersion);
}

/** Keeps the API version a site answered on, so the next request goes there first. */
export async function learnVersion(site: SiteConfig, client: Site): Promise<SiteConfig> {
  if (!client.apiVersion || client.apiVersion === site.apiVersion) return site;
  const next = { ...site, apiVersion: client.apiVersion };
  await storage.setJSON(siteKey(site.id), next).catch(() => {});
  return next;
}

export interface SiteDraft {
  id: string;
  name: string;
  url: string;
  username: string;
}

export function checkDraft(draft: SiteDraft): SiteDraft {
  const name = checkSiteName(draft.name);
  const url = normalizeSiteUrl(draft.url);
  const username = draft.username.trim();
  if (!validUsername(username)) throw new CheckmkError("backend.enterTheCheckmkAutomationUser");
  return { id: draft.id, name, url, username };
}

/** A saved secret belongs to the site URL's origin and the user it was given for. */
export function sameCredentialScope(saved: SiteConfig | undefined, draft: SiteDraft): boolean {
  return Boolean(saved && new URL(saved.url).origin === new URL(draft.url).origin && saved.username === draft.username);
}

/** Asks Ravelon to let the plugin reach the site, then for the automation secret. */
export async function askSecret(site: Pick<SiteConfig, "id" | "url" | "username">): Promise<boolean> {
  const origin = new URL(site.url).origin;
  const { granted } = await net.requestAccess({ origins: [origin], reason: i18n.t("checkmk.access.reason") });
  if (!granted.includes(origin)) throw new CheckmkError("checkmk.problem.accessDeclined");
  const { stored } = await secrets.prompt(secretSlot(site.id), {
    origin,
    label: `${i18n.t("checkmkPage.automationSecret")} (${site.username})`,
    help: i18n.t("checkmk.secret.help"),
  });
  return stored;
}

function newId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Saves a site. A new site, or one whose origin or user changed, needs the
 * secret again (Ravelon's dialog); otherwise the saved one stays.
 */
export async function saveSite(draft: SiteDraft, sites: SiteConfig[], replaceSecret = false): Promise<SiteConfig> {
  const checked = checkDraft(draft);
  const saved = sites.find((site) => site.id === checked.id);
  if (checked.id && !saved) throw new CheckmkError("backend.checkmkSiteNotFound");
  if (!saved && sites.length >= MAX_SITES) throw new CheckmkError("backend.youCanAddUpTo20Checkmk");
  const id = saved?.id ?? newId();
  const moved = !sameCredentialScope(saved, checked);
  const site: SiteConfig = {
    id,
    name: checked.name,
    url: checked.url,
    username: checked.username,
    ...(!moved && saved?.apiVersion ? { apiVersion: saved.apiVersion } : {}),
  };
  if (moved || replaceSecret) {
    const stored = await askSecret(site);
    if (!stored) throw new CheckmkError("backend.enterTheAutomationSecret");
  }
  await storage.setJSON(siteKey(id), site);
  if (!saved) await storage.setJSON(SITES_KEY, [...sites.map((item) => item.id), id]);
  return site;
}

export async function removeSite(id: string, sites: SiteConfig[]): Promise<void> {
  await secrets.delete(secretSlot(id)).catch(() => {});
  await storage.delete(siteKey(id));
  await storage.setJSON(
    SITES_KEY,
    sites.filter((site) => site.id !== id).map((site) => site.id),
  );
}
