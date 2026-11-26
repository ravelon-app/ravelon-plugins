# Ravelon plugin API

How to write a Ravelon plugin: the folder, the manifest (versions 1 and 2),
the sandbox and the `window.ravelon` bridge (protocol 2, Ravelon 0.16 and
later). It follows the plugin platform contract of ravelon-app
(`docs/superpowers/specs/2026-11-26-plugin-platform.md`, §5 and §8) and is
kept in sync with ravelon-app's `docs/plugins.md`. The TypeScript types are
in [`packages/sdk/ravelon.d.ts`](../packages/sdk/ravelon.d.ts).

A plugin runs no native code: no Rust, no Node, no shell, no WebAssembly
backend. Everything powerful runs in Ravelon behind a capability the person
approved, and Ravelon checks every call again in its native core.

## Folder

```
my-plugin/
  ravelon-plugin.json      the manifest (required)
  page.html                a page, pane or panel, if the plugin has one
  app.js, app.css          further files the frames load (relative paths)
  locales/en.json          the plugin's own strings, when it declares locales
```

Limits, checked on install and every time Ravelon reads the plugin: at most
500 files and 20 MiB together, at most 16 folders deep; names of letters,
digits, `.`, `_` and `-`; names starting with a dot are not part of the
plugin; no symbolic links or junctions anywhere.

The plugin's **fingerprint** is SHA-256 over
`ravelon-plugin-fingerprint-v1\0` and, for every file in byte-wise path
order, the path's length (u64 little endian), the path, the content's length
and the content. Turning a plugin on approves exactly that fingerprint; any
change to any file needs a new review (official catalog updates excepted, see
below).

## Manifest

```json
{
  "manifestVersion": 2,
  "id": "dev.example.status",
  "name": "Status",
  "version": "1.0.0",
  "description": "What it adds, in one sentence.",
  "author": "Example",
  "engines": { "ravelon": ">=0.16.0" },
  "contributes": {
    "themes": [],
    "commands": [{ "id": "open", "title": "Open Status panel", "opensPanel": "status" }],
    "panels": [{ "id": "status", "title": "Status", "entry": "panel.html" }],
    "pages": [{ "id": "main", "title": "Status", "icon": "activity", "entry": "page.html" }],
    "panes": [{ "id": "item", "title": "Status item", "entry": "pane.html" }],
    "locales": { "default": "en", "available": ["en", "de"] }
  },
  "network": { "hosts": ["https://api.example.com"], "userOrigins": true },
  "capabilities": ["net:fetch", "secrets", "storage:own", "workspace:open"]
}
```

| Field                   | Rules                                                                                                                                                                                                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manifestVersion`       | `1` or `2`. Version 1 has no `pages`, `panes`, `locales`, `network` or version 2 capabilities.                                                                                                                                                                             |
| `id`                    | Lowercase reverse-DNS, at least two dot-separated parts of letters, digits and inner dashes, 3–100 characters. `app.ravelon.` is reserved for official plugins.                                                                                                            |
| `name`                  | 1–64 characters.                                                                                                                                                                                                                                                           |
| `version`               | Semantic version.                                                                                                                                                                                                                                                          |
| `description`, `author` | Optional, up to 300 and 64 characters.                                                                                                                                                                                                                                     |
| `engines.ravelon`       | A semver range the running Ravelon must satisfy.                                                                                                                                                                                                                           |
| `contributes.themes`    | Up to 20; all 18 colour tokens as `#rrggbb`, optional terminal palette.                                                                                                                                                                                                    |
| `contributes.commands`  | Up to 50; `id`, `title`, exactly one of `runs` (a built-in command of the allowlist below) or `opensPanel`; optional `keybinding` (`Mod` plus `Alt`/`Shift` and a letter, digit or F-key).                                                                                 |
| `contributes.panels`    | Up to 10 tool panel tabs: `id`, `title`, `entry` (an `.html` file).                                                                                                                                                                                                        |
| `contributes.pages`     | Up to 3 full pages, each with a rail entry, an app-menu entry and a palette command "Open <title>". `icon` is one of `activity`, `gamepad`, `server`, `chart`, `cloud`, `database`, `globe`, `puzzle`, `terminal`, `shield`, `box`, `bell` (anything else shows `puzzle`). |
| `contributes.panes`     | Up to 10 workspace pane types. Opened only by the plugin (`workspace.openPane`) or one of its palette items.                                                                                                                                                               |
| `contributes.locales`   | `default` and `available` language tags; the files are `locales/<lang>.json`.                                                                                                                                                                                              |
| `network.hosts`         | Up to 20 fixed origins `https://host[:port]` the plugin may reach without asking.                                                                                                                                                                                          |
| `network.userOrigins`   | `true`: the plugin may ask the person for more origins (`net.requestAccess`).                                                                                                                                                                                              |
| `capabilities`          | What the frames may ask for; only for plugins with a page, pane or panel. `net:*` needs `network.hosts` or `network.userOrigins`.                                                                                                                                          |

