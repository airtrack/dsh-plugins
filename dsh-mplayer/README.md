# mplayer for DSH

mplayer is a local web video player (file browser + native Range streaming).
This package turns it into a DSH plugin: an **mplayer 媒体库** entry in the left
panel opens the full player inside DSH, and the Express API that fronts the
filesystem runs inside the DSH Host process instead of a separate server or port.

## Usage

1. Open **mplayer 媒体库** in the left panel.
2. Browse `$HOME`, discovered volumes, or configured mounts, then pick a video.
3. Use the panel's own controls: playback list, subtitles, playback speed,
   single-file / A-B range loop (reads sibling `<video stem>.abloop.json`
   files), fullscreen, picture-in-picture, and mplayer's keyboard shortcuts. The
   route (folder / playing file) lives in component state, so DSH's URL and
   Back/Forward history are left alone.

The panel keeps mplayer's Chinese interface copy and its own dark/light theme
toggle; the default follows DSH's active colour scheme.

## Configuration

The bundle row accepts optional keys in `cordis.patch.yml`:

```yaml
- insert:
    - id: mplayer
      name: '@local/dsh-mplayer'
      config:
        root: /Users/you/Movies
        mounts:
          - /Volumes/ExternalSSD
          - name: NAS
            path: /Volumes/NAS/movies
        discoverVolumes: true
        mediaCacheDays: 7
```

| Key | Env fallback | Default |
| --- | --- | --- |
| `root` | `MPLAYER_ROOT` | `$HOME` |
| `mounts` (paths or `{name, path}`) | `MPLAYER_MOUNTS` (`:`-separated) | none |
| `discoverVolumes` | `MPLAYER_NO_VOLUMES=1` disables | `true` |
| `mediaCacheDays` | `MPLAYER_MEDIA_CACHE_DAYS` | `7` (`0` disables) |

`MPLAYER_PORT` / `MPLAYER_HOST` do not apply: the API shares DSH's web server.

## Data and privacy

- The browser talks to `/plugin-mplayer/api/...`; no second process or port.
- File listings, probe results and video bytes stay on the machine. Nothing from
  the library is sent to the model.
- The route is registered with `auth: 'required'`, so WebServer and Connection
  apply the Host/Origin fence and the browser-authentication check before the
  handler runs: only an authenticated DSH browser (or a reverse proxy that
  already enforces auth) can list files or stream them.
- The default root is `$HOME` and mounted drives are discovered automatically;
  the panel can therefore browse anything the DSH host user can read. Set
  `root`/`mounts` to narrow it, or disable hidden files in the panel toolbar.
- The panel theme and the autoplay-next preference live in the browser's
  `localStorage`; no playback history or resume position is stored. The two DSH
  profiles that share a browser origin share those preferences.

## Limitations

- mplayer's server-side transcode fallback is still a reserved interface
  (`serverTranscode: false`); playback relies on the browser's native codecs,
  with the lossless `hev1 → hvc1` correction for HEVC.
- Deleted/renamed files, unreadable directories, and ejected drives surface as
  the panel's own error states.
- Route state is not restored after switching DSH panels: reopening mplayer
  starts at the file browser.

## Development

mplayer's sources are vendored under `vendor/mplayer` (a copy, not a
dependency). `scripts/build.mjs` builds both halves:

```bash
node scripts/build.mjs   # writes index.js and client.js
```

- `host/index.ts` mounts mplayer's Express app on the DSH `webServer` at
  `/plugin-mplayer` with `auth: 'required'` route admission.
- `web/entry.tsx` renders the vendored React app inside the `main` slot with
  DSH theme following and the scoped stylesheet; the sidebar entry registers in
  `sidebar.panellist` with the matching `mplayer` id.

`patches/mplayer-dsh.patch` records the edits applied to the vendored copy
(API prefix, in-memory routing, scoped theme). After syncing a newer mplayer
checkout, reapply them with:

```bash
scripts/sync-from-mplayer.sh
```

The plugin is installed into a profile by linking this directory as a bundle;
no build step runs at install time. After rebuilding, refresh the DSH page to
load the new client bundle; a Host change needs a DSH restart.
