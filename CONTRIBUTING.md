# Contributing

Thanks for helping with Ravelon's official plugins.

- **Issues** for bugs and ideas; say which plugin and Ravelon version.
- **Pull requests** against `main`, one topic each. CI must be green:
  `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and
  `npm run verify` (which fails when `plugins/` differs from a fresh build,
  so commit the build output with the source change).
- **Strings**: English is the source; German is required; keep other
  languages' keys when you change a message. Use short, plain words.
- **Capabilities**: ask for the least a plugin needs, and say why in the PR.
  No remote URLs, no source maps, no `eval`, no workers, nothing that
  creates its own Trusted Types policy.
- **Versions**: raise the plugin's `version` in its manifest with every
  change to its files; the catalog lists what is on `main`.
- **Security**: report vulnerabilities privately to the maintainers, not in
  a public issue.

By contributing you agree that your contribution is licensed under the MIT
license of this repository.

## CI runners

CI uses self-hosted Linux X64 runners. Fork pull requests target the
`public-forks` group and need disposable workers isolated from internal
networks and release credentials.
Maintainers must enforce isolation and review fork workflows in GitHub
settings. A pull request can change the workflow itself.