Unknown fields anywhere are an error. A plugin with a page, pane or panel is
level **panel** and needs the person's review; commands alone are
**declarative**; themes alone are **data** and only need a switch.

Commands may `run`: `palette.open`, `help.shortcuts`, `app.settings`,
`app.sidebar.toggle`, `page.hosts`, `page.terminal`, `page.files`,
`page.tunnels`, `page.monitoring`, `page.agents`, `page.keys`,
`page.snippets`, `page.settings`, `tab.new`, `tab.next`, `tab.prev`,
`pane.splitRight`, `pane.splitDown`, `pane.focusNext`, `pane.focusPrev`,
`pane.zoom`, `terminal.find`, `agents.newThread`.

### Capabilities

| Capability                         | Allows                                                             |
| ---------------------------------- | ------------------------------------------------------------------ |
| `notifications:show`               | A short notification                                               |
| `commands:run`                     | Built-in commands of the allowlist and the plugin's own            |
| `workspace:read`                   | Titles and kinds of the open workspace tabs                        |
| `storage:own`                      | The plugin's own key-value store in the vault                      |
| `composer:status`, `composer:band` | A status line under / a row above the agent composer               |
| `sound:play`                       | Audio without a click first                                        |
| `net:fetch`                        | HTTP requests to allowed origins                                   |
| `net:socket`                       | WebSockets to allowed origins                                      |
| `secrets`                          | Secrets kept in the vault, used by reference                       |
| `workspace:open`                   | Open the plugin's panes                                            |
| `editor:open`                      | Open Ravelon's editor on a remote file                             |
| `browser:open`                     | Open an allowed `https://` page in Ravelon's isolated browser pane |
| `links:open`                       | Open an `https://` link in the system browser                      |
| `clipboard:write`                  | Copy text (no clipboard read)                                      |
| `hosts:read`                       | Names, host names and groups of saved SSH hosts                    |
| `hosts:open`                       | Open a saved SSH host's session                                    |
| `palette:items`                    | Entries in the command palette                                     |

## The sandbox

Pages, panes and panels are shown in `<iframe sandbox="allow-scripts">` from
`ravelon-plugin://` with an opaque origin and the panel CSP:
`script-src 'self' 'unsafe-inline'`, `connect-src 'none'`, no frames, no
workers, `require-trusted-types-for 'script'` with only Ravelon's default
policy. So:

- Load only your own files, by relative path. No CDNs, remote fonts or
  images.
- No `fetch`, `XMLHttpRequest` or `WebSocket` of your own: use
  `ravelon.net.*`. That includes your own files: bundle what you need
  (translations, data) into your scripts.
- No `eval`, `new Function`, workers or nested frames; no library that
  creates its own Trusted Types policy. HTML strings pass through Ravelon's
  cleaner.
- Use classic scripts (`<script src="app.js" defer>`), not ES modules: an
  opaque origin cannot load module scripts from the plugin's scheme.

## The bridge

