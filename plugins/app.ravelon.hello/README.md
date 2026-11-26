# Hello Ravelon

The example plugin for authors: one of each thing a plugin can contribute,
in plain HTML and JavaScript, no build step, nothing from the network.

- a theme (**Hello Dusk**),
- two commands (open the panel, go to hosts),
- a page (`page.html`, manifest version 2) that reads its `init` event,
  follows Ravelon's language (English and German) and theme, and uses the
  bridge for storage, a notification, a command and the open tabs,
- a tool panel (`panel/index.html`).

See [docs/plugin-api.md](https://github.com/ravelon-app/ravelon-plugins/blob/main/docs/plugin-api.md)
for everything a plugin can use. To start your own, copy this folder, give it
an id outside `app.ravelon.` (that prefix is reserved for official plugins)
and use **Settings → Plugins → More → Install from folder…**.
