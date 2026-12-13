# ACP agents

Attach an external coding agent that speaks the Agent Client Protocol to a DeepSeek Harness session.

## What it does

- Adds an **ACP agent** control to the composer tool row, immediately left of the model selector, on sessions that have not started yet.
- Once an agent is chosen, the composer becomes that agent's frontend, drawn on the native composer geometry (card radius/surface, `28px` tool-row chips, `32px` circular `+` command trigger and send/stop button, status strip below the card) using `@deepseek-ai/dsh-client-ui-primitives` (`StateDot`, portaled `Menu`/`Tooltip`, `Button`, `Input`, `Switch`) with headless DOM fallbacks. The left of the tool row mirrors the native attach and permission controls: a `32px` `+` circle opens the agent's commands, and the session-mode select sits beside it. The right holds the agent chip, model/reasoning option chips, plan progress, and the send button (a stop button while a turn runs). On a narrow card the row collapses like the native composer: mode/model/reasoning become icon triggers (their menus keep the values), the agent chip becomes its dot, and plan progress shortens or hides, so the controls stay on one line. The context meter sits beside the status. The agent chip's menu holds **Logs** (no detach entry in the UI).
- Permission requests go through the harness's approval service. The browser renders the native approval card in place of the composer (allow once / reject, Enter / Esc) with the ACP tool's title and command, and the service writes the ask/decision pair into the session log. A colder environment (no approval service, no live Agent, or an option set without `allow_once`) renders an inline approval card mirroring native `ApprovalCard` chrome (`CommandText`/`CodeBlock`/`JsonBlock`, `Enter`/`Esc` shortcuts with IME guards) while preserving every ACP option.
- Assistant text streams through the normal chat flow. The agent's tool calls are mapped onto the harness's native tool families: `execute` becomes the Bash row (command summary, terminal body, exit status, workspace-resolved workdir), `read` the Read row (path link and line-numbered content card with preserved offset), `edit`/`write` the file-mutation rows with the harness diff card built from ACP diff blocks, `search` (`grep`/`glob`) the Search row, and `fetch` (`web_search`/`web_fetch`) the Web row. A call whose kind has no native family renders through `DisclosureRow`, `DiffBlock`, `JsonBlock`, and `InspectButton` without any protocol badge.
- The composer presents the agent's remaining ACP surfaces in the native toolbar layout: available commands live under the left `+` control (a wider menu with wrapping, non-shrinking rows that scroll when the list is long) and insert `/<name> ` into the draft, the session mode is the left select (session/set_mode, with the mode config option as fallback), and the plan chip with progress and checklist menu stays beside the model/reasoning chips. The context meter tooltip adds cumulative cost when the agent reports it.
- Sessions keep their usual DSH identity: sidebar row, title, search, transcript history, and persistence. The external process is a backend for that session, not a second application. While a turn runs, the row's running glyph is the ACP pulsing blue dot rather than the native harness-agent spinner; the plugin's own running state drives it, so the native harness Agent does not need to own the turn. When a turn completes while another session is selected, the row keeps a green unread dot until that session is opened.

## ACP surfaces in the UI

| ACP surface | Where it appears |
| --- | --- |
| `agent_message_chunk` / `agent_thought_chunk` | Normal assistant text and the reasoning row. |
| `tool_call` / `tool_call_update` | The harness's native tool row for the call's family (`bash`, `read`, `write`, `edit`, `grep`, `glob`, `web_fetch`, `web_search`); other kinds keep a plain fallback row. |
| Tool content naming a background task | The tool row stays open across later text segments and the composer status names the task; the eventual `tool_call_update` settles it, or a turn close records that its result was unavailable. |
| Tool `content` diff blocks, `locations`, `rawInput`, `rawOutput` | Native diff card and file link (diff blocks), argument summary/path (`locations`), expanded result body (`rawInput`/`rawOutput`); the full ACP payload stays in the result metadata. |
| `plan` | Plan chip with `completed/total` progress and a checklist menu (status and high-priority marker). |
| `current_mode_update` / session modes | The composer's left mode select; choosing a mode calls `session/set_config_option` when modes come from `configOptions`, or `session/set_mode` otherwise. |
| `available_commands_update` | The composer's left `+` control; choosing a command inserts `/<name> ` into the draft. |
| `config_option_update` | Model, reasoning, and other config chips on the right (a `mode` config option yields to the left mode select). |
| `usage_update` | Context meter beside the composer status; its tooltip includes tokens and cumulative cost. |
| `session_info_update.title` | The Session title. A provider title is written only once the session has a local user message; a title announced during a cold resume before any prompt is ignored, because the V4 format requires a message reference. |
| `session/request_permission` | The harness approval card (or the inline panel fallback). |

Not mapped: image/audio/resource/resource-link tool content (shown as text placeholders), terminal content blocks (the terminal client capability is declined), `user_message_chunk` (the local user message is already written), and `_meta` extensions.

## Session preferences across a host restart

A fresh ACP process reports its own defaults. The plugin therefore stores the
session's configuration snapshot and the values the user chose, and puts the
values back before the first prompt after a host restart.

