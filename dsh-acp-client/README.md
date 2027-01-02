# dsh-acp-client

Use external coding agents that speak the [Agent Client Protocol](https://agentclientprotocol.com) as **session backends** inside DeepSeek Harness.

A new session can either run the harness's own agent (unchanged) or attach a configured ACP agent. An ACP session is still a normal DSH session — same sidebar, history, search, title, and persistence — but its turns are produced by the external agent: its models, its tools, its approvals.

## What it looks like

- In a blank session's composer tool row, an **ACP agent** chip sits next to the model selector. Pick a configured agent and the composer becomes that agent's frontend: on the left of its tool row, a `32px` `+` control opens the agent's commands and a mode select sits beside it, mirroring the native attach circle and permission-preset select; on the right are the agent chip, model/reasoning option chips, plan progress, and the `32px` circular send button. The ACP composer reuses native `@deepseek-ai/dsh-client-ui-primitives` (`StateDot`, portaled `Menu` and `Tooltip`, `Button`, `Input`, `Switch`, `DisclosureRow`, `DiffBlock`, `JsonBlock`, `InspectButton`, `CommandText`, `CodeBlock`) and follows the native card, tool row, and status strip geometry. On a narrow (mobile) card the control row collapses the native way: mode, model, and reasoning become icon triggers that open their menus, the agent chip becomes its status dot, and plan progress shortens, so the row stays one line. While a turn runs, the session's left-sidebar row uses the ACP pulsing blue `StateDot` instead of the native harness-agent spinner; it is driven by the plugin's own running state, so it appears even when no native harness Agent owns the turn. A completed turn keeps a green dot until that session is opened when it finished while another session was selected. The agent chip's menu holds **Logs** for inspecting ACP requests and agent stderr.
- When the agent asks for permission, the request runs through DSH's own approval service: the native approval card takes over the composer (allow once / reject, Enter / Esc), and the ask-plus-decision pair is written to the session log. The card shows the agent's tool title and command. If the profile composes no approval service, the session has no live agent, or the agent offers no one-shot allow option, the plugin renders a native-styled inline approval card keeping the full ACP option list alongside `Enter`/`Esc` keyboard shortcuts and IME composition guards.
- Assistant text streams into the normal chat flow. Agent tool calls are presented through the harness's own cards rather than a protocol-specific one: `execute` calls render as Bash rows with the command and exit status, reads as Read rows, edits/writes as file-mutation rows with the harness's diff card built from ACP diff blocks, searches as Search rows, and fetches as Web rows. Only calls whose kind has no native family keep a plain fallback row, without any protocol badge.
- The composer carries the agent's remaining ACP surfaces in the same native chip language: its **available commands** behind the left `+` control (choosing one inserts `/<name> ` into the draft), its session **mode** as the left select (including a one-click action to set or clear that mode as the default for new sessions on the same agent), and its **plan** progress (`done/total`, checklist menu) beside the model chips. The context meter's tooltip adds the cumulative cost when the agent reports it.
- The agent process starts lazily on attach and is shared by that backend's sessions. A crashed process is re-spawned on the next prompt; sessions try `session/resume`, then `session/load`, then a fresh remote session (the local transcript is always preserved).
- Model, reasoning level, and session mode are saved per session in `$DSH_HOME/acp-client/sessions.json`. After a host restart the composer shows that saved snapshot before the agent process starts, and the first prompt re-applies the values to the fresh agent (`session/set_config_option` with `session/set_mode` fallback) before sending it — so the turn runs with the chosen model and thinking level, not the new process's defaults.
- The backend selection and ACP session id are stored in `$DSH_HOME/acp-client/`; the session log itself stays a plain DSH log.

## Configure agents

Open **Settings → ACP agents**. The page edits `$DSH_HOME/acp-client/agents.json`:

```json
{
  "agents": [
    {
      "id": "claude-code",
      "name": "Claude Code",
      "command": "npx",
      "args": ["-y", "@agentclientprotocol/claude-agent-acp"],
      "env": {},
      "enabled": true,
      "defaultMode": "acceptEdits"
    }
  ]
}
```

Templates for Claude Code, Codex, Gemini CLI, and opencode are seeded on first run and can be re-added from the page. Where the running installation exposes `DSH_NODE_EXECUTABLE` and `DSH_INSTALL_DIR`, the page also offers **DeepSeek Harness (ACP server)**: the harness's own ACP backend, which needs no extra install and is the quickest way to try the flow.

Notes:

- **Command resolution.** The process is spawned from the harness host, not your interactive shell. Prefer an absolute path, or add `PATH` to `env`. A command that works in Terminal may not resolve from the GUI app.
- **Credentials.** Agents normally read an API key from the environment (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, …). Put it in the agent's `env`. Values are stored owner-only and shown only in the settings editor.
- **Default mode.** Optional `defaultMode` sets the mode id applied automatically when attaching a new session to that backend (editable in **Settings → ACP agents** or from the session's mode menu). Changing only `defaultMode` or `name` keeps the running backend process alive.
- **Test.** Each row has a **Test** button that spawns the agent, runs `initialize`, and reports its name/version/protocol — without creating a session.

## Behaviour and limits

- **Blank sessions only.** An external agent can be attached only before the session's first turn; once attached, open a new session if you want the native agent or a different ACP backend.
- **Text prompts.** Text input, streaming text/thoughts, tool lifecycle, plans, session modes, available commands, config options (model/effort), usage and cost, and permission requests are handled. Images/attachments, terminal callbacks, and elicitation are declined in this version; ACP image/resource tool content is shown as text placeholders.
- **No ACP heartbeat.** ACP has no "turn started" or progress-ping notification. The composer's working state is local (the turn is admitted before the agent connects), but the transcript's first reasoning/text/tool row appears only when the agent sends its first `session/update`. Chunk pacing and that first-output delay belong to the agent/model, not to ACP; a silent agent cannot be made to stream sooner. A cancelled prompt that never settles is closed locally after a 10-second grace period and the remote ACP session is closed, so an agent waiting on a wedged background task cannot block the composer forever; the next prompt reconnects and falls back to resume/load/new.
- **Tool presentation.** ACP calls are mapped onto the harness's native tool families for presentation (name, arguments, result metadata); the ACP tool identity and raw call stay in the runtime and the approval audit. Diff content becomes the harness's own diff card, and file mutations get the native open-file link.
- **Background tasks.** An agent can keep a turn open after its visible reply while a non-daemon background task or subagent still runs; ACP exposes this only through the tool call's content, not a dedicated event. The plugin keeps such a tool call open across later text segments, reports it in the composer status, and lets the agent's eventual terminal update settle it instead of inventing a failure. The sidebar uses the ACP pulsing dot instead of the native spinner for running ACP turns.
- **Permissions.** The native approval card is used when the host composes `approval` and the session has a live Agent (a cold session is resumed through the Session controller for its first prompt, which supplies one); a grant selects the agent's `allow_once` option and a refusal its `reject_once` option. Requests are withdrawn when the turn ends or is cancelled, so the audit pair stays inside the turn. Always-allow option sets and agent-less compositions fall back to the inline panel.
- **Filesystem callbacks.** `fs/read_text_file` is served for the session's workspace (reads resolve anywhere the agent asks); `fs/write_text_file` is confined to the session workspace. Gemini CLI and goose use these callbacks.
- **Not a full DSH agent.** For ACP sessions the native model picker and command palette are bypassed; retry/continue entries route through the ACP prompt. Compaction, goals, subagents, skills and plan mode do not apply to these sessions.
- **Shared process.** A crash or backend configuration change affects every session on that backend at once; each session reconnects (and re-applies its saved configuration) on its next prompt.
- **Host restart.** The mapping persists across hosts with atomic multi-host merge, including the configuration snapshot and selected model/thinking/mode. The composer shows them before the agent starts; the first prompt re-opens the session log (closing any orphaned turn as `interrupted`), reconnects the agent, and re-applies the selections before sending the prompt. Mode options restore through `session/set_config_option` when advertised via `configOptions`, with `session/set_mode` fallback otherwise. If resume is unavailable, `session/load` replays history with presentation updates suppressed while retaining commands, usage, and options; if neither works, a fresh remote session starts and the composer flags that the remote context was lost.
- **One process per backend.** Every session using the same configured backend shares one agent process and one ACP connection, with a separate ACP `sessionId` per DSH session. Starts are serialized per backend, so two sessions beginning at the same moment still share one process. A backend config change retires its process.

## Process lifecycle

- **Start:** when a blank session attaches that backend (spawn → `initialize` → `session/new`); on the first prompt of an existing ACP session after a host restart; and on the next prompt or attach after the agent process died. Nothing starts at plugin load or app boot.
- **One process per configured backend**, shared by every session on it. Settings → **Test** uses a separate short-lived process and never joins that pool.
- **Stop:** saving settings with a changed or removed backend; disabling the plugin or shutting down the host (and if the HTTP `POST /detach` API is used on a blank session when no other sessions remain on that backend). Shutdown closes stdin, waits briefly, then sends `SIGTERM` and finally `SIGKILL`.
- A finished turn, a closed page, or an archived session does not stop an idle backend; it stays warm for the next prompt.

Every ACP agent process starts with `http_proxy`, `https_proxy`, `HTTP_PROXY`, and `HTTPS_PROXY` set to `http://127.0.0.1:58080`. Put any of those keys in the agent's own environment object to override the default.

## Protocol

The transport is the official `@agentclientprotocol/sdk` (pinned to `1.4.0`, the version the running harness ships). The SDK owns NDJSON framing, JSON-RPC dispatch, the request/response method table, typed params, cancellation, and the permission response envelope; this bundle adds the subprocess lifecycle, session mapping, and the DSH event bridge.

It uses the stable ACP v1 surface: `initialize`, `authenticate`, `session/new`, `session/load`, `session/resume`, `session/prompt`, `session/cancel`, `session/set_config_option`, `session/set_mode` fallback, `session/close`, `session/update`, `session/request_permission`, and the fs callbacks. It advertises `fs.readTextFile`/`fs.writeTextFile` and no terminal/elicitation capabilities.

## Install

This directory is a local bundle:

1. **Settings → Plugins → Add plugin** (or the Plugin Manager) and choose this directory.
2. Enable **ACP agents**; the composer picker and settings page appear in the current Web page (reload if the client bundle was just installed).
3. Configure at least one agent, then open a new session and pick it.

## Dependencies

The plugin uses the official ACP client SDK, pinned to `@agentclientprotocol/sdk@1.4.0` (the version the running harness ships) with `zod`. For a linked local install, run `npm install` once in this directory; the bundle resolves its own `node_modules`. A packaged install follows the declared `dependencies`.

## Development

- `index.js` — host plugin: routes, configuration, session-controller guards.
- `lib/acp.js` — dependency-free ACP v1 client (NDJSON JSON-RPC, process lifecycle, fs helpers).
- `lib/manager.js` — backends, session mapping, ACP → DSH event translation, cold resume.
- `lib/tool-presentation.js` — maps ACP tool calls onto the harness's native tool families (arguments, result content, diff metadata).
- `client.js` — browser module: backend picker, ACP composer, fallback tool card, settings section.
- `locale/*.json` — display metadata; the runtime copy lives in `client.js`.

`lib/acp.js` can be exercised against the harness's own ACP server:

```sh
ELECTRON_RUN_AS_NODE=1 "<DSH Electron>" "<dsh>/node_modules/@deepseek-ai/dsh/lib/bin.js" acp
```

with an isolated `DSH_HOME`; `test/probe-dsh-acp.mjs` does exactly that. `test/manager-bridge-test.mjs` drives the host bridge against that server with a stub session and checks the emitted event sequence.

`test/background-turn-test.mjs` covers the background-task path and cancellation recovery. A scripted agent leaves a tool call open while it emits another text segment, then completes it; the test asserts the result is preserved instead of synthesized as a failure. A second scripted agent ignores `session/cancel`, and the test asserts the local close after the grace period writes an aborted `turn/end`, closes the step/tool, and clears the running state:

```sh
node test/background-turn-test.mjs
```

`test/native-approval-test.mjs` runs a scripted ACP agent (`test/fixtures/fake-permission-agent.mjs`) plus a stub approval service, and covers the native decision mapping, the audit-pair ordering inside the turn, cancellation, the resumed cold session, and every inline fallback:

```sh
node test/native-approval-test.mjs
```

`test/shared-runtime-test.mjs` attaches two sessions to the same backend concurrently and prompts both at once. It asserts one agent process, two distinct ACP session ids on that process, and that each session receives only its own updates:

```sh
node test/shared-runtime-test.mjs
```

`test/config-restore-test.mjs` uses a scripted agent whose resume deliberately reports fresh-process defaults. It simulates a host restart: the saved snapshot appears before the agent starts, and the prompt arrives after the saved model, thinking level, and mode have been re-applied. It also checks that a title announced during resume is ignored until a local user message exists, while a title announced during the prompt references that message:

```sh
node test/config-restore-test.mjs
```

`test/tool-presentation-test.mjs` covers the ACP → native tool family mapping and the result shapes those cards parse (bash exit markers, read envelope/lines, diff metadata, search/web arguments, fallback classification):

```sh
node test/tool-presentation-test.mjs
```

`test/session-data-test.mjs` covers the normalization of the ACP modes, plan, and available-command payloads the composer chips render:

```sh
node test/session-data-test.mjs
```

`test/protocol-compliance-test.mjs` and `test/bugfix-regression-test.mjs` cover ACP capability/version negotiation, `$/cancel_request` settlement, multi-host `sessions.json` merging, host lifecycle guards, client slot stability, inline approval keyboard/IME behavior, and `@deepseek-ai/dsh-client-ui-primitives` integration (using a mocked client React/Primitives harness):

```sh
node test/protocol-compliance-test.mjs
node test/bugfix-regression-test.mjs
```
