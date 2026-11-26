# The official catalog

Ravelon learns about official plugins from a signed catalog on the orphan
branch `catalog` of this repository:

- `https://raw.githubusercontent.com/ravelon-app/ravelon-plugins/catalog/index.json`
- `https://raw.githubusercontent.com/ravelon-app/ravelon-plugins/catalog/index.json.minisig`

The format is the contract of ravelon-app
(`docs/superpowers/specs/2026-11-26-plugin-platform.md` §3 and §4); Ravelon
checks it in `src-tauri/src/plugins/catalog.rs`.

## `index.json`

```json
{
  "catalogVersion": 1,
  "generatedAt": "2026-11-26T12:00:00Z",
  "repository": "https://github.com/ravelon-app/ravelon-plugins",
  "commit": "<40-hex sha of main that contains the plugin files>",
  "plugins": [
    {
      "id": "app.ravelon.calagopus",
      "name": "Calagopus",
      "version": "1.0.0",
      "description": "…",
      "author": "Ravelon",
      "homepage": "https://github.com/ravelon-app/ravelon-plugins/tree/main/src/calagopus",
      "engines": { "ravelon": ">=0.16.0" },
      "level": "panel",
      "capabilities": ["net:fetch", "…"],
      "categories": ["game-servers"],
      "path": "plugins/app.ravelon.calagopus",
      "fingerprint": "sha256:<64 hex>",
      "files": [{ "path": "ravelon-plugin.json", "size": 1234, "sha256": "<64 hex>" }]
    }
  ]
}
```

- `catalogVersion` is `1`; unknown fields are an error; at most 200 plugins;
  at most 2 MiB; `commit` is 40 lowercase hex.
- Every `id` starts with `app.ravelon.` and is unique; `files` obey the plugin
  limits. Plugins are sorted by id, files by byte-wise path.
- Name, version, description, author, engines, level and capabilities come
  from each manifest; `categories` and `homepage` from
  [`catalog-meta.json`](../catalog-meta.json) (homepage defaults to the
  plugin's folder on `main`).
- Ravelon downloads each file from
  `https://raw.githubusercontent.com/ravelon-app/ravelon-plugins/<commit>/<path>/<file path>`
  (immutable per commit), checks size and SHA-256, then the whole set
  against `fingerprint`, then the manifest against `id` and `version`. Any
  mismatch installs nothing.

The fingerprint is SHA-256 over `ravelon-plugin-fingerprint-v1\0` and, for
every file in byte-wise path order, `u64 LE path length`, the path,
`u64 LE content length` and the content, written `sha256:<hex>`. Dot-named
entries are not part of a plugin. Cross-check fixture
(`test/fixtures/fingerprint`: `ravelon-plugin.json` = `{"a":1}` without a
newline, `b/c.txt` = `hi\n`):

```
sha256:a00814da5bf3dfd90536a92a0b652b7185943d771744bea80befd24ae6e1b1e9
```

## Signature

`index.json.minisig` is a minisign signature (Ed25519, prehashed `ED` with
BLAKE2b-512, the format of Tauri's updater) over the exact bytes of
`index.json`, made by [`scripts/minisign.mjs`](../scripts/minisign.mjs) with
Node's Ed25519. The trusted comment is `catalog <commit> <generatedAt>`.
Ravelon checks the signature before it parses anything, with the public key
compiled into it (`OFFICIAL_CATALOG_KEY`), also in
[`catalog-public-key.txt`](../catalog-public-key.txt):

```
RWQEHNV0z5x0trHKrJpggpXX949umdkdG3A+CIVQ4EjLYzRu+AgIyBu+
```

The private key is the GitHub Actions secret `CATALOG_SIGNING_KEY` (base64
of keyId(8) || seed(32)), with an offline backup held by the maintainer. It
is never printed, written to a file or passed on the command line.

## Release flow

1. A pull request changes a plugin (and its built output in `plugins/`).
   CI runs lint, typecheck, tests, build and verify; verify fails when
   `plugins/` differs from a fresh build or a manifest breaks a rule.
2. Merging to `main` runs `.github/workflows/catalog.yml` (one run at a time).
   Job `verify` installs the npm dependencies and builds and verifies again,
   without the secret. Job `publish` installs nothing and runs only the
   catalog and signing scripts, which use Node's built-in modules alone:
   `node scripts/catalog.mjs --commit <main sha>`, `node scripts/sign.mjs`
   with the secret, `node scripts/sign.mjs --verify` against
   `catalog-public-key.txt`, then a commit of `index.json` and
   `index.json.minisig` to the branch `catalog`. Keep those scripts free of
   npm dependencies.
3. Ravelon shows the new versions the next time someone opens
   Settings → Plugins → Browse or presses Refresh.

Locally, a dry run with a throwaway key:

```sh
key=$(node scripts/minisign.mjs generate)
node scripts/catalog.mjs --out catalog/index.json
CATALOG_SIGNING_KEY=$(node -p "JSON.parse(process.argv[1]).secret" "$key") node scripts/sign.mjs
node -p "JSON.parse(process.argv[1]).publicKey" "$key" > catalog/test-key.txt
node scripts/sign.mjs --verify --public-key-file catalog/test-key.txt
```

`catalog/` is ignored on `main`.