`$DSH_HOME/acp-client/sessions.json` carries, per DSH session:

- `configOptions` — the last option state shown in the composer (labels and
  choices included), plus `modelLabel`. This is what `/state` serves before
  the session has a live record, so the composer never falls back to an
  empty/default model just because the agent is not running.
- `selections` — the desired value per config id, e.g.
  `{"model":{"value":"model-a"},"thought_level":{"value":"high"}}`.
  It is seeded from the attach response and updated on every composer change,
  mode change, and agent `config_option_update`.
- `modes` / `currentModeId` — the session-mode control and the chosen mode.

On the first prompt (or a config/mode click) after a restart, `#reconnect`
re-attaches the remote session — `session/resume`, then `session/load` with
replayed presentation updates suppressed (retaining commands, usage, and options),
then a fresh `session/new` — and `#restorePreferences` compares every saved
selection with what the agent now reports. Differences are restored through
`session/set_config_option` (including mode when advertised in `configOptions`,
with `session/set_mode` fallback otherwise). While this runs, `/state` keeps
serving the saved snapshot (not the fresh process's defaults), and the prompt is
not started until the restore settles. Failures are recorded in the session's
ACP debug log and never block the prompt.

## Configuring agents

Open **Settings → ACP agents**. The page edits `$DSH_HOME/acp-client/agents.json`:

- **Name** — the label shown in the picker.
- **Command / arguments** — the executable and its arguments. The harness spawns it directly, so use an absolute path or provide `PATH` in the environment.
- **Environment** — a JSON object of extra variables. This is where agent API keys live; the file is owner-only and values are shown only in this editor.
- **Enabled** — disabled agents stay configured but leave the picker.
- **Test** — starts the agent and runs the ACP handshake, reporting its name, version, and protocol version without creating a session.

The first run seeds templates for Claude Code, Codex, Gemini CLI, and opencode; the page can re-add them.

## Limits

- An agent can be attached only before the session's first turn; once attached, open a new session if you want a native session or a different backend. (The HTTP `POST /detach` API still restricts detach calls to blank sessions.)
- This version handles text prompts, streamed text and thoughts, tool lifecycle, plans, session modes, available commands, configuration options, usage and cost, and permission requests.
- ACP has no background-task notification. When the agent keeps a turn open after its visible reply because a non-daemon background task or subagent is still running, the plugin reads that hint from the tool call content, keeps the tool call open across later text segments, shows it in the composer status, and lets the eventual terminal `tool_call_update` produce the real result. A cancelled prompt that never settles is closed locally after ten seconds as `aborted`; the plugin closes the remote ACP session so its stuck work cannot hold later prompts, and the next prompt reconnects.
- The native tool presentation shapes arguments and result metadata only; the ACP tool's identity, raw input/output, and full content remain in the session log's tool result metadata, and the approval audit keeps the ACP tool name.
- Native approvals grant exactly one action: an allow selects `allow_once`, a reject selects `reject_once`, and any other option set stays on the inline panel so every ACP choice remains addressable. Ending the turn (or cancelling it) aborts a pending approval before `turn/end`, keeping the audit pair turn-enclosed.
- A cold session's first prompt resumes it through the Session controller (`resolveAgent`) so the host publishes a live Agent; that Agent is what routes the approval card to the page. The plugin's own log open remains the fallback when no controller is composed.
- Filesystem callbacks requested by agents are served for the session's workspace: reads are unrestricted, writes are confined to the workspace. Terminal and elicitation client capabilities are declined.
- If an agent process dies, the next prompt reconnects it and tries `session/resume`, then `session/load`, then a fresh remote session. The saved model, thinking level, and mode are re-applied after the remote session is attached and before the prompt is sent; a fresh remote session is flagged in the composer because the agent no longer remembers the earlier context, while the local transcript is preserved.
- Native DSH facilitation that belongs to the harness agent loop — compaction, goals, subagents, skills, commands, plan mode — does not run for ACP sessions. The model picker for these sessions is the agent's own.

## Process lifecycle and network

An agent process starts when a blank session attaches it, on the first prompt of an existing ACP session after a host restart, and on the next prompt after a crash. A host-restart start first restores the saved model/thinking/mode selections, then sends the prompt. One process per configured backend serves every session on it: each DSH session gets its own ACP `sessionId` on the same connection, and ACP updates, permission requests, and filesystem callbacks are routed by that id. Runtime creation is serialized per backend, so two sessions starting concurrently (for example after a host restart) wait for the same start instead of spawning a second process or failing. A crash or backend configuration change affects every session on that backend at once; each session reconnects on its next prompt. The **Test** button uses a separate short-lived process. The shared process stops when the backend configuration changes or is removed, when the plugin/host unloads, or if the HTTP `POST /detach` API detaches the last session on it. A finished turn or a closed page leaves the process warm.

Every agent process is started with `http_proxy`, `https_proxy`, `HTTP_PROXY`, and `HTTPS_PROXY` set to `http://127.0.0.1:58080`; an agent's own environment entries override them.

## Privacy and trust

The configured command runs with the harness host's privileges. Only configure agents you trust, and keep API keys in the agent's environment object rather than in a command line.
