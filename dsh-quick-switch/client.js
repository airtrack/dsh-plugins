window.__ModuleLoader__.load({
  id: '@local/dsh-quick-switch',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const {
      useCallback,
      useEffect,
      useLayoutEffect,
      useMemo,
      useRef,
      useState,
      useSyncExternalStore,
    } = React

    let Primitives = {}
    try {
      Primitives = require('@deepseek-ai/dsh-client-ui-primitives') ?? {}
    } catch {
      // Optional in headless unit test harnesses that omit ui-primitives.
    }

    const PLUGIN_NAME = 'quick-switch'
    const NS = 'quickSwitch'
    const COMMAND_ID = 'quickSwitch.open'
    const OVERLAY_ID = 'quick-switch.palette'
    const MODAL_SCOPE = 'quick-switch'
    const MRU_STORAGE_KEY = 'dsh.quickSwitch.mru.v1'
    const MRU_MAX_ENTRIES = 120
    const DEFAULT_WORKSPACE_DIRECTORY = 'default-workspace'
    const UNGROUPED_KEY = ''
    const MAX_QUERY_LENGTH = 300
    const PAGE_JUMP = 8
    const MAX_REVEAL_FRAMES = 14
    const MAX_OVERFLOW_CLICKS = 10

    const DICT = {
      en: {
        'command.label': 'Quick switch session',
        'dialog.title': 'Quick switch session',
        'search.placeholder': 'Search sessions by title, workspace, path, or ID…',
        'search.aria': 'Search sessions',
        'search.clear': 'Clear search',
        'section.recent': 'Recent sessions',
        'section.matches': 'Matching sessions',
        'session.untitled': 'Untitled',
        'badge.current': 'Current',
        'badge.pinned': 'Pinned',
        'workspace.defaultName': 'Default workspace',
        'workspace.ungrouped': 'Ungrouped',
        'status.approval': 'Approval',
        'status.planReview': 'Plan review',
        'status.answer': 'Answer',
        'status.running': 'Running',
        'status.unread': 'Unread',
        'status.failed': 'Failed',
        'empty.none': 'No sessions yet',
        'empty.noMatches': 'No matching sessions',
        'footer.navigate': 'Navigate',
        'footer.open': 'Open',
        'footer.close': 'Close',
        'time.now': 'now',
        'time.m': '{n}m',
        'time.h': '{n}h',
        'time.d': '{n}d',
        'time.mo': '{n}mo',
        'time.y': '{n}y',
      },
      zh: {
        'command.label': '快速切换会话',
        'dialog.title': '快速切换会话',
        'search.placeholder': '搜索会话标题、工作区、路径或 ID…',
        'search.aria': '搜索会话',
        'search.clear': '清除搜索',
        'section.recent': '最近会话',
        'section.matches': '匹配会话',
        'session.untitled': '未命名',
        'badge.current': '当前',
        'badge.pinned': '已置顶',
        'workspace.defaultName': '默认工作区',
        'workspace.ungrouped': '未分组',
        'status.approval': '待审批',
        'status.planReview': '待审计划',
        'status.answer': '待回答',
        'status.running': '进行中',
        'status.unread': '未读',
        'status.failed': '失败',
        'empty.none': '暂无可切换的会话',
        'empty.noMatches': '没有匹配的会话',
        'footer.navigate': '选择',
        'footer.open': '切换',
        'footer.close': '关闭',
        'time.now': '刚刚',
        'time.m': '{n}分钟',
        'time.h': '{n}小时',
        'time.d': '{n}天',
        'time.mo': '{n}月',
        'time.y': '{n}年',
      },
    }

    const EMPTY_SESSIONS = Object.freeze({ ids: [], byId: {}, projectionsBySession: {}, phase: 'loading' })
    const EMPTY_WORKSPACES = Object.freeze({
      items: [],
      pinnedSessionIds: [],
      archivedSessionIds: [],
      phase: 'loading',
    })
    const EMPTY_STATUS_MAP = new Map()
    const EMPTY_PANEL_INFO = Object.freeze({ activePanelId: null })
    const EMPTY_CATALOG = Object.freeze([])
    const EMPTY_MRU = Object.freeze({})
    const CLOSED_PALETTE = Object.freeze({ open: false, openSeq: 0 })
    const NOOP_SUBSCRIBE = () => () => {}

    function useObservable(source, fallback) {
      const subscribe = useCallback(
        listener => (source && typeof source.subscribe === 'function' ? source.subscribe(listener) : () => {}),
        [source],
      )
      const getSnapshot = useCallback(
        () => (source && typeof source.getSnapshot === 'function' ? source.getSnapshot() : fallback),
        [source, fallback],
      )
      return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    }

    function createOptionalServiceObservable(ctx, serviceName, selectSource, fallback) {
      let current = fallback
      const listeners = new Set()
      const notify = () => {
        for (const listener of [...listeners]) {
          try {
            listener()
          } catch (error) {
            console.warn('[quick-switch] store listener error:', error)
          }
        }
      }

      const attach = (scope, source) => {
        if (!source || typeof source.subscribe !== 'function' || typeof source.getSnapshot !== 'function') {
          return
        }
        const sync = () => {
          const next = source.getSnapshot()
          if (!Object.is(next, current)) {
            current = next
            notify()
          }
        }
        const install = () => {
          const off = source.subscribe(sync)
          sync()
          return () => {
            off()
            if (!Object.is(current, fallback)) {
              current = fallback
              notify()
            }
          }
        }
        if (scope && typeof scope.effect === 'function') {
          scope.effect(install, `quick-switch: observe ${serviceName}`)
        } else {
          ctx.effect(install, `quick-switch: observe ${serviceName}`)
        }
      }

      if (typeof ctx.inject === 'function') {
        ctx.inject([serviceName], (scope) => {
          attach(scope, selectSource(scope))
        })
      } else {
        attach(ctx, selectSource(ctx))
      }

      return {
        getSnapshot() {
          return current
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
      }
    }

    // -----------------------------------------------------------------------
    // Tiny observable store (zero dependency on dsh-client-store internals)
    // -----------------------------------------------------------------------
    function createObservableStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot() {
          return value
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        set(next) {
          const resolved = typeof next === 'function' ? next(value) : next
          if (Object.is(resolved, value)) return
          value = resolved
          for (const listener of [...listeners]) {
            try {
              listener()
            } catch (error) {
              console.warn('[quick-switch] store listener error:', error)
            }
          }
        },
      }
    }

    // -----------------------------------------------------------------------
    // Localization helper
    // -----------------------------------------------------------------------
    function uiLanguage() {
      try {
        if (typeof document !== 'undefined' && document.documentElement.lang) {
          return document.documentElement.lang
        }
        if (typeof navigator !== 'undefined' && navigator.language) {
          return navigator.language
        }
      } catch {
        // Ignore environment read failures.
      }
      return 'en'
    }

    function fallbackTranslate(key, params) {
      const lang = uiLanguage().toLowerCase()
      const table = lang.startsWith('zh') ? DICT.zh : DICT.en
      let text = table[key] ?? DICT.en[key] ?? key
      if (params && typeof params === 'object') {
        for (const [k, v] of Object.entries(params)) {
          text = text.replaceAll(`{${k}}`, String(v))
        }
      }
      return text
    }

    // -----------------------------------------------------------------------
    // Path & session metadata helpers (mirroring ui-workspace conventions)
    // -----------------------------------------------------------------------
    function normalizeFolderPath(rawPath) {
      if (typeof rawPath !== 'string' || rawPath === '') return ''
      const isWindows = /^[A-Za-z]:[/\\]/.test(rawPath) || rawPath.startsWith('\\\\')
      return (isWindows ? rawPath.replaceAll('\\', '/') : rawPath).replace(/\/+$/, '')
    }

    function pathBasename(rawPath) {
      const normalized = normalizeFolderPath(rawPath)
      if (normalized === '') return ''
      const idx = normalized.lastIndexOf('/')
      return idx === -1 ? normalized : normalized.slice(idx + 1)
    }

    function abbreviateHomePath(rawPath, home) {
      if (typeof rawPath !== 'string' || rawPath === '') return ''
      if (typeof home !== 'string' || home === '' || !home.startsWith('/')) return rawPath
      const cleanHome = home.replace(/\/+$/, '')
      if (cleanHome === '') return rawPath
      if (rawPath === cleanHome) return '~'
      if (rawPath.startsWith(`${cleanHome}/`)) return `~${rawPath.slice(cleanHome.length)}`
      return rawPath
    }

    function plainTitle(title) {
      if (typeof title !== 'string') return ''
      return title.replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+)/u, '').trim()
    }

    function currentRowSessionId(list) {
      if (!list || !list.byId) return undefined
      const values = Object.values(list.byId)
      let session = values.find(row => row && (row.retainedBy?.mainView ?? 0) > 0)
      const seen = new Set()
      while (
        session
        && (session.origin === 'subagent' || session.origin === 'side')
        && session.parentId !== undefined
        && !seen.has(session.id)
      ) {
        seen.add(session.id)
        const parent = list.byId[session.parentId]
        if (parent === undefined) break
        session = parent
      }
      return session?.id
    }

    function listedWorkingDirectory(list, sessionId, summary) {
      const projected = list?.projectionsBySession?.[sessionId]?.values?.workingDirectory
      if (typeof projected === 'string' && projected !== '') return projected
      if (typeof summary?.cwd === 'string' && summary.cwd !== '') return summary.cwd
      return ''
    }

    function owningParentFolder(targetPath, parentPaths) {
      const child = normalizeFolderPath(targetPath)
      if (child === '') return undefined
      let owner
      let bestLen = -1
      for (const candidate of parentPaths) {
        const root = normalizeFolderPath(candidate)
        if (root.length > bestLen && child !== root && child.startsWith(`${root}/`)) {
          owner = candidate
          bestLen = root.length
        }
      }
      return owner
    }

    function workspaceAncestorChain(workspaces, sessionId) {
      const items = Array.isArray(workspaces?.items) ? workspaces.items : []
      const owner = items.find(w => Array.isArray(w.sessionIds) && w.sessionIds.includes(sessionId))
      if (!owner) return [UNGROUPED_KEY]

      const byPath = new Map()
      const paths = []
      for (const ws of items) {
        if (typeof ws.path === 'string' && ws.path !== '') {
          byPath.set(ws.path, ws.workspaceId)
          paths.push(ws.path)
        }
      }

      const chain = [owner.workspaceId]
      const seen = new Set(chain)
      let currentPath = owner.path
      while (typeof currentPath === 'string' && currentPath !== '') {
        const parentPath = owningParentFolder(currentPath, paths)
        if (parentPath === undefined) break
        const parentId = byPath.get(parentPath)
        if (parentId === undefined || seen.has(parentId)) break
        seen.add(parentId)
        chain.unshift(parentId)
        currentPath = parentPath
      }
      return chain
    }

    function runningChildCount(list, parentId, statuses) {
      const catalog = list?.projectionsBySession?.[parentId]?.values?.subagentCatalog
      if (!Array.isArray(catalog)) return 0
      let count = 0
      for (const child of catalog) {
        const running = statuses?.get?.(child.id)?.running ?? list?.byId?.[child.id]?.running
        if (running === true) count += 1
      }
      return count
    }

    function formatRelativeTime(updatedAt, now, t) {
      if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) return ''
      if (typeof Primitives.relativeTime === 'function') {
        const { unit, n } = Primitives.relativeTime(updatedAt, now)
        if (unit === 'now') return t('time.now')
        const map = { min: 'time.m', m: 'time.m', h: 'time.h', d: 'time.d', mo: 'time.mo', y: 'time.y' }
        const key = map[unit]
        if (key) return t(key, { n })
      }
      const diffSec = Math.max(0, Math.floor((now - updatedAt) / 1000))
      if (diffSec < 60) return t('time.now')
      const diffMin = Math.floor(diffSec / 60)
      if (diffMin < 60) return t('time.m', { n: diffMin })
      const diffHour = Math.floor(diffMin / 60)
      if (diffHour < 24) return t('time.h', { n: diffHour })
      const diffDay = Math.floor(diffHour / 24)
      if (diffDay < 30) return t('time.d', { n: diffDay })
      const diffMonth = Math.floor(diffDay / 30)
      if (diffMonth < 12) return t('time.mo', { n: diffMonth })
      return t('time.y', { n: Math.floor(diffDay / 365) })
    }

    // -----------------------------------------------------------------------
    // MRU visit tracking (in-memory + localStorage persistence)
    // -----------------------------------------------------------------------
    function loadPersistedMru() {
      try {
        if (typeof localStorage === 'undefined') return {}
        const raw = localStorage.getItem(MRU_STORAGE_KEY)
        if (!raw) return {}
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
        const clean = {}
        for (const [id, ts] of Object.entries(parsed)) {
          if (typeof id === 'string' && typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
            clean[id] = ts
          }
        }
        return clean
      } catch {
        return {}
      }
    }

    function savePersistedMru(record) {
      try {
        if (typeof localStorage === 'undefined') return
        const entries = Object.entries(record)
          .sort((a, b) => b[1] - a[1])
          .slice(0, MRU_MAX_ENTRIES)
        localStorage.setItem(MRU_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
      } catch {
        // Storage may be unavailable or full; keep in-memory MRU working.
      }
    }

    function createMruTracker() {
      const store = createObservableStore(loadPersistedMru())
      let lastSeenId
      let lastTimestamp = 0

      function record(sessionId, timestamp) {
        if (typeof sessionId !== 'string' || sessionId === '') return
        const now = typeof timestamp === 'number' ? timestamp : Date.now()
        const ts = now > lastTimestamp ? now : lastTimestamp + 1
        lastTimestamp = ts
        lastSeenId = sessionId
        const current = store.getSnapshot()
        const next = { ...current, [sessionId]: ts }
        const keys = Object.keys(next)
        if (keys.length > MRU_MAX_ENTRIES) {
          const trimmed = Object.entries(next)
            .sort((a, b) => b[1] - a[1])
            .slice(0, MRU_MAX_ENTRIES)
          const compact = Object.fromEntries(trimmed)
          store.set(compact)
          savePersistedMru(compact)
          return
        }
        store.set(next)
        savePersistedMru(next)
      }

      function observeList(list) {
        const currentId = currentRowSessionId(list)
        if (!currentId || currentId === lastSeenId) return
        const summary = list?.byId?.[currentId]
        if (!summary || summary.blank) return
        record(currentId)
      }

      return { store, record, observeList }
    }

    // -----------------------------------------------------------------------
    // Instant client-side fuzzy & substring search with exact highlight spans
    // -----------------------------------------------------------------------
    const WORD_CHAR_RE = /[\p{L}\p{N}]/u
    const UPPER_RE = /\p{Lu}/u
    const LOWER_RE = /\p{Ll}/u
    const UNSPACED_RE = /[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{scx=Hang}]/u
    const DIACRITIC_RE = /[\u0300-\u036f]/gu
    const STROKED = {
      'ø': 'o', 'Ø': 'O', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D',
      'ð': 'd', 'Ð': 'D', 'ı': 'i', 'ħ': 'h', 'Ħ': 'H', 'ŧ': 't', 'Ŧ': 'T',
    }

    function foldChar(char) {
      if (char.length === 1) {
        const code = char.charCodeAt(0)
        if (code >= 0x41 && code <= 0x5a) return String.fromCharCode(code + 32)
        if (code >= 0x20 && code <= 0x7e) return char
      }
      const mapped = STROKED[char] ?? char
      return mapped.normalize('NFKD').replace(DIACRITIC_RE, '').normalize('NFKC').toLowerCase()
    }

    function foldQuery(raw) {
      let out = ''
      for (const ch of raw) out += foldChar(ch)
      return out
    }

    /**
     * Prepare a string for case/width/diacritic-insensitive matching while
     * mapping every folded code unit back to its `[start, end)` span in the
     * original UTF-16 string so `<mark>` highlights stay aligned.
     */
    function prepareField(text) {
      if (typeof text !== 'string' || text === '') {
        return { raw: '', folded: '', starts: [], ends: [], wordStart: [] }
      }
      let folded = ''
      const starts = []
      const ends = []
      const wordStart = []
      let offset = 0
      let prevChar = ''
      for (const ch of text) {
        const len = ch.length
        const isStart = offset === 0
          || !WORD_CHAR_RE.test(prevChar)
          || UNSPACED_RE.test(ch)
          || (UPPER_RE.test(ch) && LOWER_RE.test(prevChar))
        const piece = foldChar(ch)
        for (let i = 0; i < piece.length; i += 1) {
          folded += piece[i]
          starts.push(offset)
          ends.push(offset + len)
          wordStart.push(i === 0 ? isStart : false)
        }
        prevChar = ch
        offset += len
      }
      return { raw: text, folded, starts, ends, wordStart }
    }

    function mergeRanges(ranges) {
      if (!ranges || ranges.length === 0) return []
      const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1])
      const merged = [sorted[0].slice()]
      for (let i = 1; i < sorted.length; i += 1) {
        const last = merged[merged.length - 1]
        const cur = sorted[i]
        if (cur[0] <= last[1]) {
          if (cur[1] > last[1]) last[1] = cur[1]
        } else {
          merged.push(cur.slice())
        }
      }
      return merged
    }

    function spanFromFolded(field, fStart, fEnd) {
      if (fStart >= fEnd || fStart < 0 || fEnd > field.starts.length) return []
      return [[field.starts[fStart], field.ends[fEnd - 1]]]
    }

    /**
     * Find the highest-scoring fuzzy subsequence alignment of `term` inside
     * `field` (favoring word starts, consecutive runs, and earlier positions).
     */
    function matchFuzzySubsequence(field, term) {
      const hay = field.folded
      const tLen = term.length
      if (tLen === 0 || tLen > hay.length) return null

      // Quick in-order check before trying candidate alignments.
      let probe = 0
      for (let i = 0; i < tLen; i += 1) {
        const at = hay.indexOf(term[i], probe)
        if (at === -1) return null
        probe = at + 1
      }

      const firstChar = term[0]
      let best = null

      // Try starting from each word-boundary occurrence of the first character,
      // plus the earliest occurrence overall as a fallback for non-spaced/CJK text.
      const candidateStarts = []
      const seenStarts = new Set()
      for (let i = hay.indexOf(firstChar); i !== -1 && candidateStarts.length < 12; i = hay.indexOf(firstChar, i + 1)) {
        if (field.wordStart[i] || candidateStarts.length === 0) {
          if (!seenStarts.has(i)) {
            seenStarts.add(i)
            candidateStarts.push(i)
          }
        }
      }

      for (const startPos of candidateStarts) {
        const matchedIndices = [startPos]
        let cursor = startPos + 1
        let score = field.wordStart[startPos] ? 18 : 6
        let ok = true

        for (let ti = 1; ti < tLen; ti += 1) {
          const ch = term[ti]
          // Prefer consecutive hit, then word-start hit, then earliest hit.
          let picked = -1
          if (cursor < hay.length && hay[cursor] === ch) {
            picked = cursor
            score += 14
          } else {
            let earliest = -1
            let wordHit = -1
            for (let scan = hay.indexOf(ch, cursor); scan !== -1; scan = hay.indexOf(ch, scan + 1)) {
              if (earliest === -1) earliest = scan
              if (field.wordStart[scan]) {
                wordHit = scan
                break
              }
            }
            if (wordHit !== -1 && (wordHit - earliest <= 24)) {
              picked = wordHit
              score += 10
            } else if (earliest !== -1) {
              picked = earliest
              score += 2
            } else {
              ok = false
              break
            }
          }
          const gap = picked - cursor
          if (gap > 0) score -= Math.min(gap, 12) * 0.4
          matchedIndices.push(picked)
          cursor = picked + 1
        }

        if (!ok) continue
        const span = matchedIndices[matchedIndices.length - 1] - matchedIndices[0] + 1
        const density = tLen / Math.max(span, 1)
        const total = score + density * 25 - startPos * 0.15
        if (best === null || total > best.bonus) {
          best = { bonus: total, indices: matchedIndices }
        }
      }

      if (best === null) return null
      const ranges = best.indices.map(idx => [field.starts[idx], field.ends[idx]])
      return {
        bonus: Math.max(0, Math.min(80, best.bonus)),
        ranges: mergeRanges(ranges),
      }
    }

    function matchTermInField(field, term, weights) {
      if (!field || field.folded === '' || term === '') return null
      const idx = field.folded.indexOf(term)
      if (idx === 0) {
        return { score: weights.prefix, ranges: spanFromFolded(field, 0, term.length) }
      }
      if (idx > 0) {
        // Check if any occurrence starts at a word boundary.
        let boundaryIdx = -1
        for (let at = idx; at !== -1; at = field.folded.indexOf(term, at + 1)) {
          if (field.wordStart[at]) {
            boundaryIdx = at
            break
          }
        }
        if (boundaryIdx !== -1) {
          return {
            score: weights.word - Math.min(boundaryIdx, 60) * 0.25,
            ranges: spanFromFolded(field, boundaryIdx, boundaryIdx + term.length),
          }
        }
        return {
          score: weights.substring - Math.min(idx, 60) * 0.25,
          ranges: spanFromFolded(field, idx, idx + term.length),
        }
      }
      if (weights.fuzzy !== undefined) {
        const fuzzy = matchFuzzySubsequence(field, term)
        if (fuzzy !== null) {
          return { score: weights.fuzzy + fuzzy.bonus, ranges: fuzzy.ranges }
        }
      }
      return null
    }

    const TITLE_WEIGHTS = { prefix: 1000, word: 860, substring: 760, fuzzy: 500 }
    const WORKSPACE_WEIGHTS = { prefix: 460, word: 400, substring: 350, fuzzy: 240 }
    const PATH_WEIGHTS = { prefix: 230, word: 210, substring: 190, fuzzy: 120 }
    const ID_WEIGHTS = { prefix: 140, word: 130, substring: 120 }

    function buildSessionItems(list, workspaces, statuses, mruMap, home, t) {
      if (!list || !Array.isArray(list.ids) || !list.byId) return []
      const archived = new Set(workspaces?.archivedSessionIds ?? [])
      const pinned = new Set(workspaces?.pinnedSessionIds ?? [])
      const workspaceItems = Array.isArray(workspaces?.items) ? workspaces.items : []
      const defaultWorkspaceName = t('workspace.defaultName')
      const ungroupedName = t('workspace.ungrouped')
      const currentId = currentRowSessionId(list)

      const workspaceBySession = new Map()
      for (const ws of workspaceItems) {
        if (!Array.isArray(ws.sessionIds)) continue
        const label = ws.title === DEFAULT_WORKSPACE_DIRECTORY ? defaultWorkspaceName : (ws.title || pathBasename(ws.path))
        for (const sid of ws.sessionIds) {
          if (!workspaceBySession.has(sid)) {
            workspaceBySession.set(sid, { workspaceId: ws.workspaceId, label, path: ws.path })
          }
        }
      }

      const rows = []
      for (const id of list.ids) {
        const summary = list.byId[id]
        if (!summary) continue
        if (summary.origin === 'subagent' || summary.origin === 'side') continue
        if (summary.blank) continue
        if (archived.has(id)) continue

        const title = plainTitle(summary.title)
        const ws = workspaceBySession.get(id)
        const cwd = listedWorkingDirectory(list, id, summary) || ws?.path || ''
        const displayPath = abbreviateHomePath(cwd, home)
        const workspaceLabel = ws?.label || (cwd ? pathBasename(cwd) : ungroupedName) || ungroupedName
        const status = statuses?.get?.(id)
        const pendingKind = status?.pendingInteraction?.kind
        const pendingInteraction = (pendingKind === 'approval' || pendingKind === 'plan-review' || pendingKind === 'question')
          ? pendingKind
          : undefined
        const running = status?.running ?? summary.running === true
        const runningSubagentCount = runningChildCount(list, id, statuses)
        const completed = status?.completionUnread === true
        const failed = status?.completionFailed === true
        const updatedAt = typeof summary.updatedAt === 'number' && Number.isFinite(summary.updatedAt) ? summary.updatedAt : 0
        const mruAt = typeof mruMap?.[id] === 'number' ? mruMap[id] : 0
        const recency = Math.max(mruAt, updatedAt)

        rows.push({
          id,
          title,
          workspaceId: ws?.workspaceId,
          workspaceLabel,
          cwd,
          displayPath,
          pinned: pinned.has(id),
          current: id === currentId,
          running,
          runningSubagentCount,
          pendingInteraction,
          completed,
          failed,
          updatedAt,
          mruAt,
          recency,
          _fields: {
            title: prepareField(title),
            workspace: prepareField(workspaceLabel),
            path: prepareField(displayPath || cwd),
            id: prepareField(id),
          },
        })
      }

      rows.sort((a, b) => {
        if (a.current !== b.current) return a.current ? -1 : 1
        if (a.recency !== b.recency) return b.recency - a.recency
        if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt
        return a.id < b.id ? -1 : 1
      })

      return rows
    }

    function filterSessionItems(items, query) {
      const trimmed = typeof query === 'string' ? query.trim() : ''
      if (trimmed === '') {
        return items.map(item => ({
          item,
          titleRanges: [],
          workspaceRanges: [],
          pathRanges: [],
          matchedPath: false,
        }))
      }

      const terms = trimmed
        .split(/\s+/u)
        .map(foldQuery)
        .filter(term => term !== '')

      if (terms.length === 0) {
        return items.map(item => ({
          item,
          titleRanges: [],
          workspaceRanges: [],
          pathRanges: [],
          matchedPath: false,
        }))
      }

      const ranked = []
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index]
        const fields = item._fields
        let totalScore = 0
        let allMatched = true
        const titleRanges = []
        const workspaceRanges = []
        const pathRanges = []
        let matchedPath = false

        for (const term of terms) {
          const titleHit = matchTermInField(fields.title, term, TITLE_WEIGHTS)
          const wsHit = matchTermInField(fields.workspace, term, WORKSPACE_WEIGHTS)
          const pathHit = matchTermInField(fields.path, term, PATH_WEIGHTS)
          const idHit = matchTermInField(fields.id, term, ID_WEIGHTS)

          let bestScore = -1
          if (titleHit && titleHit.score > bestScore) bestScore = titleHit.score
          if (wsHit && wsHit.score > bestScore) bestScore = wsHit.score
          if (pathHit && pathHit.score > bestScore) bestScore = pathHit.score
          if (idHit && idHit.score > bestScore) bestScore = idHit.score

          if (bestScore < 0) {
            allMatched = false
            break
          }

          totalScore += bestScore
          if (titleHit) titleRanges.push(...titleHit.ranges)
          if (wsHit) workspaceRanges.push(...wsHit.ranges)
          if (pathHit && !titleHit && !wsHit) {
            pathRanges.push(...pathHit.ranges)
            matchedPath = true
          }
        }

        if (!allMatched) continue

        // Bonus when multi-word query appears verbatim as a phrase in the title.
        if (terms.length > 1 && fields.title.folded.includes(terms.join(' '))) {
          totalScore += 180
        }

        ranked.push({
          item,
          score: totalScore,
          index,
          titleRanges: mergeRanges(titleRanges),
          workspaceRanges: mergeRanges(workspaceRanges),
          pathRanges: mergeRanges(pathRanges),
          matchedPath,
        })
      }

      ranked.sort((a, b) => b.score - a.score || a.index - b.index)
      return ranked
    }

    // -----------------------------------------------------------------------
    // Left sidebar reveal helper (best-effort DOM sync after openSession)
    // -----------------------------------------------------------------------
    function findRowByKey(container, expectedKey) {
      if (!container || typeof container.querySelectorAll !== 'function') return null
      const rows = container.querySelectorAll('[data-row-key]')
      for (const el of rows) {
        if (el.getAttribute('data-row-key') === expectedKey) return el
      }
      return null
    }

    function createSidebarRevealer() {
      let token = 0
      let rafId = 0

      function cancel() {
        token += 1
        if (rafId !== 0 && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(rafId)
          rafId = 0
        }
      }

      function reveal(sessionId, workspacesSnapshot) {
        cancel()
        if (typeof document === 'undefined' || !sessionId) return
        const myToken = token
        const groupChain = workspaceAncestorChain(workspacesSnapshot, sessionId)
        const owningGroup = groupChain[groupChain.length - 1]
        let frame = 0
        let overflowClicks = 0
        let idleFrames = 0

        const schedule = typeof requestAnimationFrame === 'function'
          ? fn => { rafId = requestAnimationFrame(fn) }
          : fn => { fn() }

        const step = () => {
          rafId = 0
          if (myToken !== token) return
          frame += 1
          if (frame > MAX_REVEAL_FRAMES) return

          const area = document.querySelector('[data-sidebar-list-area]')
          if (!area) return

          const sessionRow = findRowByKey(area, `session:${sessionId}`)
          if (sessionRow) {
            if (typeof sessionRow.scrollIntoView === 'function') {
              sessionRow.scrollIntoView({ block: 'nearest' })
            }
            return
          }

          // Expand collapsed ancestor/owning workspace groups top-down.
          for (const key of groupChain) {
            const wsRow = findRowByKey(area, `workspace:${key}`)
            if (wsRow && wsRow.getAttribute('aria-expanded') === 'false') {
              wsRow.click()
              schedule(step)
              return
            }
          }

          // If the session sits past the automatic 50-row watermark, click Show more.
          const overflowBtn = findRowByKey(area, `overflow:${owningGroup}`)
          if (
            overflowBtn
            && overflowBtn.getAttribute('aria-expanded') === 'false'
            && overflowClicks < MAX_OVERFLOW_CLICKS
          ) {
            overflowClicks += 1
            overflowBtn.click()
            schedule(step)
            return
          }

          // Wait up to 2 idle frames in case React hasn't committed openSession yet.
          idleFrames += 1
          if (idleFrames <= 2) schedule(step)
        }

        schedule(step)
      }

      return { reveal, cancel }
    }

    // -----------------------------------------------------------------------
    // Highlighted text rendering & inline icons
    // -----------------------------------------------------------------------
    function renderHighlighted(text, ranges) {
      if (!ranges || ranges.length === 0) return text
      const parts = []
      let cursor = 0
      for (const [start, end] of ranges) {
        if (start > cursor) parts.push(text.slice(cursor, start))
        parts.push(h('mark', { key: `${start}-${end}`, className: 'dsh-qs-mark' }, text.slice(start, end)))
        cursor = end
      }
      if (cursor < text.length) parts.push(text.slice(cursor))
      return parts
    }

    function SearchGlyph() {
      return h(
        'svg',
        {
          className: 'dsh-qs-search-icon',
          width: 15,
          height: 15,
          viewBox: '0 0 16 16',
          fill: 'none',
          'aria-hidden': 'true',
        },
        h('circle', { cx: 7.25, cy: 7.25, r: 4.75, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', { d: 'M10.9 10.9L14 14', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      )
    }

    function SessionGlyph() {
      return h(
        'svg',
        {
          className: 'dsh-qs-session-icon',
          width: 14,
          height: 14,
          viewBox: '0 0 16 16',
          fill: 'none',
          'aria-hidden': 'true',
        },
        h('path', {
          d: 'M3.2 3.5h9.6a1.2 1.2 0 0 1 1.2 1.2v6a1.2 1.2 0 0 1-1.2 1.2H6.4L3.6 14v-2.1h-.4A1.2 1.2 0 0 1 2 10.7v-6a1.2 1.2 0 0 1 1.2-1.2Z',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinejoin: 'round',
        }),
      )
    }

    function PinGlyph() {
      return h(
        'svg',
        {
          className: 'dsh-qs-pin-icon',
          width: 11,
          height: 11,
          viewBox: '0 0 16 16',
          fill: 'currentColor',
          'aria-hidden': 'true',
        },
        h('path', {
          d: 'M9.8 2.2a.75.75 0 0 1 1.06 0l2.94 2.94a.75.75 0 0 1-.27 1.23l-2.06.74-2.14 2.14.2 1.89a.75.75 0 0 1-1.27.61L6.1 9.59l-3.07 3.07a.75.75 0 1 1-1.06-1.06L5.04 8.53 2.88 6.37a.75.75 0 0 1 .61-1.27l1.89.2 2.14-2.14.74-2.06a.75.75 0 0 1 1.54.1Z',
        }),
      )
    }

    function ClearGlyph() {
      return h(
        'svg',
        { width: 10, height: 10, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M3 3l6 6M9 3l-6 6', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      )
    }

    function statusPresentation(item, t) {
      if (item.pendingInteraction === 'approval') {
        return { dot: 'warning', label: t('status.approval') }
      }
      if (item.pendingInteraction === 'plan-review') {
        return { dot: 'warning', label: t('status.planReview') }
      }
      if (item.pendingInteraction === 'question') {
        return { dot: 'warning', label: t('status.answer') }
      }
      if (item.running || item.runningSubagentCount > 0) {
        return { dot: 'ongoing', label: t('status.running') }
      }
      if (item.completed) {
        return item.failed
          ? { dot: 'error', label: t('status.failed') }
          : { dot: 'done', label: t('status.unread') }
      }
      return null
    }

    function FallbackModal({ open, onClose, title, className, shortcutModal, children }) {
      if (!open) return null
      return h(
        'div',
        { className: 'dsh-qs-fallback-root', role: 'presentation' },
        h('div', { className: 'dsh-qs-fallback-mask', 'aria-hidden': 'true', onClick: onClose }),
        h(
          'div',
          {
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': title,
            'data-shortcut-modal': shortcutModal,
            className,
            tabIndex: -1,
          },
          children,
        ),
      )
    }

    function renderStateDot(state) {
      if (typeof Primitives.StateDot === 'function') {
        return h(Primitives.StateDot, { state })
      }
      return h('span', { className: `dsh-qs-fallback-dot dsh-qs-dot-${state}`, 'aria-hidden': 'true' })
    }

    function renderShortcutKeys(keys) {
      if (!keys || keys.length === 0) return null
      if (typeof Primitives.ShortcutKeys === 'function') {
        return h(Primitives.ShortcutKeys, { keys, className: 'dsh-qs-shortcut-keys' })
      }
      return h(
        'span',
        { className: 'dsh-qs-shortcut-keys' },
        keys.map((key, idx) => h('kbd', { key: `${key}-${idx}`, className: 'dsh-qs-kbd' }, key)),
      )
    }

    // -----------------------------------------------------------------------
    // CSS styles using native DSH --dsw-* theme tokens
    // -----------------------------------------------------------------------
    const STYLES = `
[role="dialog"].dsh-qs-dialog {
  align-self: flex-start;
  margin-top: clamp(20px, 10vh, 80px);
  width: min(580px, 100%);
  max-height: calc(100% - clamp(20px, 10vh, 80px));
  padding: 0;
  gap: 0;
  border-radius: 16px;
  border: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25));
  background: var(--dsw-alias-bg-layer-2, #1e1e1e);
  box-shadow: var(--dsw-elevation-prominent, 0 16px 48px rgba(0, 0, 0, 0.36));
  overflow: hidden;
  color: var(--dsw-alias-label-primary, inherit);
}
[role="dialog"].dsh-qs-dialog:focus {
  outline: none;
}
.dsh-qs-contents {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: min(490px, calc(100dvh - 140px));
  min-height: 0;
}
.dsh-qs-search-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  padding: 12px 14px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
}
.dsh-qs-search-icon {
  flex: none;
  color: var(--dsw-alias-label-tertiary, #888);
}
.dsh-qs-input {
  flex: 1;
  min-width: 0;
  border: 0;
  padding: 0;
  outline: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
}
.dsh-qs-input::placeholder {
  color: var(--dsw-alias-label-tertiary, #888);
  opacity: 1;
}
.dsh-qs-clear {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--dsw-alias-bg-module-platform, rgba(128, 128, 128, 0.16));
  color: var(--dsw-alias-label-secondary, #aaa);
  cursor: pointer;
}
.dsh-qs-clear:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.28));
  color: var(--dsw-alias-label-primary, inherit);
}
.dsh-qs-section-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  padding: 8px 14px 4px;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #888);
  user-select: none;
}
.dsh-qs-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 4px 8px 8px;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}
.dsh-qs-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--dsw-radius-md, 10px);
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  text-align: left;
  cursor: pointer;
  user-select: none;
}
.dsh-qs-row.dsh-qs-active {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.18));
}
.dsh-qs-row.dsh-qs-active::before {
  content: '';
  position: absolute;
  left: 2px;
  top: 7px;
  bottom: 7px;
  width: 2.5px;
  border-radius: 2px;
  background: var(--dsw-alias-state-business-primary, #4d6bfe);
}
.dsh-qs-leading {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  color: var(--dsw-alias-label-tertiary, #888);
}
.dsh-qs-session-icon {
  opacity: 0.72;
}
.dsh-qs-row.dsh-qs-active .dsh-qs-session-icon {
  opacity: 1;
  color: var(--dsw-alias-label-secondary, inherit);
}
.dsh-qs-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dsh-qs-title-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.dsh-qs-title {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  line-height: 19px;
  font-weight: 450;
}
.dsh-qs-title.dsh-qs-unnamed {
  color: var(--dsw-alias-label-secondary, #999);
}
.dsh-qs-pill {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-module-platform, rgba(128, 128, 128, 0.16));
  color: var(--dsw-alias-label-secondary, #aaa);
  font-size: 11px;
  line-height: 16px;
}
.dsh-qs-pill-warn {
  color: var(--dsw-alias-state-warn-primary, #d97706);
}
.dsh-qs-pin-icon {
  flex: none;
  color: var(--dsw-alias-label-tertiary, #888);
}
.dsh-qs-meta-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #888);
}
.dsh-qs-workspace {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-qs-path-sep {
  flex: none;
  opacity: 0.5;
}
.dsh-qs-path {
  flex: 0 2 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.78;
}
.dsh-qs-time {
  flex: none;
  font-size: 11.5px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #888);
  white-space: nowrap;
}
.dsh-qs-mark {
  background: transparent;
  color: color-mix(in srgb, var(--dsw-alias-label-primary, inherit) 82%, var(--dsw-alias-state-warn-secondary, #f59e0b));
  font: inherit;
  font-weight: 600;
  text-decoration: underline color-mix(in srgb, var(--dsw-alias-state-warn-primary, #f59e0b) 28%, var(--dsw-alias-state-warn-tertiary, rgba(245, 158, 11, 0.25))) 1.05em;
  text-decoration-skip-ink: none;
  text-underline-offset: -0.9em;
}
.dsh-qs-empty {
  padding: 28px 16px;
  text-align: center;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-tertiary, #888);
}
.dsh-qs-footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 14px;
  border-top: 0.5px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
  font-size: 11.5px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #888);
  user-select: none;
}
.dsh-qs-hints {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.dsh-qs-hint {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.dsh-qs-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 5px;
  background: var(--dsw-alias-bg-module-platform, rgba(128, 128, 128, 0.16));
  color: var(--dsw-alias-label-secondary, #aaa);
  font-family: inherit;
  font-size: 11px;
  line-height: 16px;
}
.dsh-qs-shortcut-keys {
  color: var(--dsw-alias-label-tertiary, #888);
  font-size: 11px;
}
.dsh-qs-fallback-root {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  justify-content: center;
  padding: 24px;
}
.dsh-qs-fallback-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.35);
}
.dsh-qs-fallback-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
`

    // -----------------------------------------------------------------------
    // Quick Switch Palette component
    // -----------------------------------------------------------------------
    function QuickSwitchPalette(props) {
      const {
        paletteStore,
        sessionsSource,
        workspacesSource,
        statusSource: directStatusSource,
        getStatusSource,
        panelInfoSource,
        shortcutsCatalogSource,
        mruSource,
        getHostHome,
        onSelectSession,
        onClose,
        t: slotTranslate,
      } = props

      const t = slotTranslate ?? fallbackTranslate
      const palette = useObservable(paletteStore, CLOSED_PALETTE)
      const list = useObservable(sessionsSource, EMPTY_SESSIONS)
      const workspaces = useObservable(workspacesSource, EMPTY_WORKSPACES)
      const statusSource = directStatusSource ?? (getStatusSource ? getStatusSource() : null)
      const statuses = useObservable(statusSource, EMPTY_STATUS_MAP)
      const panelInfo = useObservable(panelInfoSource, EMPTY_PANEL_INFO)
      const shortcutCatalog = useObservable(shortcutsCatalogSource, EMPTY_CATALOG)
      const mruMap = useObservable(mruSource, EMPTY_MRU)

      const [query, setQuery] = useState('')
      const [activeIndex, setActiveIndex] = useState(0)
      const [prevOpenSeq, setPrevOpenSeq] = useState(0)
      const inputRef = useRef(null)
      const rowRefs = useRef(new Map())
      const composingRef = useRef(false)
      const keyboardNavRef = useRef(false)
      const lastPointerRef = useRef({ x: -1, y: -1 })

      const home = getHostHome ? getHostHome() : undefined
      const panelActive = panelInfo?.activePanelId != null

      const allItems = useMemo(
        () => (palette.open ? buildSessionItems(list, workspaces, statuses, mruMap, home, t) : []),
        [palette.open, list, workspaces, statuses, mruMap, home, t],
      )

      // Synchronously reset query and smart initial highlight on each fresh open
      // so the first painted frame never flashes stale search text.
      let effectiveQuery = query
      let effectiveActiveIndex = activeIndex
      if (palette.open && palette.openSeq !== prevOpenSeq) {
        const initialIdx = (!panelActive && allItems.length > 1 && allItems[0]?.current) ? 1 : 0
        setPrevOpenSeq(palette.openSeq)
        if (query !== '') setQuery('')
        if (activeIndex !== initialIdx) setActiveIndex(initialIdx)
        effectiveQuery = ''
        effectiveActiveIndex = initialIdx
      }

      const results = useMemo(
        () => (palette.open ? filterSessionItems(allItems, effectiveQuery) : []),
        [palette.open, allItems, effectiveQuery],
      )

      const commandEntry = useMemo(
        () => shortcutCatalog.find(entry => entry.id === COMMAND_ID),
        [shortcutCatalog],
      )

      useEffect(() => {
        if (!palette.open) {
          composingRef.current = false
          keyboardNavRef.current = false
          return
        }
        composingRef.current = false
        keyboardNavRef.current = false
      }, [palette.open, palette.openSeq])

      // Keep activeIndex in bounds whenever the result set shrinks.
      const clampedIndex = results.length === 0 ? -1 : Math.min(Math.max(effectiveActiveIndex, 0), results.length - 1)
      useEffect(() => {
        if (results.length === 0) {
          if (activeIndex !== 0) setActiveIndex(0)
        } else if (activeIndex >= results.length) {
          setActiveIndex(results.length - 1)
        }
      }, [results.length, activeIndex])

      // Ensure input receives focus cleanly on open (fallback when ui-primitives Modal is absent).
      useLayoutEffect(() => {
        if (!palette.open) return
        const input = inputRef.current
        if (!input) return
        if (typeof document !== 'undefined' && document.activeElement === input) return
        if (typeof Primitives.focusWithoutRing === 'function') {
          Primitives.focusWithoutRing(input, { preventScroll: true })
        } else if (typeof input.focus === 'function') {
          input.focus({ preventScroll: true })
        }
      }, [palette.open, palette.openSeq])

      // Scroll keyboard-selected option into view inside the palette list.
      useEffect(() => {
        if (!palette.open || !keyboardNavRef.current || clampedIndex < 0) return
        const row = rowRefs.current.get(clampedIndex)
        if (row && typeof row.scrollIntoView === 'function') {
          row.scrollIntoView({ block: 'nearest' })
        }
      }, [palette.open, clampedIndex, results])

      const handleQueryChange = useCallback((event) => {
        const next = String(event.target.value ?? '').slice(0, MAX_QUERY_LENGTH)
        setQuery(next)
        keyboardNavRef.current = true
        setActiveIndex(0)
      }, [])

      const handlePick = useCallback((sessionId) => {
        if (!sessionId) return
        onSelectSession(sessionId)
      }, [onSelectSession])

      const handleKeyDown = useCallback((event) => {
        if (composingRef.current || event.nativeEvent?.isComposing || event.keyCode === 229) {
          return
        }

        const key = event.key
        const isCtrlNext = event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && (key === 'n' || key === 'N')
        const isCtrlPrev = event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && (key === 'p' || key === 'P')

        if (key === 'ArrowDown' || isCtrlNext) {
          event.preventDefault()
          if (results.length === 0) return
          keyboardNavRef.current = true
          setActiveIndex((prev) => {
            const cur = Math.min(Math.max(prev, 0), results.length - 1)
            return (cur + 1) % results.length
          })
          return
        }

        if (key === 'ArrowUp' || isCtrlPrev) {
          event.preventDefault()
          if (results.length === 0) return
          keyboardNavRef.current = true
          setActiveIndex((prev) => {
            const cur = Math.min(Math.max(prev, 0), results.length - 1)
            return (cur - 1 + results.length) % results.length
          })
          return
        }

        if (key === 'PageDown') {
          event.preventDefault()
          if (results.length === 0) return
          keyboardNavRef.current = true
          setActiveIndex((prev) => {
            const cur = Math.min(Math.max(prev, 0), results.length - 1)
            return Math.min(results.length - 1, cur + PAGE_JUMP)
          })
          return
        }

        if (key === 'PageUp') {
          event.preventDefault()
          if (results.length === 0) return
          keyboardNavRef.current = true
          setActiveIndex((prev) => {
            const cur = Math.min(Math.max(prev, 0), results.length - 1)
            return Math.max(0, cur - PAGE_JUMP)
          })
          return
        }

        if (key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
          if (clampedIndex >= 0 && results[clampedIndex]) {
            event.preventDefault()
            handlePick(results[clampedIndex].item.id)
          }
        }
      }, [results, clampedIndex, handlePick])

      const ModalComponent = typeof Primitives.Modal === 'function' ? Primitives.Modal : FallbackModal
      const now = Date.now()
      const hasQuery = effectiveQuery.trim() !== ''
      const activeOptionId = clampedIndex >= 0 && results[clampedIndex]
        ? `dsh-qs-opt-${clampedIndex}`
        : undefined

      return h(
        ModalComponent,
        {
          open: palette.open,
          onClose,
          title: t('dialog.title'),
          headless: true,
          backdropBlur: false,
          shortcutModal: MODAL_SCOPE,
          className: 'dsh-qs-dialog',
        },
        h(
          'div',
          {
            className: 'dsh-qs-contents',
            onKeyDown: handleKeyDown,
          },
          // Search input bar
          h(
            'div',
            { className: 'dsh-qs-search-bar' },
            h(SearchGlyph),
            h('input', {
              ref: inputRef,
              className: 'dsh-qs-input',
              type: 'text',
              role: 'combobox',
              'aria-expanded': 'true',
              'aria-controls': 'dsh-qs-listbox',
              'aria-activedescendant': activeOptionId,
              'aria-autocomplete': 'list',
              'aria-label': t('search.aria'),
              'data-modal-autofocus': '',
              placeholder: t('search.placeholder'),
              value: effectiveQuery,
              maxLength: MAX_QUERY_LENGTH,
              autoComplete: 'off',
              autoCorrect: 'off',
              autoCapitalize: 'off',
              spellCheck: false,
              onChange: handleQueryChange,
              onCompositionStart: () => { composingRef.current = true },
              onCompositionEnd: () => { composingRef.current = false },
            }),
            effectiveQuery !== '' && h(
              'button',
              {
                type: 'button',
                className: 'dsh-qs-clear',
                'aria-label': t('search.clear'),
                tabIndex: -1,
                onMouseDown: event => event.preventDefault(),
                onClick: () => {
                  setQuery('')
                  setActiveIndex(0)
                  inputRef.current?.focus({ preventScroll: true })
                },
              },
              h(ClearGlyph),
            ),
          ),

          // Section header
          h(
            'div',
            {
              className: 'dsh-qs-section-row',
              onMouseDown: event => event.preventDefault(),
            },
            h('span', null, hasQuery ? t('section.matches') : t('section.recent')),
            h('span', null, String(results.length)),
          ),

          // Session list
          h(
            'div',
            {
              id: 'dsh-qs-listbox',
              className: 'dsh-qs-list',
              role: 'listbox',
              'aria-label': hasQuery ? t('section.matches') : t('section.recent'),
            },
            results.length === 0
              ? h('div', { className: 'dsh-qs-empty', role: 'status' }, hasQuery ? t('empty.noMatches') : t('empty.none'))
              : results.map((entry, idx) => {
                const { item, titleRanges, workspaceRanges, pathRanges, matchedPath } = entry
                const isActive = idx === clampedIndex
                const statusInfo = statusPresentation(item, t)
                const isUnnamed = item.title === ''
                const displayTitle = isUnnamed ? t('session.untitled') : item.title
                const showPath = item.displayPath && (matchedPath || item.displayPath !== item.workspaceLabel)

                return h(
                  'button',
                  {
                    key: item.id,
                    id: `dsh-qs-opt-${idx}`,
                    ref: el => {
                      if (el) rowRefs.current.set(idx, el)
                      else rowRefs.current.delete(idx)
                    },
                    type: 'button',
                    role: 'option',
                    tabIndex: -1,
                    'aria-selected': isActive,
                    className: isActive ? 'dsh-qs-row dsh-qs-active' : 'dsh-qs-row',
                    onMouseDown: event => {
                      // Prevent stealing focus away from input before click runs.
                      event.preventDefault()
                    },
                    onMouseMove: event => {
                      if (
                        event.clientX === lastPointerRef.current.x
                        && event.clientY === lastPointerRef.current.y
                      ) {
                        return
                      }
                      lastPointerRef.current = { x: event.clientX, y: event.clientY }
                      keyboardNavRef.current = false
                      if (idx !== activeIndex) setActiveIndex(idx)
                    },
                    onClick: () => handlePick(item.id),
                  },
                  h(
                    'span',
                    { className: 'dsh-qs-leading' },
                    statusInfo ? renderStateDot(statusInfo.dot) : h(SessionGlyph),
                  ),
                  h(
                    'span',
                    { className: 'dsh-qs-main' },
                    h(
                      'span',
                      { className: 'dsh-qs-title-line' },
                      h(
                        'span',
                        { className: isUnnamed ? 'dsh-qs-title dsh-qs-unnamed' : 'dsh-qs-title' },
                        isUnnamed ? displayTitle : renderHighlighted(displayTitle, titleRanges),
                      ),
                      item.current && h('span', { className: 'dsh-qs-pill' }, t('badge.current')),
                      statusInfo && item.pendingInteraction && h(
                        'span',
                        { className: 'dsh-qs-pill dsh-qs-pill-warn' },
                        statusInfo.label,
                      ),
                      item.pinned && h(PinGlyph),
                    ),
                    h(
                      'span',
                      { className: 'dsh-qs-meta-line' },
                      h('span', { className: 'dsh-qs-workspace' }, renderHighlighted(item.workspaceLabel, workspaceRanges)),
                      showPath && h('span', { className: 'dsh-qs-path-sep', 'aria-hidden': 'true' }, '·'),
                      showPath && h(
                        'span',
                        { className: 'dsh-qs-path' },
                        renderHighlighted(item.displayPath, pathRanges),
                      ),
                    ),
                  ),
                  h('span', { className: 'dsh-qs-time' }, formatRelativeTime(item.updatedAt, now, t)),
                )
              }),
          ),

          // Footer keyboard legend
          h(
            'div',
            { className: 'dsh-qs-footer' },
            h(
              'span',
              { className: 'dsh-qs-hints' },
              h(
                'span',
                { className: 'dsh-qs-hint' },
                h('kbd', { className: 'dsh-qs-kbd' }, '↑'),
                h('kbd', { className: 'dsh-qs-kbd' }, '↓'),
                h('span', null, t('footer.navigate')),
              ),
              h(
                'span',
                { className: 'dsh-qs-hint' },
                h('kbd', { className: 'dsh-qs-kbd' }, '↵'),
                h('span', null, t('footer.open')),
              ),
              h(
                'span',
                { className: 'dsh-qs-hint' },
                h('kbd', { className: 'dsh-qs-kbd' }, 'Esc'),
                h('span', null, t('footer.close')),
              ),
            ),
            commandEntry?.keys?.length > 0 && renderShortcutKeys(commandEntry.keys),
          ),
        ),
      )
    }

    // -----------------------------------------------------------------------
    // Cordis client plugin registration
    // -----------------------------------------------------------------------
    return {
      name: PLUGIN_NAME,
      inject: ['slots', 'locale', 'shortcuts', 'sessions', 'workspaces', 'uiWorkspace'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, { en: DICT.en, zh: DICT.zh }),
          'quick-switch: dictionaries',
        )
        const t = ctx.locale.bind(NS)

        const paletteStore = createObservableStore({ open: false, openSeq: 0 })
        const openPalette = () => {
          paletteStore.set(prev => ({ open: true, openSeq: prev.openSeq + 1 }))
        }
        const closePalette = () => {
          paletteStore.set(prev => (prev.open ? { ...prev, open: false } : prev))
        }

        const mru = createMruTracker()
        const revealer = createSidebarRevealer()

        // Track MRU session visits whenever the mainView session changes.
        ctx.effect(() => {
          const syncMru = () => { mru.observeList(ctx.sessions.list.getSnapshot()) }
          const off = ctx.sessions.list.subscribe(syncMru)
          syncMru()
          return () => {
            off()
            revealer.cancel()
          }
        }, 'quick-switch: mru tracker')

        // Inject scoped stylesheet.
        ctx.effect(() => {
          if (typeof document === 'undefined' || !document.head) return () => {}
          const style = document.createElement('style')
          style.setAttribute('data-dsh-quick-switch', 'true')
          style.textContent = STYLES
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'quick-switch: stylesheet')

        const statusSource = createOptionalServiceObservable(
          ctx,
          'uiSession:sessionStatus',
          scope => scope.get?.('uiSession:sessionStatus') ?? scope.get?.('uiSession')?.sessionStatus ?? null,
          EMPTY_STATUS_MAP,
        )
        const panelInfoSource = createOptionalServiceObservable(
          ctx,
          'layout',
          scope => scope.get?.('layout')?.panelInfo ?? scope.layout?.panelInfo ?? null,
          EMPTY_PANEL_INFO,
        )

        const selectSession = (sessionId) => {
          closePalette()
          mru.record(sessionId)
          ctx.uiWorkspace.openSession(sessionId)
          revealer.reveal(sessionId, ctx.workspaces.list.getSnapshot())
        }

        const injectedProps = () => ({
          paletteStore,
          sessionsSource: ctx.sessions.list,
          workspacesSource: ctx.workspaces.list,
          statusSource,
          panelInfoSource,
          shortcutsCatalogSource: ctx.shortcuts.catalog,
          mruSource: mru.store,
          getHostHome: () => ctx.get('remote')?.$host?.home,
          onSelectSession: selectSession,
          onClose: closePalette,
        })

        ctx.slots.inject('shell.overlay', () => {
          const disposeCommand = ctx.shortcuts.register({
            id: COMMAND_ID,
            label: () => t('command.label'),
            aliases: ['quick switch', 'switch session', 'recent sessions', 'goto session', 'palette'],
            defaults: {
              'desktop:macos': { code: 'KeyP', modifiers: ['primary', 'shift'] },
              'desktop:windows': { code: 'KeyP', modifiers: ['primary', 'shift'] },
              'desktop:linux': { code: 'KeyP', modifiers: ['primary', 'shift'] },
              'web:macos': { code: 'KeyP', modifiers: ['primary', 'shift'] },
              'web:windows': { code: 'KeyP', modifiers: ['primary', 'shift'] },
            },
            regions: ['page', 'editable', 'terminal'],
            modals: ['sidebar', MODAL_SCOPE],
            resolve: ({ modal }) => {
              if (modal === MODAL_SCOPE) {
                return {
                  status: 'handled',
                  run: () => {
                    if (
                      typeof Primitives.Modal === 'function'
                      && typeof Primitives.closeTopModal === 'function'
                      && typeof document !== 'undefined'
                    ) {
                      Primitives.closeTopModal(document)
                    } else {
                      closePalette()
                    }
                  },
                }
              }
              if (modal !== null && modal !== 'sidebar') {
                return { status: 'blocked', reason: 'modal' }
              }
              return { status: 'handled', run: openPalette }
            },
          })

          const disposeSlot = ctx.slots.register({
            name: 'shell.overlay',
            id: OVERLAY_ID,
            locale: NS,
            inject: injectedProps,
          }, QuickSwitchPalette)

          return () => {
            disposeCommand()
            disposeSlot()
            closePalette()
            revealer.cancel()
          }
        })
      },
      _internals: {
        COMMAND_ID,
        OVERLAY_ID,
        MODAL_SCOPE,
        plainTitle,
        abbreviateHomePath,
        currentRowSessionId,
        workspaceAncestorChain,
        buildSessionItems,
        filterSessionItems,
        createSidebarRevealer,
        createMruTracker,
        QuickSwitchPalette,
      },
    }
  },
})