Ravelon puts its bridge at the top of every plugin HTML page. It sets the
theme's CSS variables on `:root` (`--bg`, `--bg-panel`, `--bg-elev`,
`--bg-hover`, `--bg-active`, `--line`, `--line-strong`, `--fg`,
`--fg-muted`, `--fg-dim`, `--accent`, `--accent-fg`, `--accent-soft`,
`--ok`, `--warn`, `--err`, `--info`, `--selection`, `--font-ui`,
`--font-mono`, `--radius`, `--fs-2xs` … `--fs-2xl`) and follows theme
changes. Build your styles from these and every theme, zoom and density
works.

Every call returns a promise and is rejected with an `Error` without its
capability, with bad arguments or over a rate limit: 30 UI calls per 10
seconds; 300 `net.*` and `storage.*` calls per 10 seconds per frame; at most
64 calls in flight per frame.

### Events

`ravelon.on(event, fn)` returns an unsubscribe function.

| Event        | Payload                                                 |
| ------------ | ------------------------------------------------------- |
| `init`       | `{ surface: "page"                                      | "pane"     | "panel", surfaceId, params, locale, pluginId, version }`, sent once after the frame is ready, before `theme` |
| `theme`      | `{ scheme: "dark"                                       | "light" }` |
| `locale`     | `{ locale }` when the person changes Ravelon's language |
| `params`     | new params when an open page is opened again            |
| `socket`     | `{ socketId, type: "open"                               | "message"  | "close"                                                                                                      | "error", data, code, reason }` |
| `visibility` | `{ visible }`                                           |

`init` may arrive before a deferred script subscribes. Keep it with a small
inline script right at the top of `<head>` (the SDK's
[`early-capture.js`](../packages/sdk/early-capture.js) does this in every
built frame; [Hello](../plugins/app.ravelon.hello/page.html) shows it by
hand).

### Version 1 calls

| Call                                                                                                                               | Capability                         |
| ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `ravelon.notify(text, kind)` (`info`, `ok`, `err`; ≤300 characters, ≤5 per 10 s)                                                   | `notifications:show`               |
| `ravelon.runCommand(id)`                                                                                                           | `commands:run`                     |
| `ravelon.workspaceTabs()` → `[{ title, kind }]`                                                                                    | `workspace:read`                   |
| `ravelon.storage.get/set/delete/keys` (string values up to 64 KiB, 1 MiB per plugin)                                               | `storage:own`                      |
| `ravelon.composer.status(text)`, `ravelon.composer.band(text, action)`                                                             | `composer:status`, `composer:band` |
| `ravelon.call(method, params)` with `theme.get`, `notifications.show`, `commands.run`, `workspace.tabs`, `storage.*`, `composer.*` | as above                           |

### Version 2 calls

**Network** (`net:fetch`, `net:socket`, `network.userOrigins`)

```js
const { status, headers, body } = await ravelon.net.fetch("https://api.example.com/v1/items", {
  method: "GET",
  headers: { Authorization: "Bearer {{secret:api}}" },
  responseType: "json",
  timeoutMs: 30000,
});
```

- `https://` on any port; `http://` only to this computer. The origin must
  be in `network.hosts` or granted. Redirects only within the origin (≤5).
  Request body ≤4 MiB (`body` text or `bodyBase64`), response ≤16 MiB,
  timeout default 30 s, at most 120 s.
- The result has only `content-type`, `content-length`, `etag`,
  `last-modified`, `location`, `retry-after` and `x-*` headers.
- `ravelon.net.requestAccess({ origins, reason })` asks the person (≤20
  origins, reason ≤200 characters) and resolves `{ granted }`; granted
  origins resolve without a dialog. `ravelon.net.origins()` lists them.
- `ravelon.net.socket(url, { protocols, headers, share })`: `wss://`, or
  `ws://` to this computer, under the same origin and secret rules. Its
  events come as `socket` events. With `share: "<key>"` the socket is shared
  by the plugin's frames: a second open joins it and first receives the
  buffered history (last 1,000 messages or 1 MiB). `socket.send(text)`,
  `socket.close()` (a shared socket ends with its last frame). Frames
  ≤1 MiB, ≤8 sockets per plugin. Sockets end when the plugin turns off, the
  vault locks or switches, or policy blocks plugins.

