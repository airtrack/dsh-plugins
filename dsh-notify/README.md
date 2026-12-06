# macOS notifications

Posts a Notification Center banner when a session needs you back:

| moment | event source | banner |
|---|---|---|
| a turn ends | `session/event` → `turn/end` | 会话已完成 / 会话出错了 / 会话被阻塞 / 会话达到输出上限 |
| an agent asks you something | `user-questions/request` (waterfall) | 等待你的回答 |
| an agent waits for a tool decision | `approval/request` (waterfall) | 等待你的批准 |

`aborted` (you cancelled), `interrupted` (crash repair on resume), and `forked`
turns never notify, and neither do delegated sub-agent sessions unless
`includeSubagents` is on. A `turn/end` waits out `settleMs` and a following
`turn/start` cancels it, so a burst of queued turns rings once.

## Delivery

`/usr/bin/osascript` runs one fixed script; title, subtitle, body, and sound are
passed as argv items, never interpolated into AppleScript source. No binary is
bundled and no accessibility permission is needed. The first banner may need
**System Settings → Notifications → Script Editor** to allow it: `display
notification` is attributed to Script Editor, and macOS silently drops banners
for an app with no notification permission.

`backend: terminal-notifier` uses a user-installed helper instead (clickable
banners); it is not bundled here.

## Configuration

Edit the row in the profile's `cordis.patch.yml` (override `config:` completely),
or change `config:` in this bundle's own `cordis.patch.yml`. Values are validated
and clamped: non-finite delays fall back to their default and clamp to
0–60000 ms, unknown `notifyOn` entries are dropped, unknown `locale` falls back
to `zh`, and unknown `backend` falls back to `osascript`.

```yaml
enabled: true
sound: Glass          # "" = silent
locale: zh            # zh | en
backend: osascript    # osascript | terminal-notifier
osascript: /usr/bin/osascript
notifier: terminal-notifier
notifyOn: [turn-end, question, approval]
includeSubagents: false
onlyWhenAway: false   # probe `lsappinfo front`; failures fail open (notify)
settleMs: 2500
minIntervalMs: 1500
```

## Troubleshooting

1. If no banner appears, allow **Script Editor** under System Settings →
   Notifications, or switch to `terminal-notifier`.
2. Diagnostics (a missing notifier, a non-zero exit, a timeout) are logged once
   through the plugin logger; they never fail a turn.
3. The two waterfall listeners are registered with `prepend` on purpose: the
   browser answerer is an earlier listener and claims the request by returning
   an answer, which would end the chain before this plugin ever saw it.

## Notes

- Notifications are skipped on non-macOS platforms with one diagnostic; the row
  stays installed and active.
- The plugin never answers a question or an approval: both waterfall listeners
  call `next()` on every path, before any notification work runs.
