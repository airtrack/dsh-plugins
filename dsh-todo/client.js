window.__ModuleLoader__.load({
  id: '@local/dsh-todo',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    const NS = 'todo'
    const PANEL_ID = 'todo'
    const DOCK_TAB_ID = 'todo'
    const DOCK_TAB_KIND = 'todo'
    const API_ROUTE = '/todo/api'
    const MAX_TEXT_CHARS = 500
    const CARD_PREVIEW_LIMIT = 3
    const UNDO_TIMEOUT_MS = 6000
    /**
     * What the DSH WebServer means when it refuses the route before the todo
     * handler runs: those refusals carry no JSON body, so map the status to
     * the same wording the host used to answer.
     */
    const DENIAL_MESSAGES = {
      401: 'authentication is required',
      403: 'this client may not use the todo API',
      503: 'authentication is unavailable',
    }

    /** The language the page is rendered in; the locale service synchronizes `document.lang`. */
    function uiLocale() {
      try {
        if (typeof document !== 'undefined' && document.documentElement.lang !== '') {
          return document.documentElement.lang
        }
        return navigator.language || 'en'
      } catch {
        return 'en'
      }
    }

    /** Every visible string; `locale/*.json` carries only the plugin-manager meta. */
    const DICT = {
      en: {
        'panel.title': 'Todos',
        'page.title': 'Workspace todos',
        'page.subtitle': 'One list per workspace, ordered by recent activity',
        'page.loading': 'Loading todo lists…',
        'page.empty': 'No workspace has a todo list yet. Open a workspace chat and add the first item.',
        'page.error': 'The todo list could not be loaded',
        'page.retry': 'Retry',
        'page.refresh': 'Refresh',
        'overview.summaryPending': '{count} unfinished',
        'overview.summaryAllDone': 'All caught up',
        'overview.summaryWorkspaces': '{active} of {total} workspaces have open todos',
        'overview.summaryWorkspacesTotal': '{total} workspaces',
        'overview.summaryLive': '{count} live',
        'overview.scope.all': 'All',
        'overview.scope.pending': 'Has todos',
        'overview.scope.live': 'Live',
        'overview.searchPlaceholder': 'Search workspaces, paths, or todos…',
        'overview.searchAria': 'Search workspaces and todos',
        'overview.searchClear': 'Clear search',
        'overview.noMatches': 'No matching workspaces or todos',
        'overview.noMatchesHint': 'Try a different keyword or reset the active filter.',
        'overview.clearFilters': 'Reset filters',
        'card.open': 'Open the todos of {title}',
        'card.pendingAria': 'Unfinished: {count}',
        'card.total': 'Total {count}',
        'card.done': 'Done {count}',
        'card.progress': '{done}/{total} done',
        'card.sessions': 'Sessions {count}',
        'card.unfinished': 'unfinished',
        'card.live': 'Live',
        'card.unregistered': 'Not registered',
        'card.active': 'Active {when}',
        'card.more': '+{count} more',
        'card.allDone': 'All {count} completed',
        'card.noTodos': 'No todos yet',
        'detail.back': 'All workspaces',
        'detail.addPlaceholder': 'Add a todo and press Enter',
        'detail.add': 'Add',
        'detail.filter.all': 'All',
        'detail.filter.pending': 'Unfinished',
        'detail.filter.done': 'Done',
        'detail.clearDone': 'Clear done',
        'detail.empty.all': 'No todos in this workspace yet.',
        'detail.empty.pending': 'Nothing is unfinished here.',
        'detail.empty.done': 'Nothing has been completed yet.',
        'detail.emptyHint.all': 'Type above and press Enter to add your first item.',
        'detail.emptyHint.pending': 'Every todo in this workspace is completed.',
        'detail.emptyHint.done': 'Checked-off todos will appear here.',
        'detail.editingHint': 'Enter saves · Esc cancels',
        'detail.clearDoneConfirm': 'Confirm clear?',
        'detail.textRequired': 'Todo text cannot be empty',
        'detail.filters': 'Filter the list',
        'detail.allDoneShort': 'All done',
        'detail.completedSection': 'Completed ({count})',
        'detail.searchToggle': 'Filter todos',
        'detail.searchPlaceholder': 'Filter this list…',
        'detail.noMatches': 'No todos match your filter.',
        'detail.progress': '{done} of {total} completed',
        'detail.charLimit': '{count}/500',
        'row.edit': 'Edit',
        'row.delete': 'Delete',
        'row.save': 'Save',
        'row.cancel': 'Cancel',
        'row.toggle': 'Toggle “{title}”',
        'row.dblclickHint': 'Double-click to edit',
        'toast.deleted': 'Removed “{title}”',
        'toast.undo': 'Undo',
        'toast.dismiss': 'Dismiss',
        'dock.noWorkspace': 'This session has no workspace directory, so it has no todo list.',
        'header.button': 'Todos',
        'header.expand': 'Show this workspace’s todos in the right sidebar',
        'header.collapse': 'Hide the right sidebar',
        'header.aria': 'Workspace todos, {count} unfinished',
        'view.todo': 'Todos',
        'guide.todo.description': 'The current workspace’s todo list',
        'time.now': 'just now',
        'time.unknown': 'no activity',
        'time.minutes': '{count}m ago',
        'time.hours': '{count}h ago',
        'time.days': '{count}d ago',
      },
      zh: {
        'panel.title': '待办',
        'page.title': '工作区待办',
        'page.subtitle': '每个工作区一份清单，按最近活跃程度排序',
        'page.loading': '正在读取待办清单…',
        'page.empty': '还没有任何工作区有待办。打开一个工作区会话，添加第一条吧。',
        'page.error': '无法加载待办',
        'page.retry': '重试',
        'page.refresh': '刷新',
        'overview.summaryPending': '{count} 条未完成',
        'overview.summaryAllDone': '全部已完成',
        'overview.summaryWorkspaces': '{active} / {total} 个工作区有待办',
        'overview.summaryWorkspacesTotal': '共 {total} 个工作区',
        'overview.summaryLive': '{count} 个运行中',
        'overview.scope.all': '全部',
        'overview.scope.pending': '有待办',
        'overview.scope.live': '运行中',
        'overview.searchPlaceholder': '搜索工作区、路径或待办内容…',
        'overview.searchAria': '搜索工作区和待办',
        'overview.searchClear': '清除搜索',
        'overview.noMatches': '没有匹配的工作区或待办',
        'overview.noMatchesHint': '换个关键词试试，或重置当前筛选条件。',
        'overview.clearFilters': '重置筛选',
        'card.open': '打开「{title}」的待办',
        'card.pendingAria': '未完成：{count}',
        'card.total': '共 {count} 条',
        'card.done': '已完成 {count}',
        'card.progress': '已完成 {done}/{total}',
        'card.sessions': '{count} 个会话',
        'card.unfinished': '未完成',
        'card.live': '运行中',
        'card.unregistered': '未加入工作区',
        'card.active': '最近活跃 {when}',
        'card.more': '还有 {count} 条…',
        'card.allDone': '全部 {count} 项已完成',
        'card.noTodos': '暂无待办',
        'detail.back': '全部工作区',
        'detail.addPlaceholder': '写一条待办，按 Enter 添加',
        'detail.add': '添加',
        'detail.filter.all': '全部',
        'detail.filter.pending': '未完成',
        'detail.filter.done': '已完成',
        'detail.clearDone': '清除已完成',
        'detail.empty.all': '这个工作区还没有待办。',
        'detail.empty.pending': '没有未完成的待办。',
        'detail.empty.done': '还没有已完成的待办。',
        'detail.emptyHint.all': '在上方输入内容，按 Enter 快速添加第一条待办。',
        'detail.emptyHint.pending': '这个工作区的待办已经全部清空。',
        'detail.emptyHint.done': '勾选完成的待办会归档到这里。',
        'detail.editingHint': 'Enter 保存 · Esc 取消',
        'detail.clearDoneConfirm': '确认清除？',
        'detail.textRequired': '待办内容不能为空',
        'detail.filters': '筛选待办',
        'detail.allDoneShort': '全部完成',
        'detail.completedSection': '已完成 ({count})',
        'detail.searchToggle': '筛选待办',
        'detail.searchPlaceholder': '筛选当前清单…',
        'detail.noMatches': '没有匹配的待办。',
        'detail.progress': '已完成 {done} / {total}',
        'detail.charLimit': '{count}/500',
        'row.edit': '编辑',
        'row.delete': '删除',
        'row.save': '保存',
        'row.cancel': '取消',
        'row.toggle': '切换「{title}」的完成状态',
        'row.dblclickHint': '双击编辑',
        'toast.deleted': '已删除「{title}」',
        'toast.undo': '撤销',
        'toast.dismiss': '关闭',
        'dock.noWorkspace': '当前会话没有关联工作区，因此没有待办清单。',
        'header.button': '待办',
        'header.expand': '在右侧栏显示当前工作区的待办',
        'header.collapse': '收起右侧栏',
        'header.aria': '工作区待办，{count} 条未完成',
        'view.todo': '待办',
        'guide.todo.description': '当前工作区的待办清单',
        'time.now': '刚刚',
        'time.unknown': '暂无活动',
        'time.minutes': '{count} 分钟前',
        'time.hours': '{count} 小时前',
        'time.days': '{count} 天前',
      },
    }

    // -----------------------------------------------------------------------
    // Shared snapshot: every surface reads this one object, so any mutation
    // anywhere updates the sidebar badge, both pages, and the tab chips.
    // Mutations serialize through a client FIFO queue and apply optimistic
    // patches so rapid checkbox clicks feel instant and never drop.
    // -----------------------------------------------------------------------

    let shared = { state: null, error: null, loading: false, dockError: null, dockTick: 0 }
    const sharedListeners = new Set()
    let pendingMutations = 0
    let mutationTail = null

    /** Replace the snapshot object so `useSyncExternalStore` sees a new value. */
    function publish(patch) {
      shared = { ...shared, ...patch }
      for (const listener of [...sharedListeners]) listener()
    }

    function subscribeShared(listener) {
      sharedListeners.add(listener)
      return () => { sharedListeners.delete(listener) }
    }

    function useShared() {
      return useSyncExternalStore(subscribeShared, () => shared, () => shared)
    }

    /** Match the host sort order: unfinished first, then most recently touched. */
    function sortTodos(todos) {
      return [...todos].sort((left, right) => {
        if (left.done !== right.done) return left.done ? 1 : -1
        const leftTime = left.updatedAt ?? left.createdAt ?? 0
        const rightTime = right.updatedAt ?? right.createdAt ?? 0
        if (leftTime !== rightTime) return rightTime - leftTime
        return (right.createdAt ?? 0) - (left.createdAt ?? 0)
      })
    }

    /**
     * Apply an instant local patch for in-place list mutations so rapid clicks
     * feel immediate without bumping `state.now` ahead of the host response.
     */
    function applyOptimistic(state, body) {
      if (state === null || state.groups === undefined || typeof body !== 'object' || body === null) return null
      const { op, key } = body
      if (op !== 'toggle' && op !== 'update' && op !== 'remove' && op !== 'clearDone') return null
      const group = state.groups[key]
      if (group === undefined || !Array.isArray(group.todos)) return null
      const stamp = Date.now()
      let nextTodos = null
      if (op === 'toggle') {
        let changed = false
        nextTodos = group.todos.map(todo => {
          if (todo.id !== body.id) return todo
          changed = true
          return {
            ...todo,
            done: body.done === true,
            doneAt: body.done === true ? stamp : null,
            updatedAt: stamp,
          }
        })
        if (!changed) return null
        nextTodos = sortTodos(nextTodos)
      } else if (op === 'update') {
        const text = typeof body.text === 'string' ? body.text.replace(/\s+/gu, ' ').trim() : ''
        if (text === '') return null
        let changed = false
        nextTodos = group.todos.map(todo => {
          if (todo.id !== body.id) return todo
          changed = true
          return { ...todo, title: text, updatedAt: stamp }
        })
        if (!changed) return null
        nextTodos = sortTodos(nextTodos)
      } else if (op === 'remove') {
        nextTodos = group.todos.filter(todo => todo.id !== body.id)
        if (nextTodos.length === group.todos.length) return null
      } else if (op === 'clearDone') {
        nextTodos = group.todos.filter(todo => !todo.done)
        if (nextTodos.length === group.todos.length) return null
      }
      if (nextTodos === null) return null
      const pending = nextTodos.reduce((count, todo) => count + (todo.done ? 0 : 1), 0)
      const total = nextTodos.length
      const nextGroup = {
        ...group,
        pending,
        done: total - pending,
        total,
        lastTodoAt: stamp,
        todos: nextTodos,
      }
      const deltaPending = pending - (group.pending ?? 0)
      return {
        ...state,
        pendingTotal: Math.max(0, (state.pendingTotal ?? 0) + deltaPending),
        groups: {
          ...state.groups,
          [key]: nextGroup,
        },
      }
    }

    /** POST one operation; resolves with the authoritative snapshot. */
    async function api(body) {
      const response = await fetch(API_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        credentials: 'same-origin',
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (payload === null || typeof payload !== 'object' || payload.ok !== true) {
        const message = payload !== null && typeof payload.message === 'string'
          ? payload.message
          : DENIAL_MESSAGES[response.status] ?? `HTTP ${response.status}`
        throw new Error(message)
      }
      return payload.value
    }

    /** Publish a snapshot only when it is not older than the one on screen. */
    function publishState(value) {
      if (value === null || typeof value !== 'object') return
      const current = shared.state
      if (current !== null && typeof current.now === 'number' && typeof value.now === 'number'
        && value.now < current.now) return
      publish({ state: value, error: null })
    }

    /** One in-flight initial/refresh read; concurrent callers share it. */
    let inFlight = null

    function refresh() {
      if (inFlight !== null) return inFlight
      inFlight = (async () => {
        publish({ loading: true })
        try {
          const value = await api({ op: 'state' })
          if (pendingMutations === 0) publishState(value)
        } catch (error) {
          publish({ error: error instanceof Error ? error.message : String(error) })
        } finally {
          publish({ loading: false })
          inFlight = null
        }
      })()
      return inFlight
    }

    /**
     * Apply one mutation through the serialized FIFO queue. The first queued
     * task starts synchronously so callers observe the request immediately;
     * later rapid clicks chain cleanly instead of dropping.
     */
    function mutate(body) {
      const optimistic = applyOptimistic(shared.state, body)
      if (optimistic !== null) publish({ state: optimistic, error: null })
      pendingMutations += 1

      const runOne = async () => {
        try {
          const value = await api(body)
          pendingMutations = Math.max(0, pendingMutations - 1)
          if (pendingMutations === 0) publishState(value)
          return { ok: true, value }
        } catch (error) {
          pendingMutations = Math.max(0, pendingMutations - 1)
          const message = error instanceof Error ? error.message : String(error)
          publish({ error: message })
          if (pendingMutations === 0 && optimistic !== null) void refresh()
          return { ok: false, message }
        }
      }

      const task = mutationTail === null ? runOne() : mutationTail.then(runOne, runOne)
      const tail = task.then(() => {}, () => {})
      mutationTail = tail
      tail.then(() => {
        if (mutationTail === tail) mutationTail = null
      })
      return task
    }

    /**
     * Record a right-sidebar control failure where the user can see it: the
     * button tooltip and the console. Failures are never swallowed.
     */
    function report(message) {
      console.error(`dsh-todo: ${message}`)
      publish({ dockError: message })
    }

    // -----------------------------------------------------------------------
    // Formatting helpers
    // -----------------------------------------------------------------------

    function baseName(directory) {
      const trimmed = String(directory).replace(/[\\/]+$/, '')
      const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
      const name = index >= 0 ? trimmed.slice(index + 1) : trimmed
      return name === '' ? String(directory) : name
    }

    /** Abbreviate home directory prefixes (`/Users/<name>` / `/home/<name>`) for display. */
    function formatDisplayPath(rawPath) {
      if (typeof rawPath !== 'string' || rawPath === '') return ''
      const unixMatch = rawPath.match(/^\/(?:Users|home)\/[^/]+(\/.*)?$/)
      if (unixMatch) return unixMatch[1] ? `~${unixMatch[1]}` : '~'
      const winMatch = rawPath.match(/^[A-Za-z]:\\Users\\[^\\]+(\\.*)?$/)
      if (winMatch) return winMatch[1] ? `~${winMatch[1]}` : '~'
      return rawPath
    }

    function formatWhen(t, instant, now) {
      if (typeof instant !== 'number' || instant <= 0) return t('time.unknown')
      const delta = Math.max(0, now - instant)
      const minutes = Math.floor(delta / 60_000)
      if (minutes < 1) return t('time.now')
      if (minutes < 60) return t('time.minutes', { count: minutes })
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return t('time.hours', { count: hours })
      const days = Math.floor(hours / 24)
      if (days < 7) return t('time.days', { count: days })
      try {
        return new Date(instant).toLocaleDateString(uiLocale(), {
          month: 'short',
          day: 'numeric',
          ...(new Date(instant).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }),
        })
      } catch {
        return t('time.days', { count: days })
      }
    }

    /** Highlight case-insensitive substring matches for search feedback. */
    function renderHighlighted(text, query) {
      if (typeof text !== 'string' || typeof query !== 'string') return text
      const trimmed = query.trim()
      if (trimmed === '') return text
      const lowerText = text.toLowerCase()
      const lowerQuery = trimmed.toLowerCase()
      const parts = []
      let cursor = 0
      let index = lowerText.indexOf(lowerQuery, cursor)
      if (index < 0) return text
      while (index >= 0) {
        if (index > cursor) parts.push(text.slice(cursor, index))
        parts.push(h('mark', { key: `${index}`, className: 'tz_mark' }, text.slice(index, index + trimmed.length)))
        cursor = index + trimmed.length
        index = lowerText.indexOf(lowerQuery, cursor)
      }
      if (cursor < text.length) parts.push(text.slice(cursor))
      return parts
    }

    /** The card accent: one of four bands by unfinished count. */
    function accentFor(pending) {
      if (pending <= 0) return '#4e89e8'
      if (pending <= 3) return '#d99b26'
      if (pending <= 7) return '#e06f2b'
      return '#d94848'
    }

    /** Activity heat: 1 for a just-touched workspace, 0 at the 336-hour floor. */
    function heatFor(activeAt, now) {
      if (typeof activeAt !== 'number' || activeAt <= 0) return 0
      const hours = Math.max(0, (now - activeAt) / 3_600_000)
      if (hours <= 0) return 1
      const value = 1 - Math.log10(1 + hours) / Math.log10(1 + 336)
      return Math.min(1, Math.max(0, value))
    }

    /**
     * Subtle directional ambient wash & border cue: keeps the card surface crisp
     * and high-contrast in both light and dark themes while still encoding load
     * and recent activity.
     */
    function cardStyle(group, now) {
      const accent = accentFor(group.pending)
      const heat = group.live === true ? 1 : heatFor(group.activeAt, now)
      const hasOpen = group.pending > 0
      const allDone = group.pending === 0 && group.done > 0
      const tint = hasOpen ? (3.5 + heat * 4.5) : allDone ? (2.5 + heat * 2.5) : (1.5 + heat * 2.5)
      const borderTint = hasOpen ? (12 + heat * 14) : allDone ? 14 : (4 + heat * 6)
      const washColor = allDone ? 'var(--dsw-alias-state-success-primary)' : accent
      return {
        '--tz-accent': accent,
        '--tz-wash': washColor,
        background: `linear-gradient(135deg, color-mix(in srgb, ${washColor} ${tint.toFixed(1)}%, var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1))) 0%, var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1)) 62%)`,
        borderColor: `color-mix(in srgb, ${washColor} ${borderTint.toFixed(1)}%, var(--dsw-alias-border-l2, var(--dsw-alias-border-l1)))`,
      }
    }

    /**
     * Map a session `cwd` onto the workspace key the Host stored. The stored
     * key is the registry's canonical path, which can differ from the cwd a
     * session was created with, so the snapshot's alias table and a
     * trailing-separator comparison both get a chance before the raw cwd is
     * used as a not-yet-existing key.
     */
    function resolveWorkspaceKey(state, cwd) {
      if (typeof cwd !== 'string' || cwd === '') return null
      if (state !== null && state.groups !== undefined && Object.hasOwn(state.groups, cwd)) return cwd
      const aliased = state !== null && state.aliases !== undefined ? state.aliases[cwd] : undefined
      if (typeof aliased === 'string' && state.groups !== undefined && Object.hasOwn(state.groups, aliased)) return aliased
      const normalized = cwd.replace(/[\\/]+$/, '')
      const order = state !== null && Array.isArray(state.order) ? state.order : []
      for (const key of order) {
        if (key.replace(/[\\/]+$/, '') === normalized) return key
      }
      return cwd
    }

    function emptyGroup(key) {
      return {
        key,
        workspaceId: null,
        title: baseName(key),
        path: key,
        registered: false,
        pending: 0,
        done: 0,
        total: 0,
        createdAt: 0,
        lastTodoAt: 0,
        sessionCount: 0,
        live: false,
        activeAt: 0,
        todos: [],
      }
    }

    /** Always-cached selector: the slot's standard `useSessions` hook, or a no-op. */
    const NO_SESSIONS_HOOK = () => undefined

    function useSessionCwd(useSessions, sessionId) {
      const hook = typeof useSessions === 'function' ? useSessions : NO_SESSIONS_HOOK
      return hook(snapshot => (sessionId === undefined || snapshot === undefined ? undefined : snapshot.byId[sessionId]?.cwd))
    }

    function badgeText(count) {
      return count > 99 ? '99+' : String(count)
    }

    /** Whether this key event belongs to an IME candidate selection, not the app. */
    function isImeComposing(event) {
      const native = event !== null && event.nativeEvent !== undefined ? event.nativeEvent : event
      return native !== null && native !== undefined && (native.isComposing === true || native.keyCode === 229)
    }

    /** Count Unicode code points to match the host MAX_TEXT_CHARS check. */
    function codePointLength(value) {
      return [...String(value)].length
    }

    // -----------------------------------------------------------------------
    // Module-level work-in-progress store. A detail view can unmount when the
    // dock tab is hidden or another card is opened; drafts, filters, and the
    // row being edited must survive that.
    // -----------------------------------------------------------------------

    const stickyValues = new Map()

    function stickyKey(field, scopeKey) {
      return `${field}\u0000${scopeKey}`
    }

    function useSticky(field, scopeKey, initial) {
      const key = stickyKey(field, scopeKey)
      const [value, setValue] = useState(() => (stickyValues.has(key) ? stickyValues.get(key) : initial))
      const activeKey = useRef(key)
      useEffect(() => {
        if (activeKey.current === key) return
        activeKey.current = key
        setValue(stickyValues.has(key) ? stickyValues.get(key) : initial)
      }, [key])
      const update = useCallback((next) => {
        setValue((current) => {
          const resolved = typeof next === 'function' ? next(current) : next
          stickyValues.set(key, resolved)
          return resolved
        })
      }, [key])
      return [value, update]
    }

    // -----------------------------------------------------------------------
    // Icons
    // -----------------------------------------------------------------------

    /** The plugin glyph: checklist lines beside an amber dial. */
    function TodoIcon({ size = 18, active = false }) {
      const line = active ? 'var(--dsw-alias-brand-primary)' : 'currentColor'
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        'aria-hidden': true,
        style: { display: 'block', flex: 'none' },
      },
      h('path', {
        d: 'M10 5.5h8.5M10 12h8.5M10 18.5h5',
        stroke: line, strokeWidth: 1.7, strokeLinecap: 'round', fill: 'none',
      }),
      h('path', {
        d: 'M4 4.6l1.1 1.1 2-2.3',
        stroke: line, strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none',
      }),
      h('circle', { cx: 5.1, cy: 12, r: 1.35, stroke: line, strokeWidth: 1.4, fill: 'none' }),
      h('circle', { cx: 5.1, cy: 18.5, r: 1.35, stroke: line, strokeWidth: 1.4, fill: 'none' }),
      h('circle', {
        cx: 16.6, cy: 17.4, r: 4.6,
        fill: '#dfa13a', stroke: 'var(--dsw-alias-bg-base)', strokeWidth: 1,
      }),
      h('path', {
        d: 'M16.6 17.4v-2.6M16.6 17.4l1.8 1.1',
        stroke: 'var(--dsw-alias-bg-base)', strokeWidth: 1.3, strokeLinecap: 'round', fill: 'none',
      }))
    }

    /** Small line glyphs for controls and indicators. */
    function Glyph({ name, size = 14, className }) {
      const common = {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        'aria-hidden': true,
        className,
        style: { display: 'block', flex: 'none' },
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.85,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }
      if (name === 'pencil') {
        return h('svg', common,
          h('path', { d: 'M4.5 19.5l3.8-.8L19 8a2.1 2.1 0 0 0-3-3L5.3 15.7l-.8 3.8z' }),
          h('path', { d: 'M14.5 6.5l3 3' }))
      }
      if (name === 'trash') {
        return h('svg', common,
          h('path', { d: 'M4.5 7h15' }),
          h('path', { d: 'M9.5 7V5.2c0-.7.5-1.2 1.2-1.2h2.6c.7 0 1.2.5 1.2 1.2V7' }),
          h('path', { d: 'M6.5 7l.8 12c.05.8.7 1.4 1.5 1.4h6.4c.8 0 1.45-.6 1.5-1.4L17.5 7' }),
          h('path', { d: 'M10.4 11v5.5M13.6 11v5.5' }))
      }
      if (name === 'plus') {
        return h('svg', common, h('path', { d: 'M12 5.5v13M5.5 12h13' }))
      }
      if (name === 'back') {
        return h('svg', common, h('path', { d: 'M14.5 5.5L8 12l6.5 6.5' }))
      }
      if (name === 'chevronDown') {
        return h('svg', common, h('path', { d: 'M6.5 9.5L12 15l5.5-5.5' }))
      }
      if (name === 'chevronRight') {
        return h('svg', common, h('path', { d: 'M9.5 6.5L15 12l-5.5 5.5' }))
      }
      if (name === 'refresh') {
        return h('svg', common,
          h('path', { d: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3' }),
          h('path', { d: 'M19.8 4.8v4.4h-4.4' }))
      }
      if (name === 'search') {
        return h('svg', common,
          h('circle', { cx: 11, cy: 11, r: 6.5 }),
          h('path', { d: 'M16 16l4 4' }))
      }
      if (name === 'check') {
        return h('svg', common, h('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }))
      }
      if (name === 'checkCircle') {
        return h('svg', common,
          h('circle', { cx: 12, cy: 12, r: 8.5 }),
          h('path', { d: 'M8.5 12.3l2.4 2.4 4.8-5' }))
      }
      if (name === 'folder') {
        return h('svg', common,
          h('path', { d: 'M3.5 7.2c0-.95.75-1.7 1.7-1.7h4.2l1.8 2h7.6c.95 0 1.7.75 1.7 1.7v8.1c0 .95-.75 1.7-1.7 1.7H5.2c-.95 0-1.7-.75-1.7-1.7V7.2z' }))
      }
      if (name === 'undo') {
        return h('svg', common,
          h('path', { d: 'M7 8.5H14.5a4.5 4.5 0 1 1 0 9H10' }),
          h('path', { d: 'M10.5 5L7 8.5l3.5 3.5' }))
      }
      if (name === 'close') {
        return h('svg', common, h('path', { d: 'M6.5 6.5l11 11M17.5 6.5l-11 11' }))
      }
      return null
    }

    /** Unfinished-count badge; hidden at zero, capped at 99+. */
    function CountBadge({ count, className }) {
      if (!(typeof count === 'number' && count > 0)) return null
      return h('span', { className: className === undefined ? 'tz_badge' : `tz_badge ${className}`, 'aria-hidden': true }, badgeText(count))
    }

    // -----------------------------------------------------------------------
    // Controls shared by the page and the docked pane
    // -----------------------------------------------------------------------

    function Spinner() {
      return h('span', { className: 'tz_spinner', 'aria-hidden': true })
    }

    function StateBlock({ loading = false, icon, title, hint, action }) {
      return h('div', { className: 'tz_state' },
        h('span', { className: icon === 'done' ? 'tz_state_icon tz_state_icon_done' : 'tz_state_icon' },
          loading
            ? h(Spinner)
            : icon === 'error'
              ? h(Glyph, { name: 'refresh', size: 22 })
              : icon === 'search'
                ? h(Glyph, { name: 'search', size: 22 })
                : icon === 'done'
                  ? h(Glyph, { name: 'checkCircle', size: 22 })
                  : h(TodoIcon, { size: 24 })),
        h('span', { className: 'tz_state_title' }, title),
        hint === undefined ? null : h('span', { className: 'tz_state_hint' }, hint),
        action === undefined ? null : h('button', { type: 'button', className: 'tz_btn', onClick: action.onClick }, action.label))
    }

    /** Header button that opens or collapses the right sidebar. */
    function TodoHeaderButton(props) {
      const { t, isDockExpanded, toggleDock } = props
      const { state, dockError } = useShared()
      const cwd = useSessionCwd(props.useSessions, props.sessionId)
      const key = resolveWorkspaceKey(state, cwd)
      const pending = key !== null && state !== null && state.groups !== undefined ? state.groups[key]?.pending ?? 0 : 0
      const expanded = typeof isDockExpanded === 'function' ? isDockExpanded() === true : false
      const label = typeof dockError === 'string' && dockError !== ''
        ? dockError
        : (expanded ? t('header.collapse') : t('header.expand'))
      return h('button', {
        type: 'button',
        className: 'tz_header',
        title: label,
        'aria-label': dockError === null ? t('header.aria', { count: pending }) : `${t('header.button')}: ${label}`,
        'aria-pressed': expanded,
        'data-plugin': 'todo',
        onClick: () => {
          if (typeof toggleDock === 'function') toggleDock()
        },
      },
      h('span', { className: pending > 0 ? 'tz_header_icon tz_has_badge' : 'tz_header_icon' },
        h(TodoIcon, { size: 16 }),
        h(CountBadge, { count: pending })),
      h('span', { className: 'tz_header_label' }, t('header.button')))
    }

    // -----------------------------------------------------------------------
    // Sidebar entry
    // -----------------------------------------------------------------------

    function TodoSidebarIcon({ size = 18, active = false, t }) {
      const { state } = useShared()
      const pending = state !== null ? state.pendingTotal ?? 0 : 0
      return h('span', { className: 'tz_nav' },
        h(TodoIcon, { size, active }),
        h(CountBadge, { count: pending }),
        h('span', { className: 'tz_sr' },
          pending > 0 && typeof t === 'function' ? t('header.aria', { count: pending }) : ''))
    }

    // -----------------------------------------------------------------------
    // Main panel
    // -----------------------------------------------------------------------

    function selectCardPreview(group, query) {
      const todos = Array.isArray(group.todos) ? group.todos : []
      const trimmed = typeof query === 'string' ? query.trim().toLowerCase() : ''
      if (trimmed !== '') {
        const matched = todos.filter(todo => todo.title.toLowerCase().includes(trimmed))
        if (matched.length > 0) {
          return {
            items: matched.slice(0, CARD_PREVIEW_LIMIT),
            overflow: Math.max(0, matched.length - CARD_PREVIEW_LIMIT),
          }
        }
      }
      const open = todos.filter(todo => !todo.done)
      return {
        items: open.slice(0, CARD_PREVIEW_LIMIT),
        overflow: Math.max(0, open.length - CARD_PREVIEW_LIMIT),
      }
    }

    function WorkspaceCard({ group, now, t, query = '', onOpen }) {
      const cardState = group.pending > 0 ? 'open' : group.done > 0 ? 'done' : 'empty'
      const preview = useMemo(() => selectCardPreview(group, query), [group, query])
      const progressPct = group.total > 0 ? Math.round((group.done / group.total) * 100) : 0
      const displayPath = formatDisplayPath(group.path)

      return h('button', {
        type: 'button',
        className: 'tz_card',
        'data-state': cardState,
        style: cardStyle(group, now),
        title: group.path,
        'aria-label': `${t('card.open', { title: group.title })}, ${t('card.pendingAria', { count: group.pending })}`,
        onClick: onOpen,
      },
      h('span', { className: 'tz_card_top' },
        h('span', { className: 'tz_card_ident' },
          h('span', { className: 'tz_card_title_row' },
            h('span', { className: 'tz_card_title' }, renderHighlighted(group.title, query)),
            group.live
              ? h('span', { className: 'tz_chip tz_chip_live' }, h('span', { className: 'tz_dot' }), t('card.live'))
              : null,
            group.registered ? null : h('span', { className: 'tz_chip tz_chip_muted' }, t('card.unregistered'))),
          h('span', { className: 'tz_card_path' }, renderHighlighted(displayPath, query))),
        h('span', { className: 'tz_card_countwrap', 'aria-hidden': true },
          h('span', { className: 'tz_card_count' }, String(group.pending)),
          h('span', { className: 'tz_card_countlabel' }, t('card.unfinished')))),
      h('span', { className: 'tz_card_preview' },
        preview.items.length > 0
          ? [
            ...preview.items.map(todo => h('span', {
              key: todo.id,
              className: todo.done ? 'tz_card_preview_item tz_card_preview_item_done' : 'tz_card_preview_item',
            },
            h('span', { className: 'tz_preview_bullet', 'aria-hidden': true }),
            h('span', { className: 'tz_preview_text' }, renderHighlighted(todo.title, query)))),
            preview.overflow > 0
              ? h('span', { key: 'more', className: 'tz_card_preview_more' }, t('card.more', { count: preview.overflow }))
              : null,
          ]
          : group.done > 0
            ? h('span', { className: 'tz_card_preview_done' },
              h(Glyph, { name: 'checkCircle', size: 13 }),
              h('span', null, t('card.allDone', { count: group.done })))
            : h('span', { className: 'tz_card_preview_empty' }, t('card.noTodos'))),
      group.total > 0
        ? h('span', { className: 'tz_card_progress', 'aria-hidden': true },
          h('span', {
            className: progressPct === 100 ? 'tz_card_progress_fill tz_progress_complete' : 'tz_card_progress_fill',
            style: { width: `${progressPct}%` },
          }))
        : null,
      h('span', { className: 'tz_card_foot' },
        h('span', { className: 'tz_card_meta' },
          h('span', null, group.total > 0 ? t('card.progress', { done: group.done, total: group.total }) : t('card.total', { count: 0 })),
          h('span', { className: 'tz_meta_sep', 'aria-hidden': true }, '·'),
          h('span', null, t('card.sessions', { count: group.sessionCount }))),
        h('span', { className: 'tz_card_time' }, t('card.active', { when: formatWhen(t, group.activeAt, now) }))))
    }

    function TodoPanel({ t }) {
      const { state, error, loading } = useShared()
      const [selected, setSelected] = useState(null)
      const [scope, setScope] = useSticky('overviewScope', 'root', 'all')
      const [query, setQuery] = useSticky('overviewQuery', 'root', '')
      const searchRef = useRef(null)

      useEffect(() => {
        void refresh()
      }, [])
      const now = state !== null && typeof state.now === 'number' ? state.now : Date.now()
      const order = state !== null && Array.isArray(state.order) ? state.order : []
      const groups = state !== null && state.groups !== undefined ? state.groups : {}

      const stats = useMemo(() => {
        let withPending = 0
        let liveCount = 0
        let totalTodos = 0
        for (const key of order) {
          const group = groups[key]
          if (group === undefined) continue
          if (group.pending > 0) withPending += 1
          if (group.live === true) liveCount += 1
          totalTodos += group.total ?? 0
        }
        return { total: order.length, withPending, liveCount, totalTodos }
      }, [order, groups])

      const trimmedQuery = query.trim().toLowerCase()
      const filteredOrder = useMemo(() => order.filter(key => {
        const group = groups[key]
        if (group === undefined) return false
        if (scope === 'pending' && group.pending <= 0) return false
        if (scope === 'live' && group.live !== true) return false
        if (trimmedQuery === '') return true
        if (group.title.toLowerCase().includes(trimmedQuery)) return true
        if (group.path.toLowerCase().includes(trimmedQuery)) return true
        if (formatDisplayPath(group.path).toLowerCase().includes(trimmedQuery)) return true
        return Array.isArray(group.todos) && group.todos.some(todo => todo.title.toLowerCase().includes(trimmedQuery))
      }), [order, groups, scope, trimmedQuery])

      if (selected !== null) {
        const group = groups[selected]
        return h('div', { className: 'tz_page tz_page_detail' },
          h(WorkspaceDetail, {
            group: group === undefined ? emptyGroup(selected) : group,
            mutate,
            t,
            now,
            onBack: () => setSelected(null),
            docked: false,
            focusHeading: true,
          }))
      }

      const firstLoad = state === null && loading
      const pendingTotal = state !== null ? (state.pendingTotal ?? 0) : 0
      const hasActiveFilter = scope !== 'all' || trimmedQuery !== ''

      return h('div', { className: 'tz_page' },
        h('div', { className: 'tz_shell' },
          h('header', { className: 'tz_head' },
            h('div', { className: 'tz_titles' },
              h('h1', { className: 'tz_h1' }, t('page.title')),
              state !== null && order.length > 0
                ? h('div', { className: 'tz_summary' },
                  pendingTotal > 0
                    ? h('span', { className: 'tz_summary_pill tz_summary_pill_open' }, t('overview.summaryPending', { count: pendingTotal }))
                    : stats.totalTodos > 0
                      ? h('span', { className: 'tz_summary_pill tz_summary_pill_done' }, h(Glyph, { name: 'check', size: 11 }), t('overview.summaryAllDone'))
                      : null,
                  h('span', { className: 'tz_summary_text' },
                    stats.withPending > 0
                      ? t('overview.summaryWorkspaces', { active: stats.withPending, total: stats.total })
                      : t('overview.summaryWorkspacesTotal', { total: stats.total })),
                  stats.liveCount > 0
                    ? h('span', { className: 'tz_summary_live' },
                      h('span', { className: 'tz_dot' }),
                      t('overview.summaryLive', { count: stats.liveCount }))
                    : null)
                : h('p', { className: 'tz_sub' }, t('page.subtitle'))),
            h('div', { className: 'tz_actions' },
              h('button', {
                type: 'button',
                className: 'tz_btn tz_btn_ghost',
                onClick: () => { void refresh() },
                disabled: loading,
                title: t('page.refresh'),
              }, h(Glyph, { name: 'refresh', className: loading ? 'tz_spin' : undefined }), t('page.refresh')))),
          error !== null && state !== null
            ? h('div', { className: 'tz_banner' },
              h('span', null, error),
              h('button', { type: 'button', className: 'tz_btn', onClick: () => { void refresh() } }, t('page.retry')))
            : null,
          state !== null && order.length > 0
            ? h('div', { className: 'tz_overview_bar' },
              h('div', { className: 'tz_seg', role: 'group', 'aria-label': t('detail.filters') },
                [
                  { id: 'all', count: stats.total },
                  { id: 'pending', count: stats.withPending },
                  { id: 'live', count: stats.liveCount },
                ].map(item => h('button', {
                  key: item.id,
                  type: 'button',
                  className: 'tz_seg_btn',
                  'data-active': scope === item.id ? 'true' : 'false',
                  'aria-pressed': scope === item.id,
                  onClick: () => setScope(item.id),
                }, t(`overview.scope.${item.id}`), h('span', { className: 'tz_seg_count' }, String(item.count))))),
              h('div', { className: 'tz_search_box' },
                h(Glyph, { name: 'search', size: 14, className: 'tz_search_icon' }),
                h('input', {
                  ref: searchRef,
                  className: 'tz_search_input',
                  type: 'text',
                  value: query,
                  placeholder: t('overview.searchPlaceholder'),
                  'aria-label': t('overview.searchAria'),
                  onChange: event => setQuery(event.target.value),
                  onKeyDown: event => {
                    if (event.key === 'Escape' && query !== '') {
                      event.preventDefault()
                      setQuery('')
                    }
                  },
                }),
                query !== ''
                  ? h('button', {
                    type: 'button',
                    className: 'tz_search_clear',
                    title: t('overview.searchClear'),
                    'aria-label': t('overview.searchClear'),
                    onClick: () => {
                      setQuery('')
                      searchRef.current?.focus?.()
                    },
                  }, h(Glyph, { name: 'close', size: 11 }))
                  : null))
            : null,
          firstLoad
            ? h(StateBlock, { loading: true, title: t('page.loading') })
            : state === null
              ? h(StateBlock, { icon: 'error', title: t('page.error'), hint: error ?? undefined, action: { label: t('page.retry'), onClick: () => { void refresh() } } })
              : order.length === 0
                ? h(StateBlock, { title: t('page.empty') })
                : filteredOrder.length === 0
                  ? h(StateBlock, {
                    icon: 'search',
                    title: t('overview.noMatches'),
                    hint: t('overview.noMatchesHint'),
                    action: hasActiveFilter ? { label: t('overview.clearFilters'), onClick: () => { setScope('all'); setQuery('') } } : undefined,
                  })
                  : h('div', { className: 'tz_grid' },
                    filteredOrder.map(key => {
                      const group = groups[key]
                      if (group === undefined) return null
                      return h(WorkspaceCard, {
                        key,
                        group,
                        now,
                        t,
                        query: trimmedQuery !== '' ? query : '',
                        onOpen: () => setSelected(key),
                      })
                    }))))
    }

    // -----------------------------------------------------------------------
    // Detail view (page and docked pane share it)
    // -----------------------------------------------------------------------

    function WorkspaceDetail({ group, mutate, t, now, onBack, docked, focusHeading = false }) {
      const surface = docked === true ? 'dock' : 'page'
      const [filter, setFilter] = useSticky('filter', group.key, 'all')
      const [draft, setDraft] = useSticky('draft', group.key, '')
      // The row being edited belongs to one surface: the page and the dock can
      // show the same workspace, and a shared edit id would move focus between
      // them. Draft and filter stay shared, as the requested work state.
      const [editing, setEditing] = useSticky('editing', `${surface}:${group.key}`, null)
      const [editingText, setEditingText] = useSticky('editingText', `${surface}:${group.key}`, '')
      const [doneCollapsed, setDoneCollapsed] = useSticky('doneCollapsed', `${surface}:${group.key}`, false)
      const [listQuery, setListQuery] = useState('')
      const [listSearchOpen, setListSearchOpen] = useState(false)
      const [failure, setFailure] = useState(null)
      const [submitting, setSubmitting] = useState(false)
      const [confirmClear, setConfirmClear] = useState(false)
      const [undoItem, setUndoItem] = useState(null)
      const submittingRef = useRef(false)
      const headingRef = useRef(null)
      const addInputRef = useRef(null)
      const listSearchRef = useRef(null)
      const activeNow = typeof now === 'number' ? now : Date.now()

      useEffect(() => {
        if (focusHeading === true && headingRef.current !== null) headingRef.current.focus()
      }, [focusHeading, group.key])

      useEffect(() => {
        setListQuery('')
        setListSearchOpen(false)
        setConfirmClear(false)
        setUndoItem(null)
      }, [group.key])

      useEffect(() => {
        if (!confirmClear) return undefined
        const timer = setTimeout(() => setConfirmClear(false), 4000)
        return () => clearTimeout(timer)
      }, [confirmClear])

      useEffect(() => {
        if (undoItem === null) return undefined
        const timer = setTimeout(() => setUndoItem(null), UNDO_TIMEOUT_MS)
        return () => clearTimeout(timer)
      }, [undoItem])

      const counts = useMemo(() => ({
        all: group.total,
        pending: group.pending,
        done: group.done,
      }), [group.total, group.pending, group.done])

      const normalizedListQuery = listQuery.trim().toLowerCase()
      const visible = useMemo(() => {
        let items = group.todos
        if (filter === 'pending') items = items.filter(todo => !todo.done)
        else if (filter === 'done') items = items.filter(todo => todo.done)
        if (normalizedListQuery !== '') {
          items = items.filter(todo => todo.title.toLowerCase().includes(normalizedListQuery))
        }
        return items
      }, [group.todos, filter, normalizedListQuery])

      const splitDone = useMemo(() => {
        if (filter !== 'all' || normalizedListQuery !== '') return null
        const pendingItems = visible.filter(todo => !todo.done)
        const doneItems = visible.filter(todo => todo.done)
        if (pendingItems.length === 0 || doneItems.length === 0) return null
        return { pendingItems, doneItems }
      }, [filter, normalizedListQuery, visible])

      const run = useCallback(async (body) => {
        setFailure(null)
        let result
        try {
          result = await mutate(body)
        } catch (error) {
          result = { ok: false, message: error instanceof Error ? error.message : String(error) }
        }
        if (result.ok !== true && typeof result.message === 'string' && result.message !== '') {
          setFailure(result.message)
        }
        return result
      }, [mutate])

      const draftCharCount = codePointLength(draft.trim())
      const draftOverLimit = draftCharCount > MAX_TEXT_CHARS

      const submitAdd = useCallback(async () => {
        const text = draft.trim()
        if (text === '' || submittingRef.current || codePointLength(text) > MAX_TEXT_CHARS) return
        submittingRef.current = true
        setSubmitting(true)
        try {
          const result = await run({ op: 'add', key: group.key, text, title: group.title })
          if (result.ok === true) {
            setDraft('')
            // A new todo is unfinished: never leave it hidden behind the Done filter.
            if (filter === 'done') setFilter('pending')
            addInputRef.current?.focus?.()
          }
        } finally {
          submittingRef.current = false
          setSubmitting(false)
        }
      }, [draft, filter, group.key, group.title, run, setDraft, setFilter])

      const commitEdit = useCallback(async (todo) => {
        const text = editingText.trim()
        if (text === '') {
          setFailure(t('detail.textRequired'))
          return
        }
        if (text === todo.title) {
          setEditing(null)
          return
        }
        setEditing(null)
        await run({ op: 'update', key: group.key, id: todo.id, text })
      }, [editingText, group.key, run, setEditing, t])

      const clearDone = useCallback(async () => {
        if (group.done === 0) return
        if (!confirmClear) {
          setConfirmClear(true)
          return
        }
        setConfirmClear(false)
        await run({ op: 'clearDone', key: group.key })
      }, [confirmClear, group.done, group.key, run])

      const removeTodo = useCallback((todo) => {
        setUndoItem({ title: todo.title, done: todo.done, key: group.key })
        void run({ op: 'remove', key: group.key, id: todo.id })
      }, [group.key, run])

      const undoRemove = useCallback(async () => {
        const item = undoItem
        if (item === null) return
        setUndoItem(null)
        const added = await run({ op: 'add', key: item.key, text: item.title, title: group.title })
        if (added.ok === true && item.done === true && added.value?.groups?.[item.key]?.todos) {
          const restored = added.value.groups[item.key].todos
            .filter(todo => todo.title === item.title && !todo.done)
            .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0]
          if (restored !== undefined) {
            await run({ op: 'toggle', key: item.key, id: restored.id, done: true })
          }
        }
      }, [group.title, run, undoItem])

      const startEdit = useCallback((todo) => {
        setEditing(todo.id)
        setEditingText(todo.title)
      }, [setEditing, setEditingText])

      const isSearchEmpty = normalizedListQuery !== '' && visible.length === 0
      const emptyText = isSearchEmpty
        ? t('detail.noMatches')
        : filter === 'pending'
          ? t('detail.empty.pending')
          : filter === 'done'
            ? t('detail.empty.done')
            : t('detail.empty.all')
      const emptyHint = isSearchEmpty
        ? null
        : filter === 'pending' && group.done > 0
          ? t('detail.emptyHint.pending')
          : filter === 'done'
            ? t('detail.emptyHint.done')
            : group.total === 0
              ? t('detail.emptyHint.all')
              : null

      const progressPct = group.total > 0 ? Math.round((group.done / group.total) * 100) : 0
      const accent = accentFor(group.pending)
      const displayPath = formatDisplayPath(group.path)
      const showSearchToggle = group.total > 4 || listSearchOpen || listQuery !== ''

      const renderRow = todo => h(TodoRow, {
        key: todo.id,
        todo,
        t,
        now: activeNow,
        docked,
        searchQuery: normalizedListQuery !== '' ? listQuery : '',
        editing: editing === todo.id,
        editingText,
        onEditingText: setEditingText,
        onStartEdit: startEdit,
        onCommitEdit: commitEdit,
        onCancelEdit: () => setEditing(null),
        onToggle: next => { void run({ op: 'toggle', key: group.key, id: todo.id, done: next }) },
        onRemove: () => removeTodo(todo),
      })

      return h('section', {
        className: docked === true ? 'tz_detail tz_docked' : 'tz_detail',
        'data-plugin': 'todo',
        style: { '--tz-accent': accent },
      },
      h('div', { className: 'tz_detail_inner' },
        h('div', { className: 'tz_detail_top' },
          onBack === null || onBack === undefined
            ? null
            : h('div', { className: 'tz_back_row' },
              h('button', {
                type: 'button',
                className: 'tz_back',
                title: t('detail.back'),
                'aria-label': t('detail.back'),
                onClick: onBack,
              }, h(Glyph, { name: 'back', size: 14 }), h('span', null, t('detail.back')))),
          h('header', { className: 'tz_detail_head' },
            h('div', { className: 'tz_detail_titles' },
              h('div', { className: 'tz_detail_title_row' },
                h('h2', { ref: headingRef, tabIndex: -1, className: 'tz_detail_title' }, group.title),
                group.live
                  ? h('span', { className: 'tz_chip tz_chip_live' }, h('span', { className: 'tz_dot' }), t('card.live'))
                  : null),
              h('span', { className: 'tz_detail_path', title: group.path }, displayPath)),
            h('div', { className: 'tz_detail_counts' },
              h('span', {
                className: group.pending > 0
                  ? 'tz_status_pill tz_status_pill_open'
                  : group.total > 0
                    ? 'tz_status_pill tz_status_pill_done'
                    : 'tz_status_pill',
              }, group.pending > 0
                ? t('card.pendingAria', { count: group.pending })
                : group.total > 0
                  ? t('detail.allDoneShort')
                  : t('card.total', { count: 0 })),
              docked === true
                ? null
                : h('span', { className: 'tz_detail_sessions' }, t('card.sessions', { count: group.sessionCount })))),
          group.total > 0
            ? h('div', { className: 'tz_progress_row', title: t('detail.progress', { done: group.done, total: group.total }) },
              h('div', { className: 'tz_progress_track', 'aria-hidden': true },
                h('div', {
                  className: progressPct === 100 ? 'tz_progress_fill tz_progress_complete' : 'tz_progress_fill',
                  style: { width: `${progressPct}%` },
                })),
              h('span', { className: 'tz_progress_label' }, `${group.done}/${group.total}`))
            : null,
          failure === null
            ? null
            : h('div', { className: 'tz_error', role: 'alert' },
              h('span', { className: 'tz_error_text' }, failure),
              h('button', {
                type: 'button',
                className: 'tz_error_dismiss',
                'aria-label': t('toast.dismiss'),
                onClick: () => setFailure(null),
              }, h(Glyph, { name: 'close', size: 12 }))),
          h('div', { className: draftOverLimit ? 'tz_addrow tz_addrow_invalid' : 'tz_addrow' },
            docked === true ? null : h(Glyph, { name: 'plus', size: 15, className: 'tz_add_icon' }),
            h('input', {
              ref: addInputRef,
              className: 'tz_input',
              type: 'text',
              value: draft,
              placeholder: t('detail.addPlaceholder'),
              'aria-label': t('detail.addPlaceholder'),
              onChange: event => setDraft(event.target.value),
              onKeyDown: event => {
                if (isImeComposing(event)) return
                if (event.key === 'Escape' && draft !== '') {
                  event.preventDefault()
                  setDraft('')
                  return
                }
                if (event.key !== 'Enter' || event.repeat === true) return
                event.preventDefault()
                void submitAdd()
              },
            }),
            draftCharCount > 420
              ? h('span', { className: draftOverLimit ? 'tz_char_count tz_char_over' : 'tz_char_count' },
                t('detail.charLimit', { count: draftCharCount }))
              : null,
            h('button', {
              type: 'button',
              className: 'tz_btn tz_btn_primary tz_add_submit',
              onClick: () => { void submitAdd() },
              disabled: submitting || draft.trim() === '' || draftOverLimit,
              title: t('detail.add'),
              'aria-label': t('detail.add'),
            }, h(Glyph, { name: 'plus', size: 13 }), docked === true ? null : t('detail.add'))),
          h('div', { className: 'tz_toolbar' },
            h('div', { className: 'tz_seg', role: 'group', 'aria-label': t('detail.filters') },
              ['all', 'pending', 'done'].map(value => h('button', {
                key: value,
                type: 'button',
                className: 'tz_seg_btn',
                'data-active': filter === value ? 'true' : 'false',
                'aria-pressed': filter === value,
                onClick: () => setFilter(value),
              }, t(`detail.filter.${value}`), h('span', { className: 'tz_seg_count' }, String(counts[value]))))),
            h('div', { className: 'tz_toolbar_right' },
              showSearchToggle
                ? h('button', {
                  type: 'button',
                  className: listSearchOpen || listQuery !== '' ? 'tz_iconbtn tz_iconbtn_active' : 'tz_iconbtn',
                  title: t('detail.searchToggle'),
                  'aria-label': t('detail.searchToggle'),
                  'aria-pressed': listSearchOpen || listQuery !== '',
                  onClick: () => {
                    if (listSearchOpen && listQuery === '') {
                      setListSearchOpen(false)
                    } else if (listSearchOpen) {
                      setListQuery('')
                      setListSearchOpen(false)
                    } else {
                      setListSearchOpen(true)
                      setTimeout(() => listSearchRef.current?.focus?.(), 0)
                    }
                  },
                }, h(Glyph, { name: 'search', size: 13 }))
                : null,
              group.done > 0
                ? h('button', {
                  type: 'button',
                  className: confirmClear ? 'tz_btn tz_btn_ghost tz_confirm' : 'tz_btn tz_btn_ghost',
                  onClick: () => { void clearDone() },
                  onKeyDown: event => {
                    if (event.key === 'Escape' && confirmClear) {
                      event.preventDefault()
                      setConfirmClear(false)
                    }
                  },
                }, confirmClear ? t('detail.clearDoneConfirm') : t('detail.clearDone'))
                : null)),
          listSearchOpen || listQuery !== ''
            ? h('div', { className: 'tz_search_box tz_list_search' },
              h(Glyph, { name: 'search', size: 13, className: 'tz_search_icon' }),
              h('input', {
                ref: listSearchRef,
                className: 'tz_search_input',
                type: 'text',
                value: listQuery,
                placeholder: t('detail.searchPlaceholder'),
                'aria-label': t('detail.searchPlaceholder'),
                onChange: event => setListQuery(event.target.value),
                onKeyDown: event => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    setListQuery('')
                    setListSearchOpen(false)
                  }
                },
              }),
              listQuery !== ''
                ? h('button', {
                  type: 'button',
                  className: 'tz_search_clear',
                  title: t('overview.searchClear'),
                  'aria-label': t('overview.searchClear'),
                  onClick: () => {
                    setListQuery('')
                    listSearchRef.current?.focus?.()
                  },
                }, h(Glyph, { name: 'close', size: 11 }))
                : null)
            : null),
        h('div', { className: 'tz_list_scroll' },
          visible.length === 0
            ? h('div', { className: 'tz_empty_state' },
              h('span', {
                className: filter === 'pending' && group.done > 0 && !isSearchEmpty
                  ? 'tz_empty_icon tz_empty_icon_done'
                  : 'tz_empty_icon',
              }, h(Glyph, {
                name: isSearchEmpty ? 'search' : filter === 'pending' && group.done > 0 ? 'checkCircle' : 'check',
                size: 18,
              })),
              h('div', { className: 'tz_empty' }, emptyText),
              emptyHint !== null ? h('div', { className: 'tz_empty_hint' }, emptyHint) : null,
              isSearchEmpty
                ? h('button', {
                  type: 'button',
                  className: 'tz_btn tz_btn_compact',
                  onClick: () => setListQuery(''),
                }, t('overview.searchClear'))
                : null)
            : splitDone !== null
              ? h('div', { className: 'tz_list_sections' },
                h('ul', { className: 'tz_list' }, splitDone.pendingItems.map(renderRow)),
                h('button', {
                  type: 'button',
                  className: 'tz_done_divider',
                  'aria-expanded': !doneCollapsed,
                  onClick: () => setDoneCollapsed(prev => !prev),
                },
                h(Glyph, { name: doneCollapsed ? 'chevronRight' : 'chevronDown', size: 12 }),
                h('span', { className: 'tz_done_divider_label' }, t('detail.completedSection', { count: splitDone.doneItems.length })),
                h('span', { className: 'tz_done_divider_rule', 'aria-hidden': true })),
                doneCollapsed
                  ? null
                  : h('ul', { className: 'tz_list tz_list_done' }, splitDone.doneItems.map(renderRow)))
              : h('ul', { className: 'tz_list' }, visible.map(renderRow)))),
      undoItem !== null
        ? h('div', { className: 'tz_toast', role: 'status', 'aria-live': 'polite' },
          h('span', { className: 'tz_toast_msg' }, t('toast.deleted', { title: undoItem.title })),
          h('button', {
            type: 'button',
            className: 'tz_toast_action',
            onClick: () => { void undoRemove() },
          }, h(Glyph, { name: 'undo', size: 12 }), t('toast.undo')),
          h('button', {
            type: 'button',
            className: 'tz_toast_close',
            'aria-label': t('toast.dismiss'),
            onClick: () => setUndoItem(null),
          }, h(Glyph, { name: 'close', size: 11 })))
        : null)
    }

    function TodoRow({ todo, t, now, docked, searchQuery = '', editing, editingText, onEditingText, onStartEdit, onCommitEdit, onCancelEdit, onToggle, onRemove }) {
      const editInputRef = useRef(null)

      useEffect(() => {
        if (!editing) return
        const input = editInputRef.current
        if (input !== null && typeof input.setSelectionRange === 'function') {
          const len = input.value.length
          input.setSelectionRange(len, len)
        }
      }, [editing])

      if (editing) {
        return h('li', { className: 'tz_row tz_row_editing' },
          h('div', { className: 'tz_edit_wrap' },
            h('div', { className: 'tz_edit' },
              h('input', {
                ref: editInputRef,
                className: 'tz_input tz_edit_input',
                type: 'text',
                value: editingText,
                autoFocus: true,
                'aria-label': t('row.edit'),
                title: t('detail.editingHint'),
                onChange: event => onEditingText(event.target.value),
                onKeyDown: event => {
                  if (isImeComposing(event)) return
                  if (event.key === 'Enter') {
                    if (event.repeat === true) return
                    event.preventDefault()
                    void onCommitEdit(todo)
                  } else if (event.key === 'Escape') {
                    event.preventDefault()
                    onCancelEdit()
                  }
                },
              }),
              h('button', {
                type: 'button',
                className: 'tz_iconbtn tz_iconbtn_save',
                title: t('row.save'),
                'aria-label': t('row.save'),
                onClick: () => { void onCommitEdit(todo) },
              }, h(Glyph, { name: 'check', size: 14 })),
              h('button', {
                type: 'button',
                className: 'tz_iconbtn',
                title: t('row.cancel'),
                'aria-label': t('row.cancel'),
                onClick: onCancelEdit,
              }, h(Glyph, { name: 'close', size: 14 }))),
            h('span', { className: 'tz_edit_hint' }, t('detail.editingHint'))))
      }

      const stamp = todo.done ? (todo.doneAt ?? todo.updatedAt) : (todo.updatedAt ?? todo.createdAt)
      const timeLabel = !docked && typeof stamp === 'number' && stamp > 0 ? formatWhen(t, stamp, now) : null

      return h('li', { className: todo.done ? 'tz_row tz_row_done' : 'tz_row' },
        h('label', { className: 'tz_check_wrap' },
          h('input', {
            className: 'tz_check',
            type: 'checkbox',
            checked: todo.done,
            'aria-label': t('row.toggle', { title: todo.title }),
            onChange: event => onToggle(event.target.checked),
          }),
          h('span', { className: 'tz_check_box', 'aria-hidden': true },
            h('svg', { viewBox: '0 0 12 12', width: 10, height: 10, fill: 'none', className: 'tz_check_mark' },
              h('path', {
                d: 'M2.3 6.2L4.9 8.7L9.7 3.5',
                stroke: 'currentColor',
                strokeWidth: 1.9,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              })))),
        h('div', { className: 'tz_row_body' },
          h('span', {
            className: 'tz_row_text',
            title: `${todo.title} (${t('row.dblclickHint')})`,
            onDoubleClick: () => onStartEdit(todo),
          }, renderHighlighted(todo.title, searchQuery))),
        h('div', { className: 'tz_row_tail' },
          timeLabel !== null ? h('span', { className: 'tz_row_time', 'aria-hidden': true }, timeLabel) : null,
          h('div', { className: 'tz_row_actions' },
            h('button', {
              type: 'button',
              className: 'tz_iconbtn',
              title: t('row.edit'),
              'aria-label': t('row.edit'),
              onClick: () => onStartEdit(todo),
            }, h(Glyph, { name: 'pencil', size: 13 })),
            h('button', {
              type: 'button',
              className: 'tz_iconbtn tz_iconbtn_danger',
              title: t('row.delete'),
              'aria-label': t('row.delete'),
              onClick: onRemove,
            }, h(Glyph, { name: 'trash', size: 13 })))))
    }

    // -----------------------------------------------------------------------
    // Right-sidebar tab: the current session workspace's list
    // -----------------------------------------------------------------------

    function WorkspaceTodoPane(props) {
      const { t, sessionId, useSessions } = props
      const { state, error, loading } = useShared()
      useEffect(() => {
        void refresh()
      }, [])
      const cwd = useSessionCwd(useSessions, sessionId)
      const now = state !== null && typeof state.now === 'number' ? state.now : Date.now()

      if (typeof cwd !== 'string' || cwd === '') {
        return h('div', { className: 'tz_pane tz_pane_center' },
          h('div', { className: 'tz_empty_state' },
            h('span', { className: 'tz_empty_icon' }, h(Glyph, { name: 'folder', size: 18 })),
            h('div', { className: 'tz_empty' }, t('dock.noWorkspace'))))
      }
      if (state === null) {
        return h('div', { className: 'tz_pane tz_pane_center' },
          error !== null
            ? h(StateBlock, {
              icon: 'error',
              title: t('page.error'),
              hint: error,
              action: { label: t('page.retry'), onClick: () => { void refresh() } },
            })
            : h('div', { className: 'tz_empty_state' },
              loading ? h(Spinner) : h('span', { className: 'tz_empty_icon' }, h(TodoIcon, { size: 20 })),
              h('div', { className: 'tz_empty' }, loading ? t('page.loading') : t('page.empty'))))
      }
      const key = resolveWorkspaceKey(state, cwd)
      const group = state.groups !== undefined && state.groups[key] !== undefined
        ? state.groups[key]
        : emptyGroup(key)
      return h('div', { className: 'tz_pane' },
        error !== null
          ? h('div', { className: 'tz_banner tz_banner_compact' },
            h('span', null, error),
            h('button', {
              type: 'button',
              className: 'tz_btn tz_btn_compact',
              onClick: () => { void refresh() },
            }, t('page.retry')))
          : null,
        h(WorkspaceDetail, {
          group,
          mutate,
          t,
          now,
          onBack: null,
          docked: true,
        }))
    }

    /** Live tab chip: icon, label, and the workspace's unfinished count. */
    function WorkspaceTodoTitle(props) {
      const { t, sessionId, useSessions } = props
      const { state } = useShared()
      const cwd = useSessionCwd(useSessions, sessionId)
      const key = resolveWorkspaceKey(state, cwd)
      const pending = key !== null && state !== null && state.groups !== undefined ? state.groups[key]?.pending ?? 0 : 0
      return h('span', { className: 'tz_tab_title' },
        h(TodoIcon, { size: 13 }),
        h('span', { className: 'tz_tab_title_text' }, t('view.todo')),
        pending > 0
          ? h('span', { className: 'tz_tab_count', 'aria-label': t('header.aria', { count: pending }) }, badgeText(pending))
          : null)
    }

    // -----------------------------------------------------------------------
    // Right-sidebar toggle. The state is read at click time: the controller
    // has no subscribable expansion state, so a value captured while rendering
    // would go stale and turn the second click into a flicker.
    // -----------------------------------------------------------------------

    /** The 120ms open retry, cancelled by the next click so it cannot reopen what that click closed. */
    let pendingOpenTimer = null

    function isDockExpanded(ctx) {
      const sidebar = ctx.get('sidebarRight')
      if (sidebar === undefined) return false
      try {
        return sidebar.isExpanded() === true
      } catch {
        return false
      }
    }

    function toggleDockTab(ctx) {
      if (pendingOpenTimer !== null) {
        clearTimeout(pendingOpenTimer)
        pendingOpenTimer = null
      }
      const sidebar = ctx.get('sidebarRight')
      if (sidebar === undefined) {
        report('sidebarRight service is undefined')
        return
      }
      try {
        if (isDockExpanded(ctx)) {
          const sessionId = sidebar.mounted.getSnapshot()
          const tabs = sessionId !== undefined && typeof sidebar.tabsIn === 'function'
            ? sidebar.tabsIn(sessionId)
            : []
          const tab = Array.isArray(tabs) ? tabs.find(entry => entry.kind === DOCK_TAB_KIND) : undefined
          if (tab !== undefined) sidebar.hide(tab.id)
          else sidebar.toggleExpanded()
          publish({ dockError: null, dockTick: Date.now() })
          return
        }
        sidebar.openTab(DOCK_TAB_KIND)
        if (!isDockExpanded(ctx)) {
          // openTab can settle before the session store is minted; verify on the
          // next frame and retry once instead of leaving the button dead.
          pendingOpenTimer = setTimeout(() => {
            pendingOpenTimer = null
            if (isDockExpanded(ctx)) {
              publish({ dockError: null, dockTick: Date.now() })
              return
            }
            try {
              sidebar.openTab(DOCK_TAB_KIND)
            } catch (error) {
              report(error instanceof Error ? error.message : String(error))
              return
            }
            if (isDockExpanded(ctx)) publish({ dockError: null, dockTick: Date.now() })
            else report('openTab had no effect')
          }, 120)
          return
        }
        publish({ dockError: null, dockTick: Date.now() })
      } catch (error) {
        report(error instanceof Error ? error.message : String(error))
      }
    }

    // -----------------------------------------------------------------------
    // Styles using native DSH --dsw-* theme tokens for crisp light & dark parity.
    // -----------------------------------------------------------------------

    const CSS = `
.tz_page {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  box-sizing: border-box;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}
.tz_page_detail {
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.tz_shell {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  box-sizing: border-box;
  padding: 26px 28px 44px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.tz_head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.tz_titles {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.tz_h1 {
  margin: 0;
  font-size: 22px;
  line-height: 28px;
  font-weight: 600;
  letter-spacing: -0.02em;
}
.tz_sub {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  line-height: 18px;
}
.tz_summary {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12.5px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.tz_summary_pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
}
.tz_summary_pill_open {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #f59e0b) 14%, transparent);
  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary, #dd8629));
}
.tz_summary_pill_done {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 14%, transparent);
  color: var(--dsw-alias-state-success-primary, #22c55e);
}
.tz_summary_text {
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.tz_summary_live {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.tz_actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

/* Overview filter & search bar */
.tz_overview_bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.tz_search_box {
  position: relative;
  display: flex;
  align-items: center;
  gap: 7px;
  flex: 1 1 220px;
  max-width: 320px;
  min-width: 180px;
  height: 32px;
  padding: 0 8px 0 10px;
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 9px;
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1));
  transition: border-color 140ms ease, box-shadow 140ms ease;
}
.tz_search_box:focus-within {
  border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 16%, transparent);
}
.tz_search_icon {
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}
.tz_search_input {
  flex: 1;
  min-width: 0;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  line-height: 18px;
  outline: none;
}
.tz_search_input::placeholder {
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}
.tz_search_clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-interactive-bg-hover));
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.tz_search_clear:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.tz_list_search {
  flex: none;
  max-width: none;
  min-width: 0;
  height: 30px;
}
.tz_mark {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 22%, transparent);
  color: inherit;
  border-radius: 3px;
  padding: 0 1px;
}

/* Buttons */
.tz_btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease, opacity 120ms ease;
}
.tz_btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, var(--dsw-alias-bg-layer-1)));
}
.tz_btn:disabled {
  cursor: default;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  opacity: 0.56;
}
.tz_btn:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 2px;
}
.tz_btn_compact {
  height: 26px;
  padding: 0 9px;
  font-size: 12px;
}
.tz_btn_ghost {
  border-color: transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}
.tz_btn_ghost:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent));
}
.tz_btn_primary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));
  color: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base));
}
.tz_btn_primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, color-mix(in srgb, var(--dsw-alias-brand-primary) 86%, var(--dsw-alias-bg-base)));
}
.tz_btn_primary:disabled {
  background: var(--dsw-alias-button-primary-dimmed, var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-2)));
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  opacity: 0.72;
}

/* Badges & Chrome */
.tz_badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-label-on-color, #ffffff);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
  font-size: 9.5px;
  font-weight: 650;
  line-height: 15px;
  font-variant-numeric: tabular-nums;
}
.tz_nav {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.tz_nav .tz_badge {
  position: absolute;
  top: -5px;
  right: -9px;
}

/* Workspace Grid & Cards */
.tz_grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(292px, 1fr));
  gap: 14px;
}
.tz_card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 15px 16px 13px 18px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 14px;
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  transition: transform 150ms cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 150ms ease, border-color 150ms ease;
}
.tz_card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 12px;
  bottom: 12px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--tz-wash, var(--tz-accent, var(--dsw-alias-state-business-primary)));
  opacity: 0.9;
  transition: top 150ms ease, bottom 150ms ease, opacity 150ms ease;
}
.tz_card[data-state='empty']::before {
  opacity: 0.35;
}
.tz_card:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 24px -14px rgba(0, 0, 0, 0.28), 0 2px 6px -2px rgba(0, 0, 0, 0.08);
  border-color: color-mix(in srgb, var(--tz-wash, var(--tz-accent)) 40%, var(--dsw-alias-border-l2, var(--dsw-alias-border-l1)));
}
.tz_card:hover::before {
  top: 8px;
  bottom: 8px;
  opacity: 1;
}
.tz_card:active {
  transform: translateY(0);
}
.tz_card:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 2px;
}
.tz_card_top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}
.tz_card_ident {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}
.tz_card_title_row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.tz_card_title {
  min-width: 0;
  font-size: 14.5px;
  font-weight: 600;
  line-height: 20px;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tz_card_countwrap {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  padding-top: 1px;
}
.tz_card_count {
  font-size: 24px;
  line-height: 22px;
  font-weight: 650;
  letter-spacing: -0.03em;
  color: var(--tz-accent, var(--dsw-alias-label-primary));
  font-variant-numeric: tabular-nums;
}
.tz_card[data-state='done'] .tz_card_count {
  color: var(--dsw-alias-state-success-primary, #22c55e);
}
.tz_card[data-state='empty'] .tz_card_count {
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  opacity: 0.65;
}
.tz_card_countlabel {
  font-size: 10px;
  line-height: 12px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  white-space: nowrap;
}
.tz_card_path {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tz_card_preview {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-height: 48px;
  padding: 2px 0;
}
.tz_card_preview_item {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  font-size: 12.5px;
  line-height: 17px;
  color: var(--dsw-alias-label-primary);
}
.tz_card_preview_item_done {
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  text-decoration: line-through;
}
.tz_preview_bullet {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--tz-accent, var(--dsw-alias-label-secondary)) 72%, var(--dsw-alias-label-secondary));
  box-sizing: border-box;
}
.tz_card_preview_item_done .tz_preview_bullet {
  border-color: var(--dsw-alias-state-success-primary, #22c55e);
  background: var(--dsw-alias-state-success-primary, #22c55e);
}
.tz_preview_text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tz_card_preview_more {
  padding-left: 13px;
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}
.tz_card_preview_done {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-success-primary, #22c55e);
  margin: auto 0;
}
.tz_card_preview_empty {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  opacity: 0.78;
  margin: auto 0;
}
.tz_card_progress {
  display: block;
  width: 100%;
  height: 3px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  overflow: hidden;
}
.tz_card_progress_fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--dsw-alias-state-business-primary, #4176e6);
  transition: width 240ms ease;
}
.tz_progress_complete {
  background: var(--dsw-alias-state-success-primary, #22c55e);
}
.tz_chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  height: 19px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
}
.tz_chip_live {
  color: var(--dsw-alias-state-success-primary, #22c55e);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 12%, transparent);
}
.tz_chip_muted {
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent);
}
.tz_dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  flex: none;
  background: var(--dsw-alias-state-success-primary, #22c55e);
  box-shadow: 0 0 0 0 color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 45%, transparent);
  animation: tz-pulse 2.4s ease-out infinite;
}
@keyframes tz-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 45%, transparent); }
  70% { box-shadow: 0 0 0 4px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}
.tz_card_foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding-top: 8px;
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, var(--dsw-alias-border-l1)) 65%, transparent);
}
.tz_card_meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.tz_meta_sep {
  opacity: 0.45;
}
.tz_card_time {
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  white-space: nowrap;
}

/* States, Spinners, Banners */
.tz_state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex: 1;
  padding: 56px 20px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  text-align: center;
}
.tz_state_icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-secondary);
}
.tz_state_icon_done {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 12%, transparent);
  color: var(--dsw-alias-state-success-primary, #22c55e);
}
.tz_state_title {
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 550;
}
.tz_state_hint {
  max-width: 420px;
  font-size: 12.5px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.tz_spinner {
  width: 16px;
  height: 16px;
  border-radius: 999px;
  border: 2px solid color-mix(in srgb, var(--dsw-alias-label-primary) 16%, transparent);
  border-top-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  animation: tz-spin 800ms linear infinite;
}
.tz_spin {
  animation: tz-spin 850ms linear infinite;
}
@keyframes tz-spin {
  to { transform: rotate(360deg); }
}
.tz_banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 11px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, var(--dsw-alias-border-l2, var(--dsw-alias-border-l1)));
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
}
.tz_banner_compact {
  margin: 8px 10px 0;
  padding: 6px 9px;
  font-size: 11.5px;
}

/* Detail View (Full Page & Docked Sidebar) */
.tz_detail {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
}
.tz_detail_inner {
  width: 100%;
  max-width: 780px;
  margin: 0 auto;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: 20px 26px 0;
}
.tz_detail_top {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding-bottom: 10px;
}
.tz_back_row {
  display: flex;
  align-items: center;
  margin-bottom: -2px;
}
.tz_back {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px 0 6px;
  margin-left: -6px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.tz_back:hover {
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent));
  color: var(--dsw-alias-label-primary);
}
.tz_back:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 2px;
}
.tz_detail_head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.tz_detail_titles {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}
.tz_detail_title_row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.tz_detail_title {
  margin: 0;
  font-size: 18px;
  line-height: 24px;
  font-weight: 600;
  letter-spacing: -0.015em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tz_detail_title:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 2px;
  border-radius: 4px;
}
.tz_detail_path {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tz_detail_counts {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex: none;
}
.tz_status_pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.tz_status_pill_open {
  background: color-mix(in srgb, var(--tz-accent, #d99b26) 15%, transparent);
  color: var(--tz-accent, #d99b26);
}
.tz_status_pill_done {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 14%, transparent);
  color: var(--dsw-alias-state-success-primary, #22c55e);
}
.tz_detail_sessions {
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  font-variant-numeric: tabular-nums;
}

/* Progress bar */
.tz_progress_row {
  display: flex;
  align-items: center;
  gap: 9px;
}
.tz_progress_track {
  flex: 1;
  height: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 9%, transparent);
  overflow: hidden;
}
.tz_progress_fill {
  height: 100%;
  border-radius: inherit;
  background: var(--dsw-alias-state-business-primary, #4176e6);
  transition: width 260ms cubic-bezier(0.2, 0.8, 0.2, 1), background-color 200ms ease;
}
.tz_progress_label {
  flex: none;
  font-size: 11px;
  line-height: 14px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  font-variant-numeric: tabular-nums;
}

/* Integrated Add Composer */
.tz_addrow {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 5px 4px 11px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 11px;
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1));
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  transition: border-color 140ms ease, box-shadow 140ms ease;
}
.tz_addrow:focus-within {
  border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 16%, transparent);
}
.tz_addrow_invalid {
  border-color: var(--dsw-alias-state-error-primary);
}
.tz_addrow_invalid:focus-within {
  border-color: var(--dsw-alias-state-error-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, transparent);
}
.tz_add_icon {
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  transition: color 140ms ease;
}
.tz_addrow:focus-within .tz_add_icon {
  color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
}
.tz_input {
  flex: 1;
  min-width: 0;
  height: 30px;
  box-sizing: border-box;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  outline: none;
}
.tz_input::placeholder {
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}
.tz_char_count {
  flex: none;
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}
.tz_char_over {
  color: var(--dsw-alias-state-error-primary);
  font-weight: 600;
}
.tz_add_submit {
  height: 28px;
  padding: 0 11px;
  border-radius: 7px;
  font-size: 12px;
  gap: 4px;
}

/* Segmented Filter Toolbar */
.tz_toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.tz_toolbar_right {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}
.tz_seg {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
  background: var(--dsw-alias-markdown-code-segment-unselected, var(--dsw-specific-selector, var(--dsw-alias-bg-layer-1)));
}
.tz_seg_btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 22px;
  padding: 0 9px;
  border-radius: 6.5px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, color 120ms ease, box-shadow 120ms ease;
}
.tz_seg_btn:hover {
  color: var(--dsw-alias-label-primary);
}
.tz_seg_btn[data-active='true'] {
  background: var(--dsw-alias-markdown-code-segment-selected, var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1)));
  color: var(--dsw-alias-label-primary);
  font-weight: 550;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
.tz_seg_btn:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 1px;
}
.tz_seg_count {
  font-size: 10.5px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  font-variant-numeric: tabular-nums;
}
.tz_seg_btn[data-active='true'] .tz_seg_count {
  color: var(--dsw-alias-label-secondary);
}

/* Scrollable Todo List & Rows */
.tz_list_scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 2px 2px 48px;
  margin: 0 -2px;
  overscroll-behavior: contain;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}
.tz_list_sections {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tz_list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.tz_done_divider {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 8px;
  margin-top: 6px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: color 120ms ease, background 120ms ease;
}
.tz_done_divider:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent));
}
.tz_done_divider:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 1px;
}
.tz_done_divider_label {
  flex: none;
  font-variant-numeric: tabular-nums;
}
.tz_done_divider_rule {
  flex: 1;
  height: 1px;
  background: color-mix(in srgb, var(--dsw-alias-border-l2, var(--dsw-alias-border-l1)) 65%, transparent);
}
.tz_row {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  transition: background 120ms ease;
}
.tz_row:hover {
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent));
}

/* Custom accessible checkbox */
.tz_check_wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 20px;
  height: 20px;
  margin-top: 0;
  cursor: pointer;
}
.tz_check {
  position: absolute;
  inset: -2px;
  width: calc(100% + 4px);
  height: calc(100% + 4px);
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.tz_check_box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 5px;
  box-sizing: border-box;
  border: 1.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2, var(--dsw-alias-label-secondary)));
  background: transparent;
  color: var(--dsw-alias-label-primary-foreground, #ffffff);
  transition: background 140ms ease, border-color 140ms ease, transform 120ms ease;
}
.tz_check_wrap:hover .tz_check_box {
  border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
}
.tz_check:focus-visible + .tz_check_box {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 2px;
}
.tz_check:checked + .tz_check_box {
  border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
}
.tz_check_mark {
  opacity: 0;
  transform: scale(0.6);
  transition: opacity 120ms ease, transform 150ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
}
.tz_check:checked + .tz_check_box .tz_check_mark {
  opacity: 1;
  transform: scale(1);
}
.tz_check:active + .tz_check_box {
  transform: scale(0.9);
}

.tz_row_body {
  flex: 1;
  min-width: 0;
  padding-top: 0;
}
.tz_row_text {
  display: block;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
  word-break: break-word;
  transition: color 140ms ease, opacity 140ms ease;
}
.tz_row_done .tz_row_text {
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  text-decoration: line-through;
  text-decoration-color: color-mix(in srgb, var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)) 65%, transparent);
}
.tz_row_tail {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-height: 20px;
}
.tz_row_time {
  font-size: 11px;
  line-height: 20px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  transition: opacity 110ms ease;
}
.tz_row_actions {
  position: absolute;
  right: -2px;
  top: -3px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding-left: 14px;
  border-radius: 7px;
  background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--dsw-alias-label-primary) 5%, var(--dsw-alias-bg-base)) 28%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 110ms ease;
}
.tz_row:hover .tz_row_time,
.tz_row:focus-within .tz_row_time {
  opacity: 0;
}
.tz_row:hover .tz_row_actions,
.tz_row:focus-within .tz_row_actions {
  opacity: 1;
  pointer-events: auto;
}

/* Inline editing row */
.tz_row_editing {
  padding: 8px 10px;
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
  border: 1px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 14%, transparent);
}
.tz_row_editing:hover {
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1));
}
.tz_edit_wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tz_edit {
  display: flex;
  gap: 4px;
  align-items: center;
  min-width: 0;
}
.tz_edit_input {
  height: 26px;
}
.tz_edit_hint {
  font-size: 10.5px;
  line-height: 14px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}

/* Icon buttons */
.tz_iconbtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background 110ms ease, color 110ms ease;
}
.tz_iconbtn:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 9%, transparent));
}
.tz_iconbtn_danger:hover:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
  background: var(--dsw-alias-interactive-bg-hover-danger, color-mix(in srgb, var(--dsw-alias-state-error-primary) 11%, transparent));
}
.tz_iconbtn_save {
  color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
}
.tz_iconbtn_save:hover:not(:disabled) {
  color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 12%, transparent);
}
.tz_iconbtn_active {
  color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 12%, transparent);
}
.tz_iconbtn:disabled {
  opacity: 0.45;
  cursor: default;
}
.tz_iconbtn:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 1px;
}

/* Empty states & errors */
.tz_empty_state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 36px 16px;
  text-align: center;
}
.tz_empty_icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}
.tz_empty_icon_done {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 12%, transparent);
  color: var(--dsw-alias-state-success-primary, #22c55e);
}
.tz_empty {
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 500;
  line-height: 19px;
}
.tz_empty_hint {
  max-width: 320px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  font-size: 12px;
  line-height: 17px;
}
.tz_error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 17px;
}
.tz_error_text {
  min-width: 0;
  overflow-wrap: anywhere;
}
.tz_error_dismiss {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  opacity: 0.75;
}
.tz_error_dismiss:hover {
  opacity: 1;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent);
}
.tz_confirm {
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
}
.tz_confirm:hover:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, transparent);
}
.tz_sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/* Floating Undo Toast */
.tz_toast {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 24px);
  padding: 7px 8px 7px 13px;
  border-radius: 10px;
  background: var(--dsw-alias-toast-bg, var(--dsw-alias-label-primary));
  color: var(--dsw-alias-toast-label, var(--dsw-alias-bg-base));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  font-size: 12px;
  line-height: 17px;
  animation: tz-toast-in 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
@keyframes tz-toast-in {
  from { opacity: 0; transform: translate(-50%, 6px); }
  to { opacity: 1; transform: translate(-50%, 0); }
}
.tz_toast_msg {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tz_toast_action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding: 3px 8px;
  border: 0;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.1);
  color: var(--dsw-alias-toast-action, #7aaaff);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.tz_toast_action:hover {
  background: rgba(255, 255, 255, 0.18);
}
.tz_toast_close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
}
.tz_toast_close:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.12);
}

/* Docked Right-Sidebar Mode */
.tz_pane {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.tz_pane_center {
  justify-content: center;
}
.tz_docked {
  background: transparent;
}
.tz_docked .tz_detail_inner {
  max-width: none;
  padding: 12px 12px 0;
}
.tz_docked .tz_detail_top {
  gap: 9px;
  padding-bottom: 8px;
}
.tz_docked .tz_detail_title {
  font-size: 14.5px;
  line-height: 20px;
}
.tz_docked .tz_detail_path {
  font-size: 11px;
}
.tz_docked .tz_addrow {
  padding: 3px 4px 3px 10px;
  border-radius: 9px;
}
.tz_docked .tz_input {
  height: 28px;
  font-size: 12.5px;
}
.tz_docked .tz_add_submit {
  width: 28px;
  height: 26px;
  padding: 0;
}
.tz_docked .tz_toolbar {
  gap: 4px;
}
.tz_docked .tz_seg {
  padding: 2px;
  gap: 1px;
  border-radius: 8px;
}
.tz_docked .tz_seg_btn {
  padding: 0 6px;
  gap: 4px;
  font-size: 11px;
  line-height: 21px;
  border-radius: 6px;
}
.tz_docked .tz_seg_count {
  font-size: 10px;
}
.tz_docked .tz_toolbar .tz_btn_ghost {
  height: 24px;
  padding: 0 6px;
  font-size: 11px;
}
.tz_docked .tz_toolbar .tz_iconbtn {
  width: 24px;
  height: 24px;
}
.tz_docked .tz_row {
  padding: 7px 8px;
  gap: 8px;
  border-radius: 8px;
}
.tz_docked .tz_check_wrap {
  height: 19px;
}
.tz_docked .tz_row_text {
  font-size: 12.5px;
  line-height: 19px;
}
.tz_docked .tz_row_actions {
  background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--dsw-alias-label-primary) 5%, var(--dsw-alias-bg-layer-1)) 28%);
  padding-left: 16px;
}
.tz_docked .tz_toast {
  left: 10px;
  right: 10px;
  bottom: 10px;
  transform: none;
  max-width: none;
  animation: tz-toast-dock-in 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
@keyframes tz-toast-dock-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

/* Right-sidebar tab title & session header utility button */
.tz_tab_title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.tz_tab_title_text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tz_tab_count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4.5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 16%, transparent);
  color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  font-size: 10px;
  font-weight: 600;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.tz_header {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, color 120ms ease;
}
.tz_header:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent));
}
.tz_header[aria-pressed='true'] {
  color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)) 12%, transparent);
}
.tz_header:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
  outline-offset: 2px;
}
.tz_header_icon {
  position: relative;
  display: inline-flex;
}
.tz_header_icon.tz_has_badge {
  margin-right: 6px;
}
.tz_header_icon .tz_badge {
  position: absolute;
  top: -4px;
  right: -7px;
}

/* Touch & Responsive Rules */
@media (hover: none) {
  .tz_row_time { display: none; }
  .tz_row_actions {
    position: static;
    opacity: 1;
    pointer-events: auto;
    padding-left: 0;
    background: none;
  }
}
@media (max-width: 900px) {
  .tz_header_label { display: none; }
  .tz_header { padding: 0 6px; }
  .tz_shell { padding: 18px 16px 36px; gap: 14px; }
  .tz_detail_inner { padding: 14px 16px 0; }
  .tz_grid { grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .tz_search_box { max-width: none; }
}
@media (prefers-reduced-motion: reduce) {
  .tz_card,
  .tz_card::before,
  .tz_check_box,
  .tz_check_mark,
  .tz_progress_fill,
  .tz_card_progress_fill { transition: none; }
  .tz_card:hover { transform: none; }
  .tz_spinner,
  .tz_spin,
  .tz_dot,
  .tz_toast { animation: none; }
}
`

    // -----------------------------------------------------------------------
    // Client plugin body
    // -----------------------------------------------------------------------

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        ctx.effect(() => ctx.locale.register(NS, { en: DICT.en, zh: DICT.zh }), 'todo: dictionaries')

        ctx.effect(() => {
          if (typeof document === 'undefined') return () => {}
          const style = document.createElement('style')
          style.setAttribute('data-plugin-css', '@local/dsh-todo')
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'todo: stylesheet')

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 40,
          locale: NS,
          label: () => t('panel.title'),
        }, TodoSidebarIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, TodoPanel))

        // The tab type must wait for the sidebar's registry service: reading it
        // during apply (when the sidebar plugin may not have loaded) would skip
        // registration, leaving a tab that can close but never open.
        ctx.inject(['sidebarRightTabs'], (scope) => {
          scope.effect(() => scope.sidebarRightTabs.register({
            id: DOCK_TAB_ID,
            kind: DOCK_TAB_KIND,
            title: () => t('view.todo'),
            guide: [{
              id: DOCK_TAB_ID,
              order: 40,
              title: () => t('view.todo'),
              description: () => t('guide.todo.description'),
              icon: TodoIcon,
            }],
          }), 'todo: right-sidebar tab type')
        })

        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: DOCK_TAB_ID,
          locale: NS,
        }, WorkspaceTodoPane))

        ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: DOCK_TAB_ID,
          locale: NS,
        }, WorkspaceTodoTitle))

        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'todo',
          order: -4,
          locale: NS,
          inject: () => ({
            isDockExpanded: () => isDockExpanded(ctx),
            toggleDock: () => toggleDockTab(ctx),
          }),
        }, TodoHeaderButton))

        ctx.effect(() => {
          if (typeof document === 'undefined') return () => {}
          const onVisibility = () => {
            if (document.visibilityState === 'visible') void refresh()
          }
          document.addEventListener('visibilitychange', onVisibility)
          return () => document.removeEventListener('visibilitychange', onVisibility)
        }, 'todo: visibility refresh')

        // Another DSH profile can change the shared store while this page is
        // open. Coming back to this window is the moment to pick that up.
        ctx.effect(() => {
          if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {}
          const onFocus = () => { void refresh() }
          window.addEventListener('focus', onFocus)
          return () => window.removeEventListener('focus', onFocus)
        }, 'todo: focus refresh')

        // A tool call can change the shared store while the page is open. Poll
        // only while visible and once a minute: the host rebuilds its session
        // activity at most once per `activityCacheMs`, so a faster client loop
        // would only add corpus listings. UI actions stay instant.
        ctx.effect(() => {
          const timer = setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
            void refresh()
          }, 60_000)
          return () => clearInterval(timer)
        }, 'todo: periodic refresh')

        void refresh()
      },
    }
  },
})
