# Git Graph for DSH (`@local/dsh-git-graph`)

A DSH plugin bringing VS Code **Git Graph** functionality into every DSH session as a native per-session right-sidebar tab.

## Where it appears

- **Session header button**: Click **Git Graph** in the top-right utility bar of any session to open or toggle the Git Graph tab (with a live dirty-state indicator when uncommitted changes exist).
- **Right-sidebar Guide & Tabs**: Open `+` in the right sidebar and pick **Git Graph** alongside Files, Terminal, Browser, and Todos. Supports DSH's docked split panes, floating windows, fullscreen mode, and refresh shortcut.
- **Worktree & sub-repo aware**: Automatically tracks the session's active `workingDirectory` (including Git worktrees) and discovers nested sub-repositories in the workspace.

## Features

- **Commit Graph Visualization**:
  - Seamless multi-branch SVG DAG lane graph with Rounded (Bezier) and Angular line styles.
  - Distinct visual markers for `HEAD`, merge commits, stash diamonds, and the top **Uncommitted Changes** row connected to `HEAD` via a dashed line.
  - Combined local + remote branch pills (e.g. `main | origin`), detached `HEAD`, remote branches, annotated/lightweight tags, and stashes.
  - Incremental pagination (**Load more commits**) and configurable ordering (`Date`, `Author Date`, `Topo`).
- **Filtering & Search**:
  - Multi-branch selector dropdown, remote/tag/stash visibility toggles.
  - Search bar (`Ctrl/⌘ + F`) across commit subjects, hashes, authors, emails, and ref names, with case-sensitive (`Aa`), regex (`.*`), match stepping (`↑`/`↓`), and **Filter** mode.
- **Commit Details, Comparisons & Diff Viewer**:
  - Click any commit to inspect metadata, clickable parent links, full message body, and changed files in **Tree** or **List** view.
  - `Ctrl/⌘ + Click` or `Shift + Click` a second commit (or use the context menu) to **compare any two commits**.
  - Built-in **Unified** and **Side-by-Side (Split)** diff viewer with inline character-level highlights, binary/truncation guards, and one-click **Open file in DSH**.
- **Uncommitted Changes (Working Tree)**:
  - Inspect Staged, Unstaged, Untracked, and Merge Conflict files with live diffs.
  - Stage / Unstage individual files or all, Discard changes, Stash changes, and Commit (with Amend support).
- **Full Git Context Menus & Actions**:
  - **Commits**: Checkout (detached), Create Branch, Add Tag (lightweight/annotated + push), Cherry-Pick, Revert, Merge, Rebase, Reset (`Soft` / `Mixed` / `Hard`), Compare with HEAD / Selected, Copy Hash / Subject.
  - **Local Branches**: Checkout, Rename, Delete (`-d` / `-D`), Merge, Rebase, Push (`-u`, `--force-with-lease`), Pull (`--rebase`), Copy Name.
  - **Remote Branches**: Checkout tracking branch, Merge, Rebase, Fetch, Delete Remote Branch.
  - **Tags**: View annotated tag details, Push Tag, Delete Tag (local & remote).
  - **Stashes**: Apply (`--index`), Pop (`--index`), Create Branch from Stash, Drop.
  - **In-progress operations**: Banner with **Continue** and **Abort** during Merge, Rebase, Cherry-Pick, or Revert.

## Security & Architecture

- Zero external runtime dependencies; no build step required.
- Host endpoint `POST /plugin-git-graph/api` registers with `auth: 'required'` on DSH's `webServer`.
- All Git commands execute via `execFile('git', ...)` without a shell (`core.quotepath=false` for UTF-8 / CJK paths), strict argument validation, and repository scoping to the session workspace.

## Configuration

Optional keys in `cordis.patch.yml`:

```yaml
- insert:
    - id: git-graph
      name: '@local/dsh-git-graph'
      config:
        defaultLimit: 200
        commandTimeoutMs: 30000
```

## Verification

```bash
node --test test/*.test.mjs
```
