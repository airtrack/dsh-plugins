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
        'card.open': 'Open the todos of {title}',
        'card.pendingAria': 'Unfinished: {count}',
        'card.total': 'Total {count}',
        'card.done': 'Done {count}',
        'card.sessions': 'Sessions {count}',
        'card.unfinished': 'unfinished',
        'card.live': 'Live',
        'card.unregistered': 'Not registered',
        'card.active': 'Active {when}',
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
        'detail.editingHint': 'Enter saves, Esc cancels',
        'detail.clearDoneConfirm': 'Confirm clear?',
        'detail.textRequired': 'Todo text cannot be empty',
        'detail.filters': 'Filter the list',
        'row.edit': 'Edit',
        'row.delete': 'Delete',
        'row.save': 'Save',
        'row.cancel': 'Cancel',
        'row.toggle': 'Toggle “{title}”',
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
        'card.open': '打开「{title}」的待办',
        'card.pendingAria': '未完成：{count}',
        'card.total': '共 {count} 条',
        'card.done': '已完成 {count}',
        'card.sessions': '{count} 个会话',
        'card.unfinished': '未完成',
        'card.live': '运行中',
        'card.unregistered': '未加入工作区',
        'card.active': '最近活跃 {when}',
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
        'detail.editingHint': '按 Enter 保存，Esc 取消',
        'detail.clearDoneConfirm': '确认清除？',
        'detail.textRequired': '待办内容不能为空',
        'detail.filters': '筛选待办',
        'row.edit': '编辑',
        'row.delete': '删除',
        'row.save': '保存',
        'row.cancel': '取消',
        'row.toggle': '切换「{title}」的完成状态',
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
    // -----------------------------------------------------------------------

    let shared = { state: null, error: null, loading: false, dockError: null, dockTick: 0 }
    const sharedListeners = new Set()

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
          publishState(value)
        } catch (error) {
          publish({ error: error instanceof Error ? error.message : String(error) })
        } finally {
          publish({ loading: false })
          inFlight = null
        }
      })()
      return inFlight
    }

    /** Apply one mutation; the response already carries the new full snapshot. */
    async function mutate(body) {
      try {
        const value = await api(body)
        publishState(value)
        return { ok: true }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        publish({ error: message })
        return { ok: false, message }
      }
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

    /** The card accent: one of four bands by unfinished count. */
    function accentFor(pending) {
      if (pending <= 0) return '#5b8dd6'
      if (pending <= 3) return '#dfa13a'
      if (pending <= 7) return '#e07a35'
      return '#d2453a'
    }

    /** Activity heat: 1 for a just-touched workspace, 0 at the 336-hour floor. */
    function heatFor(activeAt, now) {
      if (typeof activeAt !== 'number' || activeAt <= 0) return 0
      const hours = Math.max(0, (now - activeAt) / 3_600_000)
      if (hours <= 0) return 1
      const value = 1 - Math.log10(1 + hours) / Math.log10(1 + 336)
      return Math.min(1, Math.max(0, value))
    }

    /** Background/border tint: live sessions always read as most active. */
    function cardStyle(group, now) {
      const accent = accentFor(group.pending)
      const tint = group.live === true ? 26 : 6 + heatFor(group.activeAt, now) * 16
      return {
        '--tz-accent': accent,
        background: `color-mix(in srgb, ${accent} ${tint.toFixed(1)}%, var(--dsw-alias-bg-layer-1))`,
        borderColor: `color-mix(in srgb, ${accent} ${(tint + 18).toFixed(1)}%, var(--dsw-alias-bg-layer-1))`,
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

    /** Small line glyphs for row controls. */
    function Glyph({ name, size = 14 }) {
      const common = {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        'aria-hidden': true,
        style: { display: 'block', flex: 'none' },
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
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
      if (name === 'refresh') {
        return h('svg', common,
          h('path', { d: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3' }),
          h('path', { d: 'M19.8 4.8v4.4h-4.4' }))
      }
      if (name === 'check') {
        return h('svg', common, h('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }))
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

    function StateBlock({ loading = false, icon, title, hint, action, t }) {
      return h('div', { className: 'tz_state' },
        h('span', { className: 'tz_state_icon' },
          loading ? h(Spinner) : icon === 'error' ? h(Glyph, { name: 'refresh', size: 22 }) : h(TodoIcon, { size: 24 })),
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

    function WorkspaceCard({ group, now, t, onOpen }) {
      return h('button', {
        type: 'button',
        className: 'tz_card',
        style: cardStyle(group, now),
        title: group.path,
        'aria-label': `${t('card.open', { title: group.title })}, ${t('card.pendingAria', { count: group.pending })}`,
        onClick: onOpen,
      },
      h('span', { className: 'tz_card_top' },
        h('span', { className: 'tz_card_title' }, group.title),
        h('span', { className: 'tz_card_countwrap', 'aria-hidden': true },
          h('span', { className: 'tz_card_count' }, String(group.pending)),
          h('span', { className: 'tz_card_countlabel' }, t('card.unfinished')))),
      h('span', { className: 'tz_card_path' }, group.path),
      h('span', { className: 'tz_card_chips' },
        h('span', { className: 'tz_chip' }, t('card.total', { count: group.total })),
        h('span', { className: 'tz_chip' }, t('card.done', { count: group.done })),
        h('span', { className: 'tz_chip' }, t('card.sessions', { count: group.sessionCount })),
        group.live
          ? h('span', { className: 'tz_chip tz_chip_live' }, h('span', { className: 'tz_dot' }), t('card.live'))
          : null),
      h('span', { className: 'tz_card_foot' },
        h('span', { className: 'tz_card_time' }, t('card.active', { when: formatWhen(t, group.activeAt, now) })),
        group.registered ? null : h('span', { className: 'tz_chip tz_chip_muted' }, t('card.unregistered'))))
    }

    function TodoPanel({ t }) {
      const { state, error, loading } = useShared()
      const [selected, setSelected] = useState(null)
      useEffect(() => {
        void refresh()
      }, [])
      const now = state !== null && typeof state.now === 'number' ? state.now : Date.now()

      if (selected !== null) {
        const group = state !== null && state.groups !== undefined ? state.groups[selected] : undefined
        return h('div', { className: 'tz_page tz_page_detail' },
          h(WorkspaceDetail, {
            group: group === undefined ? emptyGroup(selected) : group,
            mutate,
            t,
            onBack: () => setSelected(null),
            docked: false,
            focusHeading: true,
          }))
      }

      const order = state !== null && Array.isArray(state.order) ? state.order : []
      const groups = state !== null && state.groups !== undefined ? state.groups : {}
      const firstLoad = state === null && loading

      return h('div', { className: 'tz_page' },
        h('header', { className: 'tz_head' },
          h('div', { className: 'tz_titles' },
            h('h1', { className: 'tz_h1' }, t('page.title')),
            h('p', { className: 'tz_sub' }, t('page.subtitle'))),
          h('div', { className: 'tz_actions' },
            h('button', {
              type: 'button',
              className: 'tz_btn tz_btn_ghost',
              onClick: () => { void refresh() },
              disabled: loading,
              title: t('page.refresh'),
            }, h(Glyph, { name: 'refresh' }), t('page.refresh')))),
        error !== null && state !== null
          ? h('div', { className: 'tz_banner' },
            h('span', null, error),
            h('button', { type: 'button', className: 'tz_btn', onClick: () => { void refresh() } }, t('page.retry')))
          : null,
        firstLoad
          ? h(StateBlock, { t, loading: true, title: t('page.loading') })
          : state === null
            ? h(StateBlock, { t, icon: 'error', title: t('page.error'), hint: error ?? undefined, action: { label: t('page.retry'), onClick: () => { void refresh() } } })
            : order.length === 0
              ? h(StateBlock, { t, title: t('page.empty') })
              : h('div', { className: 'tz_grid' },
                order.map(key => {
                  const group = groups[key]
                  if (group === undefined) return null
                  return h(WorkspaceCard, {
                    key,
                    group,
                    now,
                    t,
                    onOpen: () => setSelected(key),
                  })
                })))
    }

    // -----------------------------------------------------------------------
    // Detail view (page and docked pane share it)
    // -----------------------------------------------------------------------

    function WorkspaceDetail({ group, mutate, t, onBack, docked, focusHeading = false }) {
      const surface = docked === true ? 'dock' : 'page'
      const [filter, setFilter] = useSticky('filter', group.key, 'all')
      const [draft, setDraft] = useSticky('draft', group.key, '')
      // The row being edited belongs to one surface: the page and the dock can
      // show the same workspace, and a shared edit id would move focus between
      // them. Draft and filter stay shared, as the requested work state.
      const [editing, setEditing] = useSticky('editing', `${surface}:${group.key}`, null)
      const [editingText, setEditingText] = useSticky('editingText', `${surface}:${group.key}`, '')
      const [failure, setFailure] = useState(null)
      const [busy, setBusy] = useState(false)
      const [confirmClear, setConfirmClear] = useState(false)
      const busyRef = useRef(false)
      const headingRef = useRef(null)

      useEffect(() => {
        if (focusHeading === true && headingRef.current !== null) headingRef.current.focus()
      }, [focusHeading, group.key])

      useEffect(() => {
        if (!confirmClear) return undefined
        const timer = setTimeout(() => setConfirmClear(false), 4000)
        return () => clearTimeout(timer)
      }, [confirmClear])

      const counts = useMemo(() => ({
        all: group.total,
        pending: group.pending,
        done: group.done,
      }), [group.total, group.pending, group.done])

      const visible = useMemo(() => {
        if (filter === 'pending') return group.todos.filter(todo => !todo.done)
        if (filter === 'done') return group.todos.filter(todo => todo.done)
        return group.todos
      }, [group.todos, filter])

      const run = useCallback(async (body) => {
        if (busyRef.current) return { ok: false, skipped: true }
        busyRef.current = true
        setBusy(true)
        setFailure(null)
        let result
        try {
          result = await mutate(body)
        } catch (error) {
          result = { ok: false, message: error instanceof Error ? error.message : String(error) }
        } finally {
          busyRef.current = false
          setBusy(false)
        }
        if (result.ok !== true && typeof result.message === 'string' && result.message !== '') setFailure(result.message)
        return result
      }, [mutate])

      const submitAdd = useCallback(async () => {
        const text = draft.trim()
        if (text === '' || busyRef.current) return
        const result = await run({ op: 'add', key: group.key, text, title: group.title })
        if (result.ok === true) {
          setDraft('')
          // A new todo is unfinished: never leave it hidden behind the Done filter.
          if (filter === 'done') setFilter('pending')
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
        const result = await run({ op: 'update', key: group.key, id: todo.id, text })
        if (result.ok === true) setEditing(null)
      }, [editingText, group.key, run, setEditing, t])

      const clearDone = useCallback(async () => {
        if (group.done === 0 || busyRef.current) return
        if (!confirmClear) {
          setConfirmClear(true)
          return
        }
        setConfirmClear(false)
        await run({ op: 'clearDone', key: group.key })
      }, [confirmClear, group.done, group.key, run])

      const startEdit = useCallback((todo) => {
        setEditing(todo.id)
        setEditingText(todo.title)
      }, [setEditing, setEditingText])

      const emptyText = filter === 'pending'
        ? t('detail.empty.pending')
        : filter === 'done'
          ? t('detail.empty.done')
          : t('detail.empty.all')

      return h('section', { className: docked === true ? 'tz_detail tz_docked' : 'tz_detail', 'data-plugin': 'todo' },
        h('header', { className: 'tz_detail_head' },
          onBack === null || onBack === undefined
            ? null
            : h('button', {
              type: 'button',
              className: 'tz_iconbtn tz_back',
              title: t('detail.back'),
              'aria-label': t('detail.back'),
              onClick: onBack,
            }, h(Glyph, { name: 'back', size: 16 })),
          h('div', { className: 'tz_detail_titles' },
            h('h2', { ref: headingRef, tabIndex: -1, className: 'tz_detail_title' }, group.title),
            h('span', { className: 'tz_detail_path', title: group.path }, group.path)),
          h('div', { className: 'tz_detail_counts' },
            h('span', null, t('card.pendingAria', { count: group.pending })),
            h('span', null, t('card.sessions', { count: group.sessionCount })))),
        failure === null ? null : h('div', { className: 'tz_error', role: 'alert' }, failure),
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
          group.done > 0
            ? h('button', {
              type: 'button',
              className: confirmClear ? 'tz_btn tz_btn_ghost tz_confirm' : 'tz_btn tz_btn_ghost',
              onClick: () => { void clearDone() },
              disabled: busy,
            }, confirmClear ? t('detail.clearDoneConfirm') : t('detail.clearDone'))
            : null),
        h('div', { className: 'tz_addrow' },
          h('input', {
            className: 'tz_input',
            type: 'text',
            value: draft,
            placeholder: t('detail.addPlaceholder'),
            'aria-label': t('detail.addPlaceholder'),
            onChange: event => setDraft(event.target.value),
            onKeyDown: event => {
              if (event.key !== 'Enter' || event.repeat === true || isImeComposing(event)) return
              event.preventDefault()
              void submitAdd()
            },
          }),
          h('button', {
            type: 'button',
            className: 'tz_btn tz_btn_primary',
            onClick: () => { void submitAdd() },
            disabled: busy || draft.trim() === '',
          }, h(Glyph, { name: 'plus' }), t('detail.add'))),
        visible.length === 0
          ? h('div', { className: 'tz_empty' }, emptyText)
          : h('ul', { className: 'tz_list' },
            visible.map(todo => h(TodoRow, {
              key: todo.id,
              todo,
              t,
              busy,
              editing: editing === todo.id,
              editingText,
              onEditingText: setEditingText,
              onStartEdit: startEdit,
              onCommitEdit: commitEdit,
              onCancelEdit: () => setEditing(null),
              onToggle: next => { void run({ op: 'toggle', key: group.key, id: todo.id, done: next }) },
              onRemove: () => { void run({ op: 'remove', key: group.key, id: todo.id }) },
            }))))
    }

    function TodoRow({ todo, t, busy, editing, editingText, onEditingText, onStartEdit, onCommitEdit, onCancelEdit, onToggle, onRemove }) {
      if (editing) {
        return h('li', { className: 'tz_row tz_row_editing' },
          h('div', { className: 'tz_edit' },
            h('input', {
              className: 'tz_input',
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
              className: 'tz_iconbtn',
              title: t('row.save'),
              'aria-label': t('row.save'),
              onClick: () => { void onCommitEdit(todo) },
              disabled: busy,
            }, h(Glyph, { name: 'check' })),
            h('button', {
              type: 'button',
              className: 'tz_iconbtn',
              title: t('row.cancel'),
              'aria-label': t('row.cancel'),
              onClick: onCancelEdit,
            }, h(Glyph, { name: 'close' }))))
      }
      return h('li', { className: todo.done ? 'tz_row tz_row_done' : 'tz_row' },
        h('input', {
          className: 'tz_check',
          type: 'checkbox',
          checked: todo.done,
          disabled: busy,
          'aria-label': t('row.toggle', { title: todo.title }),
          onChange: event => onToggle(event.target.checked),
        }),
        h('span', {
          className: 'tz_row_text',
          title: todo.title,
          onDoubleClick: () => onStartEdit(todo),
        }, todo.title),
        h('div', { className: 'tz_row_actions' },
          h('button', {
            type: 'button',
            className: 'tz_iconbtn',
            title: t('row.edit'),
            'aria-label': t('row.edit'),
            onClick: () => onStartEdit(todo),
            disabled: busy,
          }, h(Glyph, { name: 'pencil' })),
          h('button', {
            type: 'button',
            className: 'tz_iconbtn',
            title: t('row.delete'),
            'aria-label': t('row.delete'),
            onClick: onRemove,
            disabled: busy,
          }, h(Glyph, { name: 'trash' }))))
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

      if (typeof cwd !== 'string' || cwd === '') {
        return h('div', { className: 'tz_pane' },
          h('div', { className: 'tz_empty' }, t('dock.noWorkspace')))
      }
      if (state === null) {
        return h('div', { className: 'tz_pane' },
          error !== null
            ? h(StateBlock, {
              t,
              icon: 'error',
              title: t('page.error'),
              hint: error,
              action: { label: t('page.retry'), onClick: () => { void refresh() } },
            })
            : h('div', { className: 'tz_empty' }, loading ? t('page.loading') : t('page.empty')))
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
              className: 'tz_btn tz_btn_ghost',
              onClick: () => { void refresh() },
            }, t('page.retry')))
          : null,
        h(WorkspaceDetail, {
          group,
          mutate,
          t,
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
    // Styles. Only theme tokens for surfaces and text; the four documented
    // accent hues are the sole literal colors.
    // -----------------------------------------------------------------------

    const CSS = `
.tz_page { display: flex; flex-direction: column; gap: 14px; height: 100%; min-height: 0; overflow: auto; box-sizing: border-box; padding: 24px 28px 40px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 13px; }
.tz_page_detail { padding: 0; overflow: hidden; }
.tz_head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.tz_titles { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.tz_h1 { margin: 0; font-size: 20px; line-height: 26px; font-weight: 600; letter-spacing: -0.01em; }
.tz_sub { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 18px; }
.tz_actions { display: flex; align-items: center; gap: 8px; }
.tz_btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap; }
.tz_btn:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, var(--dsw-alias-bg-layer-1)); }
.tz_btn:disabled { cursor: default; color: var(--dsw-alias-label-secondary); opacity: 0.6; }
.tz_btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.tz_btn_ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); }
.tz_btn_ghost:hover { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }
.tz_btn_primary { border-color: transparent; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); }
.tz_btn_primary:hover { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 88%, var(--dsw-alias-label-primary)); }
.tz_btn_primary:disabled { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.tz_badge { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 15px; height: 15px; padding: 0 4px; border-radius: 999px; background: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-bg-base); font-size: 10px; font-weight: 600; line-height: 15px; font-variant-numeric: tabular-nums; }
.tz_nav { position: relative; display: inline-flex; align-items: center; justify-content: center; }
.tz_nav .tz_badge { position: absolute; top: -5px; right: -9px; }
.tz_grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(228px, 1fr)); gap: 14px; }
.tz_card { position: relative; display: flex; flex-direction: column; gap: 7px; min-width: 0; padding: 14px 14px 12px 18px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; text-align: left; cursor: pointer; overflow: hidden; transition: transform 140ms ease, box-shadow 140ms ease, border-color 140ms ease; }
.tz_card::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--tz-accent, var(--dsw-alias-brand-primary)); }
.tz_card:hover { transform: translateY(-1px); box-shadow: 0 8px 20px -10px color-mix(in srgb, var(--dsw-alias-label-primary) 32%, transparent); }
.tz_card:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.tz_card_top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.tz_card_title { min-width: 0; font-size: 14px; font-weight: 600; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tz_card_countwrap { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 1px; }
.tz_card_count { font-size: 28px; line-height: 24px; font-weight: 650; color: var(--tz-accent, var(--dsw-alias-label-primary)); font-variant-numeric: tabular-nums; }
.tz_card_countlabel { font-size: 10px; line-height: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.tz_card_path { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tz_card_chips { display: flex; flex-wrap: wrap; gap: 6px; }
.tz_chip { display: inline-flex; align-items: center; gap: 5px; padding: 1px 7px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; white-space: nowrap; }
.tz_chip_live { color: var(--dsw-alias-label-secondary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, var(--dsw-alias-border-l1)); }
.tz_chip_muted { border-color: transparent; padding-inline: 0; }
.tz_dot { width: 6px; height: 6px; border-radius: 999px; background: var(--dsw-alias-state-success-primary); }
.tz_card_foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; }
.tz_card_time { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary); }
.tz_state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; flex: 1; padding: 60px 20px; color: var(--dsw-alias-label-secondary); font-size: 13px; text-align: center; }
.tz_state_icon { display: inline-flex; color: var(--dsw-alias-label-secondary); }
.tz_state_title { color: var(--dsw-alias-label-primary); font-size: 13.5px; }
.tz_state_hint { max-width: 460px; font-size: 12px; line-height: 18px; }
.tz_spinner { width: 16px; height: 16px; border-radius: 999px; border: 2px solid color-mix(in srgb, var(--dsw-alias-label-primary) 20%, transparent); border-top-color: var(--dsw-alias-brand-primary); animation: tz-spin 800ms linear infinite; }
@keyframes tz-spin { to { transform: rotate(360deg); } }
.tz_banner_compact { padding: 6px 8px; font-size: 11.5px; }
.tz_banner { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l1)); border-radius: 9px; color: var(--dsw-alias-state-error-primary); font-size: 12px; }
.tz_detail { display: flex; flex-direction: column; gap: 12px; height: 100%; min-height: 0; overflow: auto; box-sizing: border-box; padding: 22px 26px 36px; color: var(--dsw-alias-label-primary); }
.tz_detail_head { display: flex; align-items: flex-start; gap: 10px; }
.tz_detail_titles { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.tz_detail_title { margin: 0; font-size: 16px; line-height: 22px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tz_detail_title:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 4px; }
.tz_detail_path { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tz_detail_counts { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 16px; font-variant-numeric: tabular-nums; }
.tz_toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tz_seg { display: inline-flex; padding: 2px; gap: 2px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); }
.tz_seg_btn { display: inline-flex; align-items: center; gap: 6px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 24px; padding: 0 10px; border-radius: 7px; cursor: pointer; white-space: nowrap; }
.tz_seg_btn:hover { color: var(--dsw-alias-label-primary); }
.tz_seg_btn[data-active='true'] { background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent); color: var(--dsw-alias-label-primary); font-weight: 500; }
.tz_seg_btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.tz_seg_count { font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.tz_addrow { display: flex; gap: 8px; align-items: center; }
.tz_input { flex: 1; min-width: 0; height: 32px; box-sizing: border-box; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; }
.tz_input::placeholder { color: var(--dsw-alias-label-secondary); }
.tz_input:focus { outline: none; border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); }
.tz_list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.tz_row { display: flex; align-items: center; gap: 9px; padding: 7px 4px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.tz_row:last-child { border-bottom: 0; }
.tz_check { flex: none; width: 15px; height: 15px; margin: 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
.tz_row_text { flex: 1; min-width: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); word-break: break-word; }
.tz_row_done .tz_row_text { color: var(--dsw-alias-label-secondary); text-decoration: line-through; }
.tz_row_actions { display: flex; gap: 2px; opacity: 0; transition: opacity 120ms ease; }
.tz_row:hover .tz_row_actions, .tz_row:focus-within .tz_row_actions { opacity: 1; }
.tz_row_editing { padding-block: 4px; }
.tz_edit { flex: 1; display: flex; gap: 6px; align-items: center; min-width: 0; }
.tz_iconbtn { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.tz_iconbtn:hover { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.tz_iconbtn:disabled { opacity: 0.5; cursor: default; }
.tz_iconbtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.tz_back { width: 28px; height: 28px; margin-top: 1px; }
.tz_empty { padding: 22px 8px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 19px; }
.tz_error { color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.tz_confirm { color: var(--dsw-alias-state-error-primary); }
.tz_sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.tz_pane { height: 100%; min-height: 0; display: flex; flex-direction: column; }
.tz_docked { background: transparent; padding: 10px 12px 24px; gap: 10px; }
.tz_docked .tz_detail_head { flex-wrap: wrap; }
.tz_docked .tz_detail_counts { flex-direction: row; align-items: center; gap: 8px; }
.tz_docked .tz_detail_title { font-size: 14px; }
.tz_docked .tz_row_actions { opacity: 1; }
.tz_docked .tz_addrow { flex-wrap: wrap; }
.tz_docked .tz_addrow .tz_input { flex-basis: 100%; }
.tz_tab_title { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
.tz_tab_title_text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tz_tab_count { display: inline-flex; align-items: center; justify-content: center; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); color: var(--dsw-alias-brand-primary); font-size: 10px; font-weight: 600; line-height: 16px; font-variant-numeric: tabular-nums; }
.tz_header { position: relative; display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 8px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }
.tz_header:hover { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.tz_header[aria-pressed='true'] { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.tz_header:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.tz_header_icon { position: relative; display: inline-flex; }
.tz_header_icon.tz_has_badge { margin-right: 5px; }
.tz_header_icon .tz_badge { position: absolute; top: -6px; right: -9px; }
@media (hover: none) {
  .tz_row_actions { opacity: 1; }
}
@media (max-width: 900px) {
  .tz_header_label { display: none; }
  .tz_header { padding: 0 6px; }
  .tz_page { padding: 16px 16px 32px; }
  .tz_detail { padding: 14px 14px 28px; }
  .tz_grid { gap: 10px; }
}
@media (prefers-reduced-motion: reduce) {
  .tz_card { transition: none; }
  .tz_card:hover { transform: none; }
  .tz_spinner { animation: none; }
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