**Secrets** (`secrets`)

A plugin never sees a secret. It names a slot (`[a-z0-9._-]{1,64}`, ≤100
per plugin) and writes `{{secret:<slot>}}` into a header value; Ravelon
substitutes it only when the request goes to the origin the secret is bound
to (otherwise the call fails) and replaces every occurrence in the answer
with `[redacted]`.

- `ravelon.secrets.prompt(slot, { origin, label, help })` shows Ravelon's own
  dialog (password field, "Paste from clipboard") and resolves
  `{ stored }`.
- `ravelon.secrets.approveInBrowser(slot, { origin, url, callbackParam, valueParam })`
  opens the system browser at `url` (on `origin`) with
  `callbackParam=<one-use loopback URL>` appended and stores what comes back
  in `valueParam`, within five minutes. `secrets.cancel` stops it.
- `ravelon.call("secrets.has" | "secrets.list" | "secrets.delete", …)`:
  slot names and origins only, never values.

**Workspace, editor, browser, clipboard, hosts, palette**

| Call                                                                              | Capability        | Behaviour                                                                                                                                                              |
| --------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ravelon.workspace.openPane(paneId, { params, title, placement })` → `{ leafId }` | `workspace:open`  | `placement` `tab` (default), `right`, `down`; params JSON ≤4 KiB; title ≤80 characters                                                                                 |
| `ravelon.workspace.openPage(pageId, params)`                                      | none              | Navigates to the plugin's page; an open page gets a `params` event                                                                                                     |
| `ravelon.workspace.setTitle(title)`                                               | none              | Pane frames: the tab title                                                                                                                                             |
| `ravelon.editor.open({ title, language, read, write })`                           | `editor:open`     | `read`/`write` are request templates `{ url, method, headers }` Ravelon runs under the `net.fetch` rules; before writing it reads again and asks when the file changed |
| `ravelon.browser.open(url)`                                                       | `browser:open`    | Allowed `https://` page in Ravelon's isolated browser pane, no credentials                                                                                             |
| `ravelon.openExternal(url)`                                                       | `links:open`      | `https://` link in the system browser                                                                                                                                  |
| `ravelon.clipboard.writeText(text)`                                               | `clipboard:write` | ≤64 KiB                                                                                                                                                                |
| `ravelon.hosts.list()` → `[{ id, name, hostname, group }]`                        | `hosts:read`      | Saved SSH hosts, no users, keys or notes                                                                                                                               |
| `ravelon.hosts.open(id, { placement })`                                           | `hosts:open`      | Opens the host's SSH session as the person would                                                                                                                       |
| `ravelon.palette.setItems(items)`                                                 | `palette:items`   | ≤500 entries `{ id, title, subtitle, keywords, action: { openPage, params } \| { openPane, params, title } }`                                                          |

## Official plugins and updates

An official plugin (installed from the signed catalog, fingerprint equal to
the signed entry) that updates without changing its level, capabilities,
`network` or its commands' `runs` stays on without a new review. Any other
change, and every change to a third-party plugin, shows the review dialog
again.

## The SDK

[`packages/sdk`](../packages/sdk) (`@ravelon/plugin-sdk`, part of this
repository) has:

- `ravelon.d.ts`: the bridge's types;
- a typed wrapper (`net`, `openSocket`, `secrets`, `storage`, `workspace`, …,
  `whenInit()`, `secretRef(slot)`);
- `createI18n`: ICU messages (`{n, plural, …}`, `{x, select, …}`,
  `{n, number}`) from bundled `locales/*.json`, following the `init` and
  `locale` events, falling back per key to the default language;
- `ravelon.css`: buttons, inputs, lists, tables, tabs, badges, dialogs,
  empty, loading and error states from the theme variables only;
- `@ravelon/plugin-sdk/react` and `@ravelon/plugin-sdk/ui`: hooks and small
  components;
- `@ravelon/plugin-sdk/mock`: a stand-in bridge for `npm run dev` in a
  normal browser, with fake routes for `net.fetch` and fake sockets.
