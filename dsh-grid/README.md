# Grid for DSH

Grid is a home service console for AutoProxy, Gatewaysocks and STunnel. This
package turns it into a DSH plugin: a **Grid** entry in the left panel opens the
full console, and the BFF that fronts the device APIs runs inside the DSH Host
process instead of a separate server.

## Usage

1. Open **Grid** in the left panel.
2. Add a device (name + IP) from **总览** or **设备管理**.
3. Add an AutoProxy instance (device + Admin API port), Gatewaysocks instances
   (one per process, `--netstat` port), and STunnel instances (`[admin]` port).
4. Manage AutoProxy rules, domain sets, hosts and GeoIP from the AutoProxy page.
   Gatewaysocks and STunnel pages are read-only. For `hybrid` STunnel clients the
   overview also shows the QUIC / TLS-TCP failover state, the background QUIC
   recovery probe, the reverse-proxy transport policy, and the switch thresholds
   reported by `/status` and `/meta`.

The panel follows DSH's light/dark theme and keeps Grid's own navigation rail.
Grid's interface copy is Chinese by design.

## Data

The inventory is stored at `$DSH_HOME/dsh-grid/db.json` (usually
`~/.dsh/dsh-grid/db.json`). Set `GRID_DATA_DIR` before starting DSH to point the
plugin at another directory. A version 1 or 2 `db.json` from the standalone Grid
app is migrated on first load.

Device requests go from the DSH Host process to the LAN addresses configured in
the inventory; nothing from the inventory is sent to the model. The
`/plugin-grid` route is registered with `auth: 'required'`, so WebServer and
Connection apply the Host/Origin fence and the browser-authentication check
before the handler runs: only an authenticated DSH browser (or a reverse proxy
that already enforces auth) can read or change the inventory. Keep the DSH web
server on loopback or behind your reverse proxy as usual.

Two DSH profiles (desktop and web) that run at the same time share this one
inventory file, so concurrent edits race at the file level.

## Development

The Grid sources are vendored under `vendor/grid` (a copy, not a dependency).
`scripts/build.mjs` builds both halves:

```bash
node scripts/build.mjs   # writes index.js and client.js
```

- `host/index.ts` mounts Grid's Hono BFF on the DSH `webServer` at
  `/plugin-grid`.
- `web/entry.tsx` renders the vendored React app inside the `main` slot with a
  memory router, the page's React runtime, DSH theme following, and a scoped
  stylesheet.
- `patches/grid-dsh.patch` records the edits applied to the vendored copy;
  `scripts/sync-from-grid.sh` reapplies them after syncing a newer Grid source.

The plugin is installed into a profile by linking this directory as a bundle;
no build step runs at install time. After rebuilding, refresh the DSH page to
load the new client bundle; a Host change needs a DSH restart.
