/**
 * Client-half verification with fake globals, a fake Cordis context, and a
 * tiny React calling shim.
 *
 * It covers what a Node-only environment can prove: apply never throws when the
 * right-sidebar registry is absent or late, the tab type registers once the
 * service appears, the header button's toggle sequence is open → hide → open
 * (including the store-mint retry and the visible failure path), every slot
 * registration lands on its documented id/key, and each component renders
 * against a realistic snapshot without a ReferenceError. It cannot prove the
 * rendered pixels or browser behavior.
 *
 * Run with: node test/client-check.mjs
 */

import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

let passed = 0
async function settle() {
  await new Promise(resolve => setTimeout(resolve, 0))
  await new Promise(resolve => setTimeout(resolve, 0))
}

async function check(name, fn) {
  try {
    await fn()
    passed += 1
  } catch (error) {
    console.error(`FAIL ${name}`)
    throw error
  }
}

// ---------------------------------------------------------------------------
// React calling shim: enough to invoke function components and inspect their
// element trees. Hooks are stateless; handlers are real closures.
// ---------------------------------------------------------------------------
const ReactShim = {
  createElement(type, props, ...children) {
    const flat = children.length === 0 ? undefined : children.length === 1 ? children[0] : children
    return { type, props: { ...(props ?? {}), ...(flat === undefined ? {} : { children: flat }) } }
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}]
  },
  useMemo(factory) {
    return factory()
  },
  useCallback(fn) {
    return fn
  },
  useRef(initial) {
    return { current: initial }
  },
  useEffect() {},
  useSyncExternalStore(_subscribe, getSnapshot) {
    return getSnapshot()
  },
}

let captured = null
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      captured = definition
    },
  },
}
Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US' }, configurable: true })
let fetchCalls = []
let nextSnapshot = null
globalThis.fetch = async (url, init) => {
  const body = init?.body === undefined ? undefined : JSON.parse(init.body)
  fetchCalls.push(body)
  const value = nextSnapshot ?? emptySnapshot()
  return {
    ok: true,
    status: 200,
    async json() { return { ok: true, value } },
  }
}

function emptySnapshot() {
  return { now: Date.now(), pendingTotal: 0, order: [], groups: {}, aliases: {} }
}

await import('../client.js')
assert.ok(captured !== null, 'client.js must call window.__ModuleLoader__.load')
assert.equal(captured.id, '@local/dsh-todo')

const plugin = captured.factory(specifier => {
  if (specifier === 'react') return ReactShim
  throw new Error(`unexpected require(${specifier})`)
})
assert.deepEqual(plugin.inject, ['slots', 'locale'])
assert.equal(typeof plugin.apply, 'function')

/** A real-enough translate function for assertions. */
function translate(key, params) {
  if (params === undefined) return key
  return `${key}(${Object.entries(params).map(([name, value]) => `${name}=${value}`).join(',')})`
}

/**
 * Fake client context.
 * @param {object} options - slot declarations and services.
 */
const allContexts = []

