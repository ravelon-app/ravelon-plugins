# Ravelon plugins

Ravelon's official plugins and the signed catalog Ravelon reads to offer
them. Ravelon 0.16 and later show these plugins under **Settings → Plugins →
Browse**, labelled **Official**.

| Plugin        | Id                      | What it adds                                                                                                                                                         |
| ------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calagopus     | `app.ravelon.calagopus` | Game servers of [Calagopus](https://calagopus.com) panels: a page, a server pane, a tool panel and palette entries; consoles, power, files, backups, users and nodes |
| Checkmk       | `app.ravelon.checkmk`   | Read-only host, service and metric status from [Checkmk](https://checkmk.com) sites, with metric history                                                             |
| Nyan Cat      | `app.ravelon.nyan-cat`  | A pixel-art panel with themes, chiptune and composer status                                                                                                          |
| Hello Ravelon | `app.ravelon.hello`     | The example for authors: a theme, commands, a page and a panel in plain HTML and JavaScript                                                                          |

## Official and third-party

A plugin is **Official** in Ravelon only when it was installed from this
repository's catalog, the catalog's signature verified with the key built
into Ravelon, and the installed files' fingerprint equals the signed entry.
Ids starting with `app.ravelon.` are reserved for these plugins; Ravelon
refuses them from a folder or a Git URL.

Every other plugin is **Third-party**: installed from a folder or a public
Git repository under **More**, reviewed by you, not by Ravelon.

## Install in Ravelon

1. **Settings → Plugins → Browse** lists the official plugins (Ravelon
   fetches the catalog only when you open Browse or press Refresh).
2. **Install**, then turn the plugin on. The review dialog lists what it may
   do (its capabilities and the addresses it may reach).
3. **Update available** appears when the catalog has a newer version. An
   official update that asks for nothing new stays on; one that asks for more
   shows the review dialog again.

An administrator can turn the catalog off with `plugins.catalog: false` in
Ravelon's machine policy.

## How plugins stay safe

Plugins are static files (HTML, CSS, JavaScript, images, fonts, audio) shown
in a sandboxed frame with no network access of its own. Everything powerful
runs in Ravelon behind a capability you approved:

- Network requests go through `ravelon.net.fetch` and `ravelon.net.socket`,
  only to addresses the manifest names or you allowed.
- Secrets (API keys, automation secrets) are entered in Ravelon's own dialog
  or approved in your browser and kept in your vault. A plugin refers to a
  secret by name (`{{secret:<slot>}}`); Ravelon puts it into requests to the
  address it belongs to. Plugin code never sees it.

See [docs/plugin-api.md](docs/plugin-api.md) for everything a plugin can use.

## Repository layout

```
packages/sdk/        @ravelon/plugin-sdk: ravelon.d.ts, typed bridge, i18n, CSS kit, dev mock bridge
src/<name>/          sources of the built plugins (Vite + React + TypeScript)
plugins/<id>/        the installable folder of every plugin (built output committed)
scripts/             build, verify, catalog and signing
docs/                plugin API, catalog format, design notes
```

## Develop

Node 22 or later.

```sh
npm ci
npm run dev --workspace src/calagopus   # http://127.0.0.1:5392, with fake panels
npm run dev --workspace src/checkmk     # http://127.0.0.1:5393, with a fake site
npm run lint && npm run typecheck && npm test
npm run build                           # src/* → plugins/*
npm run verify                          # manifests, limits, plugins/* equals a fresh build
```

The dev servers run each plugin in a normal browser with the SDK's mock
bridge (`?surface=pane`, `?surface=panel`, `?locale=de`, `?scheme=light`).
In Ravelon, install a copy of a plugin folder under another id with
**More → Install from folder…**.

## Contribute a plugin

Official plugins are maintained here; see [CONTRIBUTING.md](CONTRIBUTING.md).
A new official plugin needs:

1. its folder in `plugins/app.ravelon.<name>/` (plain files), or its source
   in `src/<name>/` with `"ravelonPlugin": { "id": … }` in its package.json;
2. a manifest that passes `npm run verify`: `engines.ravelon` `>=0.16.0`,
   author `Ravelon`, English and German strings, the fewest capabilities it
   needs;
3. an entry in `catalog-meta.json` (categories, homepage);
4. a review by the maintainers.

Merging to `main` publishes it: the catalog workflow builds and verifies the
plugins, writes `catalog/index.json` for that commit, signs it and commits
both files to the branch `catalog`. Details in [docs/catalog.md](docs/catalog.md).

Your own plugin does not have to live here: publish it in your own Git
repository and install it as a third-party plugin.

## License

MIT, see [LICENSE](LICENSE).
