# @local/dsh-quick-switch

VS Code-style quick session switcher popup for DeepSeek Harness Desktop and Web.

## Features

- **Shortcut**: `Cmd+Shift+P` (macOS) / `Ctrl+Shift+P` (Windows & Linux) opens or closes the floating switcher from anywhere inside the app (including editors and terminals). Editable in the built-in `Cmd+/` (`Ctrl+/`) Keyboard Shortcuts dialog under **Quick switch session / 快速切换会话**.
- **Recent sessions by default**: Lists active non-blank, non-archived sessions ordered by most recent visit (MRU) and last update time, highlighting the previous session first so `Cmd+Shift+P` → `Enter` bounces right back.
- **Instant metadata search**: Multi-term case-, width-, and diacritic-insensitive prefix, substring, and fuzzy matching across session titles, workspace names, paths, and session IDs with highlighted matches.
- **Keyboard-first interaction**: `↑`/`↓` (and `Ctrl+N`/`Ctrl+P`), `PageUp`/`PageDown`, `Enter` (with IME composition guard), and `Esc` to dismiss.
- **Sidebar sync**: Switches via `ctx.uiWorkspace.openSession(sessionId)` (returning to Conversation if a global panel was open), highlights the selected row in the left sidebar, and scrolls/expands collapsed workspace groups on a best-effort basis.

## Verification

```sh
node test/client-check.mjs
```
