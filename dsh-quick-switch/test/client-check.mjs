/**
 * Verification suite for @local/dsh-quick-switch.
 *
 * Covers the Host entry, client bundle loading, shortcut registration and
 * modal scoping, MRU/recency ordering, instant metadata fuzzy search and
 * highlight alignment, stateful keyboard/IME interactions, and best-effort
 * left-sidebar reveal (scrolling, nested workspace expansion, overflow clicks,
 * and cancellation).
 *
 * Run with: node test/client-check.mjs
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')

let passed = 0
async function check(name, fn) {
  try {
    await fn()
    passed += 1
  } catch (error) {
    console.error(`FAIL: ${name}`)
    throw error
  }
}

// ---------------------------------------------------------------------------
// Minimal stateful React runtime for exercising hooks, effects, and handlers
// ---------------------------------------------------------------------------
function createReactHarness() {
  let states = []
  let refs = []
  let memos = []
  let effects = []
  let layoutEffects = []
  let stateIdx = 0
  let refIdx = 0
  let memoIdx = 0
  let effectIdx = 0
  let layoutEffectIdx = 0
  let pendingRerender = false

  function depsChanged(prev, next) {
    if (!prev || !next || prev.length !== next.length) return true
    for (let i = 0; i < prev.length; i += 1) {
      if (!Object.is(prev[i], next[i])) return true
    }
    return false
  }

  const React = {
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity).filter(c => c !== false && c !== null && c !== undefined)
      return {
        type,
        props: {
          ...(props ?? {}),
          ...(flat.length === 0 ? {} : flat.length === 1 ? { children: flat[0] } : { children: flat }),
        },
      }
    },
    useState(initial) {
      const idx = stateIdx++
      if (!(idx in states)) {
        states[idx] = typeof initial === 'function' ? initial() : initial
      }
      const setState = (next) => {
        const resolved = typeof next === 'function' ? next(states[idx]) : next
        if (!Object.is(resolved, states[idx])) {
          states[idx] = resolved
          pendingRerender = true
        }
      }
      return [states[idx], setState]
    },
    useRef(initial) {
      const idx = refIdx++
      if (!(idx in refs)) refs[idx] = { current: initial }
      return refs[idx]
    },
    useMemo(factory, deps) {
      const idx = memoIdx++
      const prev = memos[idx]
      if (!prev || depsChanged(prev.deps, deps)) {
        const value = factory()
        memos[idx] = { deps, value }
        return value
      }
      return prev.value
    },
    useCallback(fn, deps) {
      return React.useMemo(() => fn, deps)
    },
    useEffect(fn, deps) {
      const idx = effectIdx++
      effects[idx] = { fn, deps, prev: effects[idx]?.deps, cleanup: effects[idx]?.cleanup }
    },
    useLayoutEffect(fn, deps) {
      const idx = layoutEffectIdx++
      layoutEffects[idx] = { fn, deps, prev: layoutEffects[idx]?.deps, cleanup: layoutEffects[idx]?.cleanup }
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      // Exercise both callbacks unbound (matching React 19 strict invocation).
      const unsub = subscribe(() => {})
      if (typeof unsub === 'function') unsub()
      return getSnapshot()
    },
  }

  function render(Component, props) {
    let tree = null
    for (let pass = 0; pass < 6; pass += 1) {
      stateIdx = 0
      refIdx = 0
      memoIdx = 0
      effectIdx = 0
      layoutEffectIdx = 0
      pendingRerender = false
      tree = Component(props)
      if (!pendingRerender) break
    }
    for (const slot of layoutEffects) {
      if (slot && (!slot.prev || depsChanged(slot.prev, slot.deps))) {
        slot.cleanup?.()
        slot.cleanup = slot.fn?.()
        slot.prev = slot.deps
      }
    }
    for (const slot of effects) {
      if (slot && (!slot.prev || depsChanged(slot.prev, slot.deps))) {
        slot.cleanup?.()
        slot.cleanup = slot.fn?.()
        slot.prev = slot.deps
      }
    }
    if (pendingRerender) {
      return render(Component, props)
    }
    return tree
  }

  function reset() {
    for (const slot of [...layoutEffects, ...effects]) slot?.cleanup?.()
    states = []
    refs = []
    memos = []
    effects = []
    layoutEffects = []
  }

  return { React, render, reset }
}

function findElements(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out
  if (predicate(node)) out.push(node)
  const children = node.props?.children
  if (Array.isArray(children)) {
    for (const child of children) findElements(child, predicate, out)
  } else if (children && typeof children === 'object') {
    findElements(children, predicate, out)
  }
  return out
}

function textContent(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''
  const children = node.props?.children
  if (Array.isArray(children)) return children.map(textContent).join('')
  return textContent(children)
}

class PrototypeObservable {
  constructor(initial) {
    this._value = initial
    this._listeners = new Set()
  }

  getSnapshot() {
    return this._value
  }

  subscribe(listener) {
    this._listeners.add(listener)
    return () => {
      this._listeners.delete(listener)
    }
  }

  set(next) {
    this._value = next
    for (const fn of [...this._listeners]) fn()
  }
}

function createFakeStore(initial) {
  return new PrototypeObservable(initial)
}

// ---------------------------------------------------------------------------
// Load Host and Client modules
// ---------------------------------------------------------------------------
const hostMod = await import('../index.js')

const harness = createReactHarness()
let captured = null
let closeTopModalCalls = 0
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      captured = definition
    },
  },
}
Object.defineProperty(globalThis, 'navigator', { value: { language: 'zh-CN' }, configurable: true })

const fakePrimitives = {
  Modal(props) {
    if (!props.open) return null
    return harness.React.createElement('div', {
      role: 'dialog',
      'aria-modal': 'true',
      'data-shortcut-modal': props.shortcutModal,
      className: props.className,
    }, props.children)
  },
  StateDot(props) {
    return harness.React.createElement('span', { 'data-state-dot': props.state })
  },
  ShortcutKeys(props) {
    return harness.React.createElement('span', { 'data-shortcut-keys': props.keys.join('+') })
  },
  closeTopModal() {
    closeTopModalCalls += 1
  },
  focusWithoutRing(el) {
    el?.focus?.()
  },
}

await import('../client.js')
assert.ok(captured !== null, 'client.js must call window.__ModuleLoader__.load')
assert.equal(captured.id, '@local/dsh-quick-switch')

const plugin = captured.factory((specifier) => {
  if (specifier === 'react') return harness.React
  if (specifier === '@deepseek-ai/dsh-client-ui-primitives') return fakePrimitives
  throw new Error(`unexpected require(${specifier})`)
})
const internals = plugin._internals

// ---------------------------------------------------------------------------
// 1. Manifest & Host entry
// ---------------------------------------------------------------------------
await check('manifest and host entry match DSH bundle conventions', () => {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.name, '@local/dsh-quick-switch')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(pkg.exports['.'] === './index.js')
  assert.ok(pkg.exports['./client'] === './client.js')
  assert.equal(hostMod.name, 'quick-switch')
  assert.equal(typeof hostMod.apply, 'function')
  assert.doesNotThrow(() => hostMod.apply())
})

// ---------------------------------------------------------------------------
// 2. Client plugin exports, shortcut registration, and lifecycle disposal
// ---------------------------------------------------------------------------
function makeSampleData(currentId = 's-cur') {
  const now = 1_700_000_000_000
  const sessions = {
    phase: 'ready',
    ids: ['s-cur', 's-prev', 's-old', 's-blank', 's-sub', 's-side', 's-arch', 's-unnamed'],
    byId: {
      's-cur': {
        id: 's-cur',
        title: '# Fix login timeout',
        blank: false,
        running: false,
        updatedAt: now - 10_000,
        cwd: '/Users/dev/work/alpha',
        retainedBy: currentId === 's-cur' ? { mainView: 1 } : {},
      },
      's-prev': {
        id: 's-prev',
        title: 'Quick Switch 快捷键弹窗实现',
        blank: false,
        running: true,
        updatedAt: now - 60_000,
        cwd: '/Users/dev/work/dsh-plugins',
        retainedBy: currentId === 's-prev' ? { mainView: 1 } : {},
      },
      's-old': {
        id: 's-old',
        title: 'Refactor Café API',
        blank: false,
        running: false,
        updatedAt: now - 3_600_000,
        cwd: '/Users/dev/work/alpha/sub',
        retainedBy: currentId === 's-old' ? { mainView: 1 } : {},
      },
      's-blank': {
        id: 's-blank',
        title: '',
        blank: true,
        running: false,
        updatedAt: now,
        cwd: '/Users/dev/work/alpha',
        retainedBy: {},
      },
      's-sub': {
        id: 's-sub',
        title: 'Subagent child',
        origin: 'subagent',
        parentId: 's-cur',
        blank: false,
        running: false,
        updatedAt: now - 5_000,
        retainedBy: currentId === 's-sub' ? { mainView: 1 } : {},
      },
      's-side': {
        id: 's-side',
        title: 'Side chat',
        origin: 'side',
        parentId: 's-cur',
        blank: false,
        running: false,
        updatedAt: now - 5_000,
        retainedBy: {},
      },
      's-arch': {
        id: 's-arch',
        title: 'Archived conversation',
        blank: false,
        running: false,
        updatedAt: now - 20_000,
        cwd: '/Users/dev/work/alpha',
        retainedBy: {},
      },
      's-unnamed': {
        id: 's-unnamed',
        title: '',
        blank: false,
        running: false,
        updatedAt: now - 500_000,
        cwd: '/Users/dev/loose',
        retainedBy: {},
      },
    },
    projectionsBySession: {},
  }
  const workspaces = {
    phase: 'ready',
    items: [
      {
        workspaceId: 'ws-default',
        title: 'default-workspace',
        path: '/Users/dev/work/alpha',
        sessionIds: ['s-cur', 's-blank', 's-arch'],
      },
      {
        workspaceId: 'ws-sub',
        title: 'Alpha Sub',
        path: '/Users/dev/work/alpha/sub',
        sessionIds: ['s-old'],
      },
      {
        workspaceId: 'ws-plugins',
        title: 'DSH Plugins',
        path: '/Users/dev/work/dsh-plugins',
        sessionIds: ['s-prev'],
      },
    ],
    pinnedSessionIds: ['s-old'],
    archivedSessionIds: ['s-arch'],
  }
  const statuses = new Map([
    ['s-prev', { running: true }],
    ['s-old', { pendingInteraction: { kind: 'approval' } }],
  ])
  return { sessions, workspaces, statuses }
}

await check('registers Cmd+Shift+P shortcut, shell.overlay slot, and cleans up on dispose', () => {
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'shortcuts', 'sessions', 'workspaces', 'uiWorkspace'])

  const data = makeSampleData('s-cur')
  const sessionsStore = createFakeStore(data.sessions)
  const workspacesStore = createFakeStore(data.workspaces)
  const statusStore = createFakeStore(data.statuses)
  const panelInfoStore = createFakeStore({ activePanelId: null })
  const catalogStore = createFakeStore([
    { id: 'quickSwitch.open', keys: ['⇧', '⌘', 'P'] },
  ])

  const effects = []
  let registeredCmd = null
  let cmdDisposed = false
  let registeredSlot = null
  let slotDisposed = false
  let overlayDispose = null
  const openedSessions = []
  const dicts = {}

  const ctx = {
    effect(fn) {
      const cleanup = fn()
      effects.push(cleanup)
      return cleanup
    },
    locale: {
      register(ns, map) {
        dicts[ns] = map
        return () => { delete dicts[ns] }
      },
      bind(ns) {
        return (key, params) => {
          let text = dicts[ns]?.en?.[key] ?? key
          if (params) {
            for (const [k, v] of Object.entries(params)) text = text.replaceAll(`{${k}}`, String(v))
          }
          return text
        }
      },
    },
    shortcuts: {
      catalog: catalogStore,
      register(cmd) {
        registeredCmd = cmd
        return () => { cmdDisposed = true }
      },
    },
    sessions: { list: sessionsStore },
    workspaces: { list: workspacesStore },
    uiWorkspace: {
      openSession(id) { openedSessions.push(id) },
    },
    slots: {
      inject(slotName, factory) {
        assert.equal(slotName, 'shell.overlay')
        overlayDispose = factory()
      },
      register(opts, Component) {
        registeredSlot = { opts, Component }
        return () => { slotDisposed = true }
      },
    },
    get(key) {
      if (key === 'uiSession') return { sessionStatus: statusStore }
      if (key === 'layout') return { panelInfo: panelInfoStore }
      if (key === 'remote') return { $host: { home: '/Users/dev' } }
      return undefined
    },
  }

  plugin.apply(ctx)

  assert.ok(registeredCmd !== null, 'must register shortcut command')
  assert.equal(registeredCmd.id, 'quickSwitch.open')
  assert.deepEqual(registeredCmd.defaults['desktop:macos'], { code: 'KeyP', modifiers: ['primary', 'shift'] })
  assert.deepEqual(registeredCmd.defaults['desktop:windows'], { code: 'KeyP', modifiers: ['primary', 'shift'] })
  assert.deepEqual(registeredCmd.defaults['desktop:linux'], { code: 'KeyP', modifiers: ['primary', 'shift'] })
  assert.deepEqual(registeredCmd.defaults['web:macos'], { code: 'KeyP', modifiers: ['primary', 'shift'] })
  assert.deepEqual(registeredCmd.defaults['web:windows'], { code: 'KeyP', modifiers: ['primary', 'shift'] })
  assert.equal(registeredCmd.defaults['web:linux'], undefined, 'web:linux must remain unbound')
  assert.equal(registeredCmd.label(), 'Quick switch session')

  assert.ok(registeredSlot !== null, 'must register shell.overlay entry')
  assert.equal(registeredSlot.opts.name, 'shell.overlay')
  assert.equal(registeredSlot.opts.id, 'quick-switch.palette')

  // Modal scoping checks
  const blocked = registeredCmd.resolve({ modal: 'settings' })
  assert.equal(blocked.status, 'blocked')

  const injected = registeredSlot.opts.inject()
  assert.equal(injected.paletteStore.getSnapshot().open, false)

  // Open from page
  const openRes = registeredCmd.resolve({ modal: null })
  assert.equal(openRes.status, 'handled')
  openRes.run()
  assert.equal(injected.paletteStore.getSnapshot().open, true)

  // Toggle close while palette modal is foreground
  const beforeCloseCalls = closeTopModalCalls
  const toggleRes = registeredCmd.resolve({ modal: 'quick-switch' })
  assert.equal(toggleRes.status, 'handled')
  toggleRes.run()
  assert.equal(
    closeTopModalCalls > beforeCloseCalls || injected.paletteStore.getSnapshot().open === false,
    true,
    'toggle while open must close the palette',
  )

  // Open from sidebar drawer is allowed
  const sidebarRes = registeredCmd.resolve({ modal: 'sidebar' })
  assert.equal(sidebarRes.status, 'handled')
  sidebarRes.run()
  assert.equal(injected.paletteStore.getSnapshot().open, true)

  // Selecting a session closes palette and calls ctx.uiWorkspace.openSession
  injected.onSelectSession('s-prev')
  assert.equal(injected.paletteStore.getSnapshot().open, false)
  assert.deepEqual(openedSessions, ['s-prev'])

  // Clean disposal
  overlayDispose()
  assert.equal(cmdDisposed, true)
  assert.equal(slotDisposed, true)
  for (const cleanup of effects) cleanup?.()
})

// ---------------------------------------------------------------------------
// 2b. Prototype-method observables (ClientWorkspaceModel) and optional ctx.inject
// ---------------------------------------------------------------------------
await check('renders with class prototype-method observables and late-injected optional services without losing this', () => {
  harness.reset()
  const data = makeSampleData('s-cur')
  const sessionsStore = new PrototypeObservable(data.sessions)
  const workspacesStore = new PrototypeObservable(data.workspaces)
  const statusStore = new PrototypeObservable(data.statuses)
  const panelInfoStore = new PrototypeObservable({ activePanelId: null })
  const catalogStore = new PrototypeObservable([{ id: 'quickSwitch.open', keys: ['⇧', '⌘', 'P'] }])

  const deferredInjects = new Map()
  const effects = []
  let registeredSlot = null
  let registeredCmd = null

  const ctx = {
    effect(fn) {
      const cleanup = fn()
      effects.push(cleanup)
      return cleanup
    },
    inject(services, callback) {
      deferredInjects.set(services[0], callback)
    },
    locale: {
      register: () => () => {},
      bind: () => key => key,
    },
    shortcuts: {
      catalog: catalogStore,
      register(cmd) {
        registeredCmd = cmd
        return () => {}
      },
    },
    sessions: { list: sessionsStore },
    workspaces: { list: workspacesStore },
    uiWorkspace: { openSession() {} },
    slots: {
      inject(_name, factory) { return factory() },
      register(opts, Component) {
        registeredSlot = { opts, Component }
        return () => {}
      },
    },
    get() { return undefined },
  }

  plugin.apply(ctx)
  const injected = registeredSlot.opts.inject()

  // Closed render on boot must succeed even with class prototype observables and missing optional services.
  const closedTree = harness.render(registeredSlot.Component, injected)
  assert.equal(closedTree.props.open, false)

  // Activate optional services after initial mount (simulating Cordis load order).
  deferredInjects.get('uiSession:sessionStatus')?.({
    effect: ctx.effect,
    get: key => (key === 'uiSession:sessionStatus' ? statusStore : undefined),
  })
  deferredInjects.get('layout')?.({
    effect: ctx.effect,
    get: key => (key === 'layout' ? { panelInfo: panelInfoStore } : undefined),
  })

  registeredCmd.resolve({ modal: null }).run()
  const openTree = harness.render(registeredSlot.Component, injected)
  const options = findElements(openTree, el => el.props?.role === 'option')
  assert.equal(options.length, 4)
  assert.equal(options[1].props['aria-selected'], true)

  // Stable fallback snapshots when optional sources are omitted entirely.
  const minimalTree = harness.render(internals.QuickSwitchPalette, {
    paletteStore: new PrototypeObservable({ open: false, openSeq: 0 }),
    onSelectSession() {},
    onClose() {},
  })
  assert.equal(minimalTree.props.open, false)

  for (const cleanup of effects) cleanup?.()
  harness.reset()
})

// ---------------------------------------------------------------------------
// 3. Filtering, MRU ordering, default-workspace naming, and highlight spans
// ---------------------------------------------------------------------------
await check('builds recent session list excluding blank/subagent/side/archived and ranks fuzzy/multi-term matches', () => {
  const data = makeSampleData('s-cur')
  const t = (key) => ({
    'workspace.defaultName': 'Default workspace',
    'workspace.ungrouped': 'Ungrouped',
  }[key] ?? key)

  // Simulate user visited s-old more recently than s-prev
  const mruMap = { 's-old': 1_700_000_005_000 }
  const items = internals.buildSessionItems(data.sessions, data.workspaces, data.statuses, mruMap, '/Users/dev', t)

  // Eligible sessions: s-cur (current first), s-old (MRU), s-prev (updatedAt), s-unnamed
  assert.deepEqual(items.map(i => i.id), ['s-cur', 's-old', 's-prev', 's-unnamed'])
  assert.equal(items[0].title, 'Fix login timeout', 'leading markdown # prefix stripped')
  assert.equal(items[0].workspaceLabel, 'Default workspace', 'default-workspace localized')
  assert.equal(items[0].displayPath, '~/work/alpha', 'home abbreviated to ~')
  assert.equal(items[1].pendingInteraction, 'approval')
  assert.equal(items[1].pinned, true)
  assert.equal(items[2].running, true)

  // Multi-term across workspace + title
  const multi = internals.filterSessionItems(items, 'plugins 弹窗')
  assert.deepEqual(multi.map(r => r.item.id), ['s-prev'])
  assert.ok(multi[0].titleRanges.length > 0)
  assert.ok(multi[0].workspaceRanges.length > 0)

  // Fuzzy initials match
  const fuzzy = internals.filterSessionItems(items, 'flt')
  assert.equal(fuzzy[0].item.id, 's-cur')
  const highlightedChars = fuzzy[0].titleRanges.map(([s, e]) => fuzzy[0].item.title.slice(s, e)).join('').toLowerCase()
  assert.equal(highlightedChars, 'flt')

  // Diacritic-insensitive match: "cafe" matches "Refactor Café API"
  const diacritic = internals.filterSessionItems(items, 'cafe')
  assert.deepEqual(diacritic.map(r => r.item.id), ['s-old'])
  assert.equal(
    diacritic[0].titleRanges.map(([s, e]) => diacritic[0].item.title.slice(s, e)).join(''),
    'Café',
  )

  // Session ID match
  const byId = internals.filterSessionItems(items, 's-unnamed')
  assert.deepEqual(byId.map(r => r.item.id), ['s-unnamed'])

  // Subagent mainView resolves to parent row
  const subData = makeSampleData('s-sub')
  assert.equal(internals.currentRowSessionId(subData.sessions), 's-cur')
})

// ---------------------------------------------------------------------------
// 4. Stateful component keyboard navigation, IME guard, Enter selection & reset
// ---------------------------------------------------------------------------
await check('keyboard ArrowUp/ArrowDown, IME guard, Enter selection, and query reset on reopen work end-to-end', () => {
  harness.reset()
  const data = makeSampleData('s-cur')
  const paletteStore = createFakeStore({ open: true, openSeq: 1 })
  const sessionsSource = createFakeStore(data.sessions)
  const workspacesSource = createFakeStore(data.workspaces)
  const statusSource = createFakeStore(data.statuses)
  const panelInfoSource = createFakeStore({ activePanelId: null })
  const catalogSource = createFakeStore([{ id: 'quickSwitch.open', keys: ['⇧', '⌘', 'P'] }])
  const mruSource = createFakeStore({})

  const picked = []
  let closedCount = 0

  const baseProps = {
    paletteStore,
    sessionsSource,
    workspacesSource,
    getStatusSource: () => statusSource,
    panelInfoSource,
    shortcutsCatalogSource: catalogSource,
    mruSource,
    getHostHome: () => '/Users/dev',
    onSelectSession: (id) => {
      picked.push(id)
      paletteStore.set({ open: false, openSeq: paletteStore.getSnapshot().openSeq })
    },
    onClose: () => {
      closedCount += 1
      paletteStore.set({ open: false, openSeq: paletteStore.getSnapshot().openSeq })
    },
  }

  let tree = harness.render(internals.QuickSwitchPalette, baseProps)
  const options0 = findElements(tree, el => el.props?.role === 'option')
  assert.equal(options0.length, 4)
  // Default selection skips current session at index 0 and highlights previous session at index 1!
  assert.equal(options0[0].props['aria-selected'], false)
  assert.equal(options0[1].props['aria-selected'], true)

  const contents = findElements(tree, el => el.props?.className === 'dsh-qs-contents')[0]
  const input = findElements(tree, el => el.type === 'input')[0]

  // ArrowDown moves index 1 -> 2
  let prevented = false
  contents.props.onKeyDown({ key: 'ArrowDown', preventDefault() { prevented = true } })
  assert.equal(prevented, true)
  tree = harness.render(internals.QuickSwitchPalette, baseProps)
  let opts = findElements(tree, el => el.props?.role === 'option')
  assert.equal(opts[2].props['aria-selected'], true)

  // ArrowUp twice moves 2 -> 1 -> 0, one more wraps to last (3)
  const sendKey = (key, extra = {}) => {
    const curContents = findElements(tree, el => el.props?.className === 'dsh-qs-contents')[0]
    curContents.props.onKeyDown({ key, preventDefault() {}, ...extra })
    tree = harness.render(internals.QuickSwitchPalette, baseProps)
    opts = findElements(tree, el => el.props?.role === 'option')
  }
  sendKey('ArrowUp')
  assert.equal(opts[1].props['aria-selected'], true)
  sendKey('ArrowUp')
  assert.equal(opts[0].props['aria-selected'], true)
  sendKey('ArrowUp')
  assert.equal(opts[3].props['aria-selected'], true, 'ArrowUp wraps to last item')

  // Typing a search query filters list and resets active index to 0
  input.props.onChange({ target: { value: 'cafe' } })
  tree = harness.render(internals.QuickSwitchPalette, baseProps)
  opts = findElements(tree, el => el.props?.role === 'option')
  assert.equal(opts.length, 1)
  assert.equal(opts[0].props['aria-selected'], true)
  assert.ok(textContent(opts[0]).includes('Refactor Café API'))

  // Enter during IME composition must NOT pick or close
  const curInput = findElements(tree, el => el.type === 'input')[0]
  curInput.props.onCompositionStart()
  sendKey('Enter')
  assert.equal(picked.length, 0, 'Enter during composition must be ignored')
  curInput.props.onCompositionEnd()
  sendKey('Enter', { nativeEvent: { isComposing: true } })
  assert.equal(picked.length, 0, 'Enter with nativeEvent.isComposing must be ignored')

  // Plain Enter picks the matched session and closes
  sendKey('Enter')
  assert.deepEqual(picked, ['s-old'])
  assert.equal(paletteStore.getSnapshot().open, false)

  // Reopening clears the previous search query synchronously on first frame
  paletteStore.set({ open: true, openSeq: 2 })
  tree = harness.render(internals.QuickSwitchPalette, baseProps)
  const reopenedInput = findElements(tree, el => el.type === 'input')[0]
  assert.equal(reopenedInput.props.value, '', 'reopening clears stale query immediately')
  const reopenedOpts = findElements(tree, el => el.props?.role === 'option')
  assert.equal(reopenedOpts.length, 4)

  // When a global panel is active, initial selection is index 0 (not 1)
  panelInfoSource.set({ activePanelId: 'plugins' })
  paletteStore.set({ open: true, openSeq: 3 })
  tree = harness.render(internals.QuickSwitchPalette, baseProps)
  const panelOpts = findElements(tree, el => el.props?.role === 'option')
  assert.equal(panelOpts[0].props['aria-selected'], true)
  assert.equal(closedCount, 0)
  harness.reset()
})

// ---------------------------------------------------------------------------
// 5. Left sidebar revealer: scroll, nested workspace expand, overflow clicks
// ---------------------------------------------------------------------------
await check('sidebar revealer expands nested collapsed workspaces, clicks overflow, and scrolls session row into view', () => {
  const data = makeSampleData('s-cur')
  assert.deepEqual(
    internals.workspaceAncestorChain(data.workspaces, 's-old'),
    ['ws-default', 'ws-sub'],
    'computes parent -> child workspace chain for tree mode',
  )
  assert.deepEqual(
    internals.workspaceAncestorChain(data.workspaces, 's-unnamed'),
    [''],
    'maps loose session to UNGROUPED_KEY',
  )

  const state = {
    parentExpanded: false,
    childExpanded: false,
    overflowExpanded: false,
    scrolled: [],
    clicks: [],
  }

  function makeFakeEl(key, attrs, onClick) {
    return {
      getAttribute(name) {
        if (name === 'data-row-key') return key
        return attrs[name] ?? null
      },
      click() {
        state.clicks.push(key)
        onClick?.()
      },
      scrollIntoView(opts) {
        state.scrolled.push({ key, opts })
      },
    }
  }

  const fakeArea = {
    querySelectorAll() {
      const els = [
        makeFakeEl('workspace:ws-default', { 'aria-expanded': String(state.parentExpanded) }, () => {
          state.parentExpanded = true
        }),
      ]
      if (state.parentExpanded) {
        els.push(
          makeFakeEl('workspace:ws-sub', { 'aria-expanded': String(state.childExpanded) }, () => {
            state.childExpanded = true
          }),
        )
      }
      if (state.parentExpanded && state.childExpanded) {
        if (!state.overflowExpanded) {
          els.push(
            makeFakeEl('overflow:ws-sub', { 'aria-expanded': 'false' }, () => {
              state.overflowExpanded = true
            }),
          )
        } else {
          els.push(makeFakeEl('session:s-old', { 'aria-selected': 'true' }))
        }
      }
      return els
    },
  }

  const prevDoc = globalThis.document
  const prevRaf = globalThis.requestAnimationFrame
  const prevCancelRaf = globalThis.cancelAnimationFrame
  const rafQueue = []
  let nextId = 1

  globalThis.document = {
    querySelector(selector) {
      return selector === '[data-sidebar-list-area]' ? fakeArea : null
    },
  }
  globalThis.requestAnimationFrame = (fn) => {
    const id = nextId++
    rafQueue.push({ id, fn })
    return id
  }
  globalThis.cancelAnimationFrame = (id) => {
    const idx = rafQueue.findIndex(item => item.id === id)
    if (idx !== -1) rafQueue.splice(idx, 1)
  }

  try {
    const revealer = internals.createSidebarRevealer()
    revealer.reveal('s-old', data.workspaces)
    let guard = 0
    while (rafQueue.length > 0 && guard < 20) {
      guard += 1
      const next = rafQueue.shift()
      next.fn()
    }
    assert.deepEqual(state.clicks, ['workspace:ws-default', 'workspace:ws-sub', 'overflow:ws-sub'])
    assert.deepEqual(state.scrolled, [{ key: 'session:s-old', opts: { block: 'nearest' } }])
  } finally {
    globalThis.document = prevDoc
    globalThis.requestAnimationFrame = prevRaf
    globalThis.cancelAnimationFrame = prevCancelRaf
  }
})

console.log(`PASS (${passed} checks)`)
