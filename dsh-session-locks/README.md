# Session write access (会话写权切换)

A DSH bundle that adds a sidebar panel for **moving a session's write lock from one DSH host to the other** on macOS.

## Why

A session's write right is a kernel `flock` held on `session.lock` inside the session directory. The lock belongs to the DSH host process that opened the session and is released only when that process exits. There is no "release the lock for this session" API.

When the desktop app and the launchd-managed web host are both resident, both see the same global session corpus (`~/.dsh/sessions`). The end that opened a session holds the lock; the other end can read history but sending fails with `session/writer-held` ("当前会话已被占用").

This plugin adds the two manual escape hatches, plus the lsof evidence behind them.

## Where it appears

A new sidebar panel icon, **Session locks** (`会话写权`), opening a page titled **Session write access** (`会话写权切换`). The actions come first, followed by the lock evidence. It shows:

- the current host (desktop or web, profile, PID);
- the desktop app and the launchd web job, with their session-lock counts;
- every `session.lock` holder lsof reports, grouped by PID, with the sessions it holds;
- the two manual actions, an inline confirmation for each, and a step-by-step result.

## The two actions

**Quit desktop DSH (`关闭桌面端 DSH`)**

```sh
osascript -e 'quit app "DeepSeek Harness"'
```

DeepSeek Harness quits normally, the App sends the host an IPC shutdown, and the host disposes its sessions and releases all of its session locks. The first call may require macOS automation authorization (System Settings > Privacy & Security > Automation).

**Restart web DSH (`重启 web 端 DSH`)**

```sh
launchctl kickstart -k gui/$UID/dsh
```

launchd sends SIGTERM; DSH treats it as a normal stop request (`fiber.dispose()` → each agent's teardown → close write handles → release locks → exit 0), and KeepAlive starts it again within a few seconds. If kickstart fails, the same action falls back to `launchctl kill SIGTERM gui/$UID/dsh`.

**Fallback: force-quit the lock-holding desktop host.** The panel offers an explicit SIGTERM fallback at any time, and surfaces it prominently after a refused automation authorization or after a graceful quit left locks behind. It sends `SIGTERM` to the desktop host PIDs that lsof reported holding `session.lock` (never to this host and never to the web host). This needs no automation permission. It appears only while `capabilities.forceQuit` is true and always asks for confirmation; on the desktop page it is unavailable because the only target would be this host (use ⌘Q instead).

## Consequences and switching workflow

Both actions interrupt **every** running session and turn on the target host, not only the session you want to move. The confirmation states this.

- Switching **from desktop to web**: on the web page, open the session, then use **Quit desktop DSH**.
- Switching **from web to desktop**: on the desktop app, open the session, then use **Restart web DSH**.
- After switching, close or leave the other end's page. If that page is still sitting on the session, its reconnect follows the session again (`activate: true`) and takes the write lock back.
- The restarted web end disconnects for a few seconds; refresh its page. The panel shows a reconnect banner when it detects the disconnect.
- The page that runs the action may be the host being terminated (desktop page → quit desktop; web page → restart web). The panel warns about this before confirming.

## Checking that the lock was released

The result panel reports how many locks were released and how many remain. For a shell check:

```sh
lsof -n -F pcn $(ls -d ~/.dsh/sessions/*/*/session.lock)
```

## Configuration

`cordis.patch.yml`:

| Key | Default | Meaning |
| --- | --- | --- |
| `desktopAppName` | `DeepSeek Harness` | AppleScript application name and app bundle executable name |
| `desktopAppPath` | `/Applications/DeepSeek Harness.app` | Bundle used for installed/running detection |
| `launchdLabel` | `dsh` | launchd job label |
| `launchdDomain` | `gui/<uid>` | launchd domain |
| `sessionRoot` | `<DSH_HOME>/sessions` | Shared session corpus |
| `quitTimeoutMs` | `15000` | How long a quit waits for locks to drop |
| `restartTimeoutMs` | `25000` | How long a restart waits for a new PID |
| `forceTimeoutMs` | `12000` | How long SIGTERM waits for locks to drop |
| `execTimeoutMs` | `15000` | Bound for one external command |
| `automationTimeoutMs` | `60000` | Bound for the osascript quit, including the first macOS automation prompt |
| `stateCacheMs` | `1200` | Short cache for concurrent state reads |
| `settleMs` | `350` | Delay before an action starts, so the HTTP response leaves first |

`DSH_PROFILE` is read by the Host and sent to the page. It selects the "current host" label, the self-target warning, and which action is marked as affecting this page. Both buttons are available on both ends; the actions themselves do not depend on the profile name.

## Install

The bundle must be installed in **both** profiles, because each host serves its own page and runs its own command executor:

1. In each profile, open **Plugins > Add plugin** and choose this package directory. This installs the dependency, adds the bundle to that profile's `dsh.profile.bundles`, and activates its patch.
2. If you install from a shell instead, `dsh plugin --profile <name> add /path/to/dsh-session-locks` only forwards `pnpm add`; also add `"@local/dsh-session-locks"` to `dsh.profile.bundles` in that profile's `package.json`, then restart the host.

Installing in one profile only leaves that end unable to release the other end's locks. The web profile's Plugins page installs into the web host; the desktop app's Plugins page installs into the desktop host.

The Host half needs no build step. The Client half is a plain `window.__ModuleLoader__` module; a page refresh picks it up after installation. Replacing the package on disk requires a Host restart to load a fresh copy of the Host module; the browser half is served on each page load.

## Limits

- macOS only (`lsof`, `launchctl`, `osascript`). The route answers 501 elsewhere.
- Every action is deliberately user-triggered; the plugin adds no agent tool.
- The web route accepts only the fixed operation names `state`, `quitDesktop`, `forceQuit`, and `restartWeb`; it cannot be turned into an arbitrary command runner. The route is registered with `auth: 'required'`, so WebServer and Connection apply the Host/Origin fence and the browser-authentication check before the handler runs.
- The panel reads lock holders with lsof, so a process must already be visible to that user's lsof to appear. It does not read session titles; it shows the session id and the escaped workspace directory.
- `SIGTERM` fallback kills only the lock-holding host process. The desktop app may keep running and could reopen that session later, which is why graceful quit is the primary action.
