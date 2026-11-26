# Checkmk for Ravelon

Read-only status from your [Checkmk](https://checkmk.com) sites on a
**Checkmk** page: hosts with their service counts, a host's services,
current CPU, memory, filesystem and disk IO values, and metric history.

- Several sites: site URL and automation user here, the automation secret in
  Ravelon's own dialog and your vault. The plugin never sees it.
- REST API `v1` (Checkmk 2.5), falling back to `1.0` (Checkmk 2.0 to 2.4).
  Metric history needs Checkmk 2.1 or later.
- HTTPS only, except for a site on this computer.

Source: <https://github.com/ravelon-app/ravelon-plugins/tree/main/src/checkmk>.