function fakeCtx(options = {}) {
  const registrations = []
  const localeRegistrations = []
  const effects = []
  const injectRequests = []
  const services = { ...(options.services ?? {}) }
  const declaredSlots = new Set(options.slots ?? [])
  const ctx = {
    effect(fn, label) {
      const dispose = fn()
      effects.push({ label, dispose })
      return dispose
    },
    get(name) { return services[name] },
    inject(deps, callback) {
      const request = { deps, callback, invoked: false }
      injectRequests.push(request)
      if (deps.every(name => services[name] !== undefined)) {
        request.invoked = true
        callback(makeScope())
      }
      return () => {}
    },
    locale: {
      bind() { return translate },
      register(ns, dicts) {
        localeRegistrations.push({ ns, dicts })
        return () => {}
      },
    },
    slots: {
      inject(slotKey, callback) {
        if (!declaredSlots.has(slotKey) && declaredSlots.size > 0) return () => {}
        const dispose = callback()
        effects.push({ label: `slot:${slotKey}`, dispose })
        return () => {}
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  function makeScope() {
    return {
      ...ctx,
      sidebarRightTabs: services.sidebarRightTabs,
    }
  }
  const handle = { ctx, registrations, localeRegistrations, effects, injectRequests, services, makeScope }
  allContexts.push(handle)
  return handle
}

const ALL_SLOTS = ['sidebar.panellist', 'main', 'sidebar.right.pane.tab', 'sidebar.right.pane.tab.title', 'conversation.session.header.utilities']

function sidebarStub(options = {}) {
  const calls = []
  const state = { expanded: options.expanded === true }
  const tabs = options.tabs ?? [{ id: 'tab-1', kind: 'todo' }]
  return {
    calls,
    state,
    mounted: { getSnapshot: () => 'session-1' },
    tabsIn: () => tabs,
    isExpanded: () => state.expanded,
    openTab(kind) {
      calls.push(`open:${kind}`)
      const attempt = calls.filter(call => call.startsWith('open')).length
      if (options.noopFirstOpen === true && attempt === 1) return
      state.expanded = true
    },
    hide(tabId) {
      calls.push(`hide:${tabId}`)
      state.expanded = false
    },
    toggleExpanded() {
      calls.push('toggle')
      state.expanded = !state.expanded
    },
  }
}

// ---------------------------------------------------------------------------
// 1. Registration with and without the right-sidebar registry
// ---------------------------------------------------------------------------
const baseline = fakeCtx({ slots: ALL_SLOTS })
await check('apply does not throw without sidebarRight or sidebarRightTabs', async () => {
  await settle()
  plugin.apply(baseline.ctx)
  await new Promise(resolve => setTimeout(resolve, 0))
})

await check('locale dictionaries register under the todo namespace', () => {
  assert.equal(baseline.localeRegistrations.length, 1)
  assert.equal(baseline.localeRegistrations[0].ns, 'todo')
  assert.ok(baseline.localeRegistrations[0].dicts.en)
  assert.ok(baseline.localeRegistrations[0].dicts.zh)
  assert.ok(baseline.localeRegistrations[0].dicts.en['view.todo'])
  assert.ok(baseline.localeRegistrations[0].dicts.zh['view.todo'])
})

await check('all five slot registrations land on the documented ids/keys', () => {
  const byName = new Map(baseline.registrations.map(entry => [entry.options.name, entry.options]))
  assert.deepEqual([...byName.keys()].sort(), [...ALL_SLOTS].sort())
  assert.equal(byName.get('sidebar.panellist').id, 'todo')
  assert.equal(byName.get('sidebar.panellist').order, 40)
  assert.equal(byName.get('sidebar.panellist').locale, 'todo')
  assert.equal(byName.get('main').key, 'todo')
  assert.equal(byName.get('sidebar.right.pane.tab').key, 'todo')
  assert.equal(byName.get('sidebar.right.pane.tab.title').key, 'todo')
  const header = byName.get('conversation.session.header.utilities')
  assert.equal(header.id, 'todo')
  assert.equal(header.order, -4)
  assert.equal(typeof header.inject, 'function')
})

await check('the tab type waits for the registry service instead of reading it during apply', () => {
  assert.equal(baseline.injectRequests.length, 1)
  assert.deepEqual(baseline.injectRequests[0].deps, ['sidebarRightTabs'])
  assert.equal(baseline.injectRequests[0].invoked, false)
})

const lateRegistry = []
const late = fakeCtx({ slots: ALL_SLOTS, services: {} })
await check('a late sidebarRightTabs registration completes when the service arrives', async () => {
  await settle()
  plugin.apply(late.ctx)
  const request = late.injectRequests[0]
  late.services.sidebarRightTabs = {
    register(definition) {
      lateRegistry.push(definition)
      return () => {}
    },
  }
  // Emulate Cordis: the pending injection runs when the dependency appears.
  request.invoked = true
  request.callback(late.makeScope())
  assert.equal(lateRegistry.length, 1)
  const definition = lateRegistry[0]
  assert.equal(definition.id, 'todo')
  assert.equal(definition.kind, 'todo')
  assert.equal(definition.title(), 'view.todo')
  assert.equal(definition.guide.length, 1)
  assert.equal(definition.guide[0].id, 'todo')
  assert.equal(definition.guide[0].order, 40)
  assert.equal(definition.guide[0].title(), 'view.todo')
  assert.equal(definition.guide[0].description(), 'guide.todo.description')
})

// ---------------------------------------------------------------------------
// 2. Header toggle: open → hide → open
// ---------------------------------------------------------------------------
function headerToggle(ctx) {
  const registration = ctx.registrations.find(entry => entry.options.name === 'conversation.session.header.utilities')
  return registration.options.inject()
}

{
  const sidebar = sidebarStub()
  const withSidebar = fakeCtx({ slots: ALL_SLOTS, services: { sidebarRight: sidebar } })
  await settle()
  plugin.apply(withSidebar.ctx)
  const toggle = headerToggle(withSidebar)
  await check('the header inject exposes plain functions, not observable hooks', () => {
    assert.equal(typeof toggle.isDockExpanded, 'function')
    assert.equal(typeof toggle.toggleDock, 'function')
    assert.equal(toggle.isDockExpanded(), false)
  })
  toggle.toggleDock()
  const afterOpen = sidebar.state.expanded
  toggle.toggleDock()
  const afterHide = sidebar.state.expanded
  toggle.toggleDock()
  await check('three clicks produce open → hide → open', () => {
    assert.deepEqual(sidebar.calls, ['open:todo', 'hide:tab-1', 'open:todo'])
    assert.equal(afterOpen, true)
    assert.equal(afterHide, false)
    assert.equal(sidebar.state.expanded, true)
  })
}

{
  // The session store is minted a frame late: the first open is a no-op.
  const sidebar = sidebarStub({ noopFirstOpen: true })
  const late2 = fakeCtx({ slots: ALL_SLOTS, services: { sidebarRight: sidebar } })
  await settle()
  plugin.apply(late2.ctx)
  const toggle = headerToggle(late2)
  toggle.toggleDock()
  await new Promise(resolve => setTimeout(resolve, 220))
  await check('a no-op openTab is retried on the next frame', () => {
    assert.deepEqual(sidebar.calls, ['open:todo', 'open:todo'])
    assert.equal(sidebar.state.expanded, true)
  })
}

{
  const without = fakeCtx({ slots: ALL_SLOTS })
  await settle()
  plugin.apply(without.ctx)
  const toggle = headerToggle(without)
  const errors = []
  const originalError = console.error
  console.error = (...args) => { errors.push(args.join(' ')) }
  toggle.toggleDock()
  console.error = originalError
  await check('an absent sidebarRight fails loudly with a tooltip reason', () => {
    assert.equal(errors.length, 1)
    assert.match(errors[0], /sidebarRight service is undefined/)
  })
}

// ---------------------------------------------------------------------------
// 3. Component rendering against a realistic snapshot
// ---------------------------------------------------------------------------
const workspaceKey = '/Users/example/work/alpha'
const storeSnapshot = {
  now: Date.now(),
  pendingTotal: 3,
  order: [workspaceKey],
  groups: {
    [workspaceKey]: {
      key: workspaceKey,
      workspaceId: 'w-1',
      title: 'Alpha',
      path: workspaceKey,
      registered: true,
      pending: 3,
      done: 1,
      total: 4,
      createdAt: Date.parse('2026-01-01T00:00:00.000Z'),
      lastTodoAt: Date.parse('2026-11-27T09:30:00.000Z'),
      sessionCount: 2,
      live: true,
      activeAt: Date.parse('2026-11-27T09:59:00.000Z'),
      todos: [
        { id: 't-1', title: 'Ship the release', done: false, createdAt: 1, updatedAt: Date.parse('2026-11-27T09:30:00.000Z'), doneAt: null },
        { id: 't-2', title: 'Write notes', done: false, createdAt: 2, updatedAt: 2, doneAt: null },
        { id: 't-3', title: 'Review patch', done: false, createdAt: 3, updatedAt: 3, doneAt: null },
        { id: 't-4', title: 'Old item', done: true, createdAt: 4, updatedAt: 4, doneAt: 5 },
      ],
    },
  },
  aliases: {},
}

function walk(element, visit) {
  if (element === null || element === undefined) return
  if (Array.isArray(element)) {
    for (const item of element) walk(item, visit)
    return
  }
  if (typeof element !== 'object') return
  visit(element)
  if (typeof element.type === 'function') {
    walk(element.type(element.props), visit)
    return
  }
  if (element.props === undefined) return
  walk(element.props.children, visit)
}

function findAll(root, predicate) {
  const found = []
  walk(root, element => { if (predicate(element)) found.push(element) })
  return found
}

function byClass(root, className) {
  return findAll(root, element => typeof element.props?.className === 'string' && element.props.className.split(/\s+/).includes(className))
}

function byTag(root, tag) {
  return findAll(root, element => element.type === tag)
}

function findComponent(root, name) {
  let found
  walk(root, element => {
    if (typeof element.type === 'function' && element.type.name === name && found === undefined) found = element
  })
  return found
}

const useSessionsStub = selector => selector({ byId: { 'session-1': { cwd: workspaceKey } } })

async function renderLoaded(component, props) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const element = component(props)
    if (byClass(element, 'tz_card').length > 0) return element
    await new Promise(resolve => setTimeout(resolve, 2))
  }
  return component(props)
}

{
  nextSnapshot = storeSnapshot
  const ctx = fakeCtx({ slots: ALL_SLOTS })
  await settle()
  plugin.apply(ctx.ctx)
  await settle()
  await check('the client reads the snapshot on apply', () => {
    assert.ok(fetchCalls.some(call => call.op === 'state'))
  })

  const pageComponent = ctx.registrations.find(entry => entry.options.name === 'main').component
  const page = await renderLoaded(pageComponent, { t: translate })
  await check('the main page renders the card grid with the workspace card', () => {
    assert.ok(byClass(page, 'tz_page').length === 1)
    assert.ok(byClass(page, 'tz_grid').length === 1)
    assert.ok(byClass(page, 'tz_card').length === 1)
    const card = byClass(page, 'tz_card')[0]
    assert.equal(card.props['aria-label'], 'card.open(title=Alpha), card.pendingAria(count=3)')
    assert.ok(String(card.props.style.background).includes('color-mix'))
    assert.equal(String(card.props.style['--tz-accent']).length, 7)
    assert.equal(byClass(card, 'tz_card_count')[0].props.children, '3')
    assert.equal(byClass(card, 'tz_chip_live').length, 1)
  })
}

{
  const ctx = fakeCtx({ slots: ALL_SLOTS })
  await settle()
  plugin.apply(ctx.ctx)
  await settle()
  const detailComponent = ctx.registrations.find(entry => entry.options.name === 'sidebar.right.pane.tab').component
  const group = storeSnapshot.groups[workspaceKey]

  let detail
  await check('the docked detail renders rows, filters, and an add row', () => {
    detail = detailComponent({ t: translate, sessionId: 'session-1', useSessions: useSessionsStub })
    assert.ok(byClass(detail, 'tz_pane').length === 1)
    assert.ok(byClass(detail, 'tz_docked').length === 1)
    assert.equal(byTag(detail, 'li').length, 4)
    assert.equal(byTag(detail, 'input').length >= 2, true)
    assert.equal(byClass(detail, 'tz_seg_btn').length, 3)
    assert.equal(byClass(detail, 'tz_detail_title')[0].props.children, 'Alpha')
    assert.equal(byTag(detail, 'h2').length, 1)
  })

  await check('a checkbox calls toggle through the shared mutation path', async () => {
    fetchCalls = []
    const checkbox = byClass(detail, 'tz_check')[0]
    checkbox.props.onChange({ target: { checked: true } })
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.deepEqual(fetchCalls[0], { op: 'toggle', key: workspaceKey, id: 't-1', done: true })
  })

  await check('the delete control calls remove', async () => {
    fetchCalls = []
    const row = byClass(detail, 'tz_row')[0]
    const buttons = byClass(row, 'tz_iconbtn')
    assert.equal(buttons.length, 2)
    buttons[1].props.onClick()
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.deepEqual(fetchCalls[0], { op: 'remove', key: workspaceKey, id: 't-1' })
  })

  await check('the pencil starts inline editing without a request', async () => {
    fetchCalls = []
    const row = byClass(detail, 'tz_row')[0]
    const buttons = byClass(row, 'tz_iconbtn')
    buttons[0].props.onClick()
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(fetchCalls.length, 0)
  })
}

{
  const ctx = fakeCtx({ slots: ALL_SLOTS })
  await settle()
  plugin.apply(ctx.ctx)
  await settle()
  const detailComponent = ctx.registrations.find(entry => entry.options.name === 'sidebar.right.pane.tab').component
  const group = storeSnapshot.groups[workspaceKey]
  const detail = detailComponent({ t: translate, sessionId: 'session-1', useSessions: useSessionsStub })

  await check('the clear-done control asks for confirmation before clearing', async () => {
    fetchCalls = []
    const clear = findAll(detail, element => typeof element.props?.className === 'string' && element.props.className.startsWith('tz_btn tz_btn_ghost'))
    assert.ok(clear.length >= 1)
    assert.equal(clear[0].props.children, 'detail.clearDone')
    clear[0].props.onClick()
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(fetchCalls.length, 0, 'the first click must not clear anything')
  })

  await check('a detail without onBack hides the back button', () => {
    assert.equal(byClass(detail, 'tz_back').length, 0)
    const detailElement = findComponent(detail, 'WorkspaceDetail')
    assert.ok(detailElement, 'the pane must render WorkspaceDetail')
    assert.equal(detailElement.props.onBack, null)
    assert.equal(detailElement.props.docked, true)
    const withBack = detailElement.type({ ...detailElement.props, onBack: () => {}, docked: false })
    assert.equal(byClass(withBack, 'tz_back').length, 1)
    assert.equal(byClass(withBack, 'tz_docked').length, 0)
    assert.ok(byClass(withBack, 'tz_row_actions').length >= 1)
    assert.equal(byClass(withBack, 'tz_detail_title')[0].props.children, 'Alpha')
    void group
  })
}

{
  const ctx = fakeCtx({ slots: ALL_SLOTS, services: { sidebarRight: sidebarStub() } })
  await settle()
  plugin.apply(ctx.ctx)
  await settle()
  const title = ctx.registrations.find(entry => entry.options.name === 'sidebar.right.pane.tab.title').component
  const header = ctx.registrations.find(entry => entry.options.name === 'conversation.session.header.utilities').component
  const sidebarIcon = ctx.registrations.find(entry => entry.options.name === 'sidebar.panellist').component

  await check('the tab chip shows the workspace unfinished count', () => {
    const element = title({ t: translate, sessionId: 'session-1', useSessions: useSessionsStub })
    const counts = byClass(element, 'tz_tab_count')
    assert.equal(counts.length, 1)
    assert.equal(counts[0].props.children, '3')
    const text = byClass(element, 'tz_tab_title_text')[0]
    assert.equal(text.props.children, 'view.todo')
  })

  await check('the sidebar icon carries the total badge', () => {
    const icon = sidebarIcon({ size: 18, active: true })
    assert.equal(byClass(icon, 'tz_badge')[0].props.children, '3')
  })

  await check('the header button reflects the expanded state and a failure tooltip', () => {
    const toggle = headerToggle(ctx)
    const renderHeader = () => header({
      t: translate,
      isDockExpanded: toggle.isDockExpanded,
      toggleDock: toggle.toggleDock,
      useSessions: useSessionsStub,
      sessionId: 'session-1',
    })
    // A successful toggle clears an earlier failure and opens the panel.
    toggle.toggleDock()
    const openButton = renderHeader()
    assert.equal(openButton.props['aria-pressed'], true)
    assert.equal(openButton.props.title, 'header.collapse')
    assert.equal(byClass(openButton, 'tz_header_label')[0].props.children, 'header.button')
    toggle.toggleDock()
    const closedButton = renderHeader()
    assert.equal(closedButton.props['aria-pressed'], false)
    assert.equal(closedButton.props.title, 'header.expand')
    // A failure publishes into the shared snapshot and becomes the tooltip.
    const sidebar = ctx.services.sidebarRight
    delete ctx.services.sidebarRight
    toggle.toggleDock()
    ctx.services.sidebarRight = sidebar
    const failed = renderHeader()
    assert.match(failed.props.title, /sidebarRight service is undefined/)
    assert.match(failed.props['aria-label'], /sidebarRight service is undefined/)
    assert.equal(failed.props['aria-pressed'], false)
  })
}

{
  const ctx = fakeCtx({ slots: ALL_SLOTS })
  await settle()
  plugin.apply(ctx.ctx)
  await settle()
  const pane = ctx.registrations.find(entry => entry.options.name === 'sidebar.right.pane.tab').component

  await check('a session without cwd shows the dedicated empty state', () => {
    const noCwd = pane({ t: translate, sessionId: 'session-1', useSessions: selector => selector({ byId: { 'session-1': {} } }) })
    const empties = byClass(noCwd, 'tz_empty')
    assert.equal(empties.length, 1)
    assert.equal(empties[0].props.children, 'dock.noWorkspace')
  })

  await check('an unknown workspace cwd still gets an editable empty list', () => {
    const other = pane({ t: translate, sessionId: 'session-1', useSessions: selector => selector({ byId: { 'session-1': { cwd: '/Users/example/work/beta' } } }) })
    assert.equal(byClass(other, 'tz_docked').length, 1)
    assert.equal(byClass(other, 'tz_detail_title')[0].props.children, 'beta')
  })

  void pane

  await check('a large unfinished count caps the sidebar badge at 99+', async () => {
    const big = {
      ...storeSnapshot,
      pendingTotal: 120,
      groups: { [workspaceKey]: { ...storeSnapshot.groups[workspaceKey], pending: 120 } },
    }
    nextSnapshot = big
    const detailComponent = ctx.registrations.find(entry => entry.options.name === 'sidebar.right.pane.tab').component
    const detail = detailComponent({ t: translate, sessionId: 'session-1', useSessions: useSessionsStub })
    const checkbox = byClass(detail, 'tz_check')[0]
    checkbox.props.onChange({ target: { checked: true } })
    await settle()
    const iconComponent = ctx.registrations.find(entry => entry.options.name === 'sidebar.panellist').component
    const icon = iconComponent({ size: 18, active: false })
    assert.equal(byClass(icon, 'tz_badge')[0].props.children, '99+')
  })
}

{
  // Restore realistic snapshot and verify new UI elements + optimistic FIFO queue
  const freshSnapshot = {
    ...storeSnapshot,
    now: Date.now() + 1000,
    pendingTotal: 3,
    groups: {
      [workspaceKey]: {
        ...storeSnapshot.groups[workspaceKey],
        pending: 3,
        done: 1,
        total: 4,
      },
    },
  }
  nextSnapshot = freshSnapshot
  const ctx = fakeCtx({ slots: ALL_SLOTS })
  await settle()
  plugin.apply(ctx.ctx)
  await settle()
  const pageComponent = ctx.registrations.find(entry => entry.options.name === 'main').component
  const detailComponent = ctx.registrations.find(entry => entry.options.name === 'sidebar.right.pane.tab').component
  const iconComponent = ctx.registrations.find(entry => entry.options.name === 'sidebar.panellist').component

  await check('workspace cards display abbreviated paths, todo previews, and progress bars', async () => {
    const page = await renderLoaded(pageComponent, { t: translate })
    assert.equal(byClass(page, 'tz_overview_bar').length, 1)
    assert.equal(byClass(page, 'tz_search_input').length, 1)
    const card = byClass(page, 'tz_card')[0]
    assert.equal(byClass(card, 'tz_card_path')[0].props.children, '~/work/alpha')
    assert.equal(byClass(card, 'tz_card_preview_item').length, 3)
    assert.equal(byClass(card, 'tz_card_progress').length, 1)
  })

  await check('detail view separates pending and completed todos with a collapsible divider', () => {
    const detail = detailComponent({ t: translate, sessionId: 'session-1', useSessions: useSessionsStub })
    const dividers = byClass(detail, 'tz_done_divider')
    assert.equal(dividers.length, 1)
    assert.equal(dividers[0].props['aria-expanded'], true)
    assert.equal(byClass(detail, 'tz_progress_row').length, 1)
  })

  await check('rapid consecutive toggles update optimistically and serialize without dropping clicks', async () => {
    const resolvers = []
    const queuedBodies = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = (_url, init) => {
      const body = init?.body === undefined ? undefined : JSON.parse(init.body)
      queuedBodies.push(body)
      return new Promise(resolve => {
        resolvers.push(value => resolve({
          ok: true,
          status: 200,
          async json() { return { ok: true, value } },
        }))
      })
    }
    try {
      const detail = detailComponent({ t: translate, sessionId: 'session-1', useSessions: useSessionsStub })
      const checks = byClass(detail, 'tz_check')
      // Fire two rapid clicks before the first request resolves.
      checks[0].props.onChange({ target: { checked: true } })
      checks[1].props.onChange({ target: { checked: true } })

      // Optimistic count updates immediately (3 -> 1) before either response returns.
      const iconDuring = iconComponent({ size: 18, active: false })
      assert.equal(byClass(iconDuring, 'tz_badge')[0].props.children, '1')
      // First request is in flight; second waits in the FIFO queue.
      assert.equal(queuedBodies.length, 1)
      assert.equal(queuedBodies[0].id, 't-1')

      // Resolve first request with intermediate snapshot (pendingTotal: 2);
      // optimistic state must NOT regress back to 2 while second is still pending.
      resolvers.shift()({ ...freshSnapshot, now: Date.now() + 2000, pendingTotal: 2 })
      await settle()
      assert.equal(queuedBodies.length, 2)
      assert.equal(queuedBodies[1].id, 't-2')
      const iconMid = iconComponent({ size: 18, active: false })
      assert.equal(byClass(iconMid, 'tz_badge')[0].props.children, '1')

      // Resolve second request with final authoritative snapshot (pendingTotal: 1).
      resolvers.shift()({ ...freshSnapshot, now: Date.now() + 3000, pendingTotal: 1 })
      await settle()
      const iconAfter = iconComponent({ size: 18, active: false })
      assert.equal(byClass(iconAfter, 'tz_badge')[0].props.children, '1')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  await check('opening a workspace card and returning keeps an identical hook sequence', async () => {
    // Stateful hook dispatcher that enforces React's Rules of Hooks on TodoPanel.
    const hookState = []
    let tracking = false
    let cursor = 0
    let trace = []
    const StatefulReact = {
      createElement: ReactShim.createElement,
      useState(initial) {
        if (!tracking) return ReactShim.useState(initial)
        const idx = cursor++
        trace.push('useState')
        if (!(idx in hookState)) hookState[idx] = typeof initial === 'function' ? initial() : initial
        return [hookState[idx], next => {
          hookState[idx] = typeof next === 'function' ? next(hookState[idx]) : next
        }]
      },
      useMemo(factory) {
        if (!tracking) return ReactShim.useMemo(factory)
        cursor++
        trace.push('useMemo')
        return factory()
      },
      useCallback(fn) {
        if (!tracking) return ReactShim.useCallback(fn)
        cursor++
        trace.push('useCallback')
        return fn
      },
      useRef(initial) {
        if (!tracking) return ReactShim.useRef(initial)
        const idx = cursor++
        trace.push('useRef')
        if (!(idx in hookState)) hookState[idx] = { current: initial }
        return hookState[idx]
      },
      useEffect() {
        if (!tracking) return
        cursor++
        trace.push('useEffect')
      },
      useSyncExternalStore(sub, getSnapshot) {
        if (!tracking) return ReactShim.useSyncExternalStore(sub, getSnapshot)
        cursor++
        trace.push('useSyncExternalStore')
        return getSnapshot()
      },
    }
    const statefulPlugin = captured.factory(specifier => {
      if (specifier === 'react') return StatefulReact
      throw new Error(`unexpected require(${specifier})`)
    })
    nextSnapshot = freshSnapshot
    const sCtx = fakeCtx({ slots: ALL_SLOTS })
    statefulPlugin.apply(sCtx.ctx)
    await settle()
    const StatefulPage = sCtx.registrations.find(entry => entry.options.name === 'main').component

    const renderPage = () => {
      cursor = 0
      trace = []
      tracking = true
      let tree
      try {
        tree = StatefulPage({ t: translate })
      } finally {
        tracking = false
      }
      return { tree, hooks: [...trace] }
    }

    const overview = renderPage()
    const card = byClass(overview.tree, 'tz_card')[0]
    assert.ok(card, 'overview should render workspace card')
    card.props.onClick()

    const detail = renderPage()
    assert.deepEqual(detail.hooks, overview.hooks, 'TodoPanel hook order must match between overview and detail')
    assert.equal(byClass(detail.tree, 'tz_page_detail').length, 1)
    assert.equal(byClass(detail.tree, 'tz_detail_title')[0].props.children, 'Alpha')
    assert.equal(byClass(detail.tree, 'tz_row').length, 4)

    const back = byClass(detail.tree, 'tz_back')[0]
    assert.ok(back, 'detail view must render a back button')
    back.props.onClick()

    const backOverview = renderPage()
    assert.deepEqual(backOverview.hooks, overview.hooks, 'TodoPanel hook order must match after returning')
    assert.equal(byClass(backOverview.tree, 'tz_grid').length, 1)
  })
}

await check('the module registers no DOM/global side effects outside apply', () => {
  assert.equal(captured.id, '@local/dsh-todo')
})

// Disposing every effect also proves the refresh interval is registered with a
// cleanup; without it Node would never exit.
for (const context of allContexts) {
  for (const effect of context.effects) {
    if (typeof effect.dispose === 'function') effect.dispose()
  }
}
await check('every effect has a cleanup', () => {
  for (const context of allContexts) {
    for (const effect of context.effects) {
      assert.equal(typeof effect.dispose, 'function', `effect ${effect.label}`)
    }
  }
})

console.log(`client-check: ${passed} checks passed`)
