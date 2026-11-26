// The Hello page: a full page with a rail entry (manifest version 2). It
// reads the frame's `init` event, follows Ravelon's language and theme, and
// uses the bridge for storage, a notification, a command and the open tabs.
// Plain JavaScript, no build step, nothing from the network.
const ravelon = window.ravelon;

const STRINGS = {
  en: {
    title: "Hello from a plugin page",
    intro: "This page runs in a sandbox and talks to Ravelon only through window.ravelon.",
    surface: "Shown as",
    language: "Language",
    scheme: "Theme",
    bridge: "Bridge version",
    clicked: "Clicked (kept in plugin storage):",
    count: "Count",
    notify: "Show notification",
    hosts: "Go to hosts",
    tabs: "Open tabs",
    noTabs: "No open tabs",
    notification: "Hello from the Hello Ravelon plugin",
  },
  de: {
    title: "Hallo von einer Plugin-Seite",
    intro: "Diese Seite läuft in einer Sandbox und spricht nur über window.ravelon mit Ravelon.",
    surface: "Angezeigt als",
    language: "Sprache",
    scheme: "Design",
    bridge: "Bridge-Version",
    clicked: "Geklickt (im Plugin-Speicher):",
    count: "Zählen",
    notify: "Benachrichtigung zeigen",
    hosts: "Zu den Hosts",
    tabs: "Offene Tabs",
    noTabs: "Keine offenen Tabs",
    notification: "Hallo vom Plugin Hello Ravelon",
  },
};

let strings = STRINGS.en;

function setLanguage(locale) {
  const base = String(locale || "en").toLowerCase().split("-")[0];
  strings = STRINGS[base] || STRINGS.en;
  document.documentElement.lang = STRINGS[base] ? base : "en";
  for (const element of document.querySelectorAll("[data-text]")) element.textContent = strings[element.dataset.text] ?? "";
  document.getElementById("language").textContent = locale || "en";
}

function showInit(init) {
  document.getElementById("surface").textContent = init ? `${init.surface} ${init.surfaceId}` : "page";
  document.getElementById("bridge").textContent = String(ravelon ? ravelon.version : "none");
  setLanguage(window.helloEarly.locale || (init && init.locale) || navigator.language);
}

function showScheme() {
  document.getElementById("scheme").textContent = (ravelon && ravelon.theme && ravelon.theme.scheme) || "dark";
}

async function showCount() {
  document.getElementById("count").textContent = (await ravelon.storage.get("clicks")) ?? "0";
}

async function showTabs() {
  const list = await ravelon.workspaceTabs();
  document.getElementById("tabs").replaceChildren(
    ...(list.length ? list : [{ title: strings.noTabs, kind: "" }]).map((tab) => {
      const item = document.createElement("li");
      item.textContent = tab.kind ? `${tab.title} (${tab.kind})` : tab.title;
      return item;
    }),
  );
}

if (window.helloEarly.init) showInit(window.helloEarly.init);
else showInit(null);
ravelon.on("init", showInit);
ravelon.on("locale", (payload) => setLanguage(payload.locale));
ravelon.on("theme", showScheme);
ravelon.on("visibility", (payload) => payload.visible && showTabs().catch(() => {}));
showScheme();

document.getElementById("click").addEventListener("click", async () => {
  const next = Number((await ravelon.storage.get("clicks")) ?? "0") + 1;
  await ravelon.storage.set("clicks", String(next));
  await showCount();
});
document.getElementById("notify").addEventListener("click", () => ravelon.notify(strings.notification, "ok"));
document.getElementById("hosts").addEventListener("click", () => ravelon.runCommand("page.hosts"));

showCount().catch(console.error);
showTabs().catch(console.error);
