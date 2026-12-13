/**
 * Regression tests covering bugs 2, 3, 4, and 5:
 * - Bug 2: `agent/turn-stopping` fires and settles strictly before `turn/end`
 *   on both completed and errored turns so workspace diffs land in the finished
 *   turn rather than on the next prompt.
 * - Bug 3: an inactive ACP session whose turn finishes off-screen clears the
 *   stale cached `running` state and flips to `completed` (green unread dot).
 * - Bug 4 & 5: multi-host locked merge (`sessions.json` + `.lock` + tombstones
 *   + corrupt backups), startup retry backoff, `mountChain` non-empty handoff,
 *   `resolveAgent` error propagation (`session/writer-held`), `sessionData`
 *   headless restore, and preserved config/identity across failed prompts or
 *   empty reconnects.
 *
 * Run: node test/bugfix-regression-test.mjs
 */

import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, PassThrough } from 'node:stream'
import vm from 'node:vm'
import { apply as applyHostPlugin } from '../index.js'
import { AcpManager } from '../lib/manager.js'

const NODE = process.execPath
const CLIENT_PATH = new URL('../client.js', import.meta.url)
const ACP_SDK_URL = import.meta.resolve('@agentclientprotocol/sdk')

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ok   ${label}`)
    return
  }
  failures += 1
  console.log(`  FAIL ${label}${detail === undefined ? '' : ` — ${detail}`}`)
}

async function waitUntil(predicate, { timeoutMs = 5000, stepMs = 20 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return true
    await new Promise(resolve => setTimeout(resolve, stepMs))
  }
  return predicate()
}

function makeHarnessContext(work, { onSerial, controller, sessionData, sessionController, sessionTitle, workspaceRegistry } = {}) {
  const events = new Map()
  const sessions = new Map()
  const agents = new Map()
  const listeners = new Map()
  const loggers = { info: [], warn: [], error: [], debug: [] }
  const logger = {
    info: m => loggers.info.push(String(m)),
    warn: m => loggers.warn.push(String(m)),
    error: m => loggers.error.push(String(m)),
    debug: m => loggers.debug.push(String(m)),
  }

  function makeSession(id) {
    if (!events.has(id)) events.set(id, [])
    const list = events.get(id)
    const session = {
      id,
      header: { id, cwd: work, version: 4, createdAt: Date.now() },
      append(type, data) {
        const event = { type, seq: list.length, time: Date.now(), data }
        list.push(event)
        return event
      },
      readEvents: async (from = 0) => list.slice(from),
      snapshotEvents: (from = 0) => list.slice(from),
    }
    sessions.set(id, session)
    return session
  }

  const ctx = {
    sessions: {
      get: id => sessions.get(id),
      list: () => [...sessions.values()],
      flush: async () => true,
      prepare: (data, opts) => ({ id: data.id, header: data.header, restoredWith: opts, append: makeSession(data.id).append }),
      enter: () => () => {},
      announce: () => {},
    },
    agents: {
      get: id => agents.get(id),
      list: () => [...agents.values()],
      turnBoundaryOf: (session) => {
        const list = events.get(session.id) ?? []
        let lastTurn = 0
        let openTurnStartSeq = null
        for (const [index, event] of list.entries()) {
          if (event.type === 'turn/start') openTurnStartSeq = index
          if (event.type === 'turn/end') {
            lastTurn = Math.max(lastTurn, Number(event.data.turn) || 0)
            openTurnStartSeq = null
          }
        }
        return { lastTurn, openTurnStartSeq }
      },
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(fn)
      return () => { listeners.get(event)?.delete(fn) }
    },
    get: (name) => {
      if (name === 'workingDirectory') return { get: () => work, defaultDirectory: work }
      if (name === 'sessionController') return controller ?? sessionController
      if (name === 'sessionData') return sessionData
      if (name === 'sessionTitle') return sessionTitle
      if (name === 'workspaceRegistry') return workspaceRegistry
      return undefined
    },
    emit: () => {},
    serial: onSerial
      ? async (target, eventName, payload) => onSerial(target, eventName, payload, events)
      : undefined,
  }

  async function dispatchSerial(eventName, payload) {
    for (const fn of [...(listeners.get(eventName) ?? [])]) await fn(payload)
  }

  async function dispatchWaterfall(eventName, payload, initial = []) {
    const fns = [...(listeners.get(eventName) ?? [])]
    let index = 0
    const next = async () => {
      if (index >= fns.length) return initial
      const fn = fns[index++]
      return fn(payload, next)
    }
    return next()
  }

  return { ctx, events, agents, listeners, makeSession, loggers, logger, dispatchSerial, dispatchWaterfall }
}

/** Tiny synchronous React + slot + fetch harness for driving `client.js`. */
async function mountClientBundle(fetchImpl, { primitives, basePath } = {}) {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const prevWindow = globalThis.window
  const prevDocument = globalThis.document
  const prevFetch = globalThis.fetch

  const styles = []
  const intervals = []
  const windowListeners = new Map()
  const docListeners = new Map()
  let registeredPlugin

  const fakeWindow = {
    innerWidth: 1280,
    ...(basePath === undefined ? {} : { __DSH_BASE_PATH__: basePath }),
    setInterval(fn, ms) {
      const entry = { fn, ms, cleared: false }
      intervals.push(entry)
      return entry
    },
    clearInterval(entry) {
      if (entry) entry.cleared = true
    },
    setTimeout,
    clearTimeout,
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set())
      windowListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      windowListeners.get(type)?.delete(fn)
    },
    __ModuleLoader__: {
      load(mod) {
        registeredPlugin = mod
      },
    },
  }

  const fakeDocument = {
    visibilityState: 'hidden',
    activeElement: null,
    head: { append: el => styles.push(el) },
    createElement: () => ({
      textContent: '',
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = v },
      remove() {},
    }),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set())
      docListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn)
    },
  }

  globalThis.window = fakeWindow
  globalThis.document = fakeDocument
  globalThis.fetch = fetchImpl

  // Lightweight React hooks runtime for mounting single components and flushing effects.
  function createReactHarness() {
    let activeComponent = null
    let hookIndex = 0
    const instances = new Set()

    function ensureSlot(inst, idx, init) {
      if (inst.hooks.length <= idx) inst.hooks[idx] = init()
      return inst.hooks[idx]
    }

    function depsEqual(prevDeps, deps) {
      return prevDeps !== undefined
        && deps !== undefined
        && deps.length === prevDeps.length
        && deps.every((d, i) => Object.is(d, prevDeps[i]))
    }

    const React = {
      Fragment: Symbol('Fragment'),
      createElement(type, props, ...children) {
        return { type, props: { ...(props ?? {}), children } }
      },
      useState(initial) {
        const inst = activeComponent
        const idx = hookIndex++
        const slot = ensureSlot(inst, idx, () => ({
          value: typeof initial === 'function' ? initial() : initial,
        }))
        const setValue = (next) => {
          slot.value = typeof next === 'function' ? next(slot.value) : next
          inst.render()
        }
        return [slot.value, setValue]
      },
      useRef(initial) {
        const inst = activeComponent
        const idx = hookIndex++
        return ensureSlot(inst, idx, () => ({ current: initial }))
      },
      useCallback(fn, deps) {
        return React.useMemo(() => fn, deps)
      },
      useMemo(fn, deps) {
        const inst = activeComponent
        const idx = hookIndex++
        const slot = ensureSlot(inst, idx, () => ({ has: false, deps: undefined, value: undefined }))
        if (!slot.has || !depsEqual(slot.deps, deps)) {
          slot.value = fn()
          slot.deps = deps
          slot.has = true
        }
        return slot.value
      },
      useEffect(fn, deps) {
        const inst = activeComponent
        const idx = hookIndex++
        const slot = ensureSlot(inst, idx, () => ({ deps: undefined, cleanup: undefined, fn: undefined }))
        const changed = slot.deps === undefined
          || deps === undefined
          || !depsEqual(slot.deps, deps)
        if (changed) {
          slot.pending = { fn, deps }
          inst.pendingEffects.push(slot)
        }
      },
      useSyncExternalStore(subscribe, getSnapshot) {
        const inst = activeComponent
        const idx = hookIndex++
        const slot = ensureSlot(inst, idx, () => ({ unsub: undefined, subscribe }))
        if (slot.unsub === undefined) {
          slot.unsub = subscribe(() => {
            if (!inst.unmounted) inst.render()
          })
          inst.cleanups.push(() => slot.unsub?.())
        }
        return getSnapshot()
      },
    }

    function mount(Component, initialProps) {
      const inst = {
        props: initialProps,
        hooks: [],
        cleanups: [],
        pendingEffects: [],
        unmounted: false,
        lastTree: undefined,
        renderCount: 0,
        render(nextProps = inst.props) {
          if (inst.unmounted) return undefined
          inst.props = nextProps
          activeComponent = inst
          hookIndex = 0
          inst.pendingEffects = []
          try {
            inst.lastTree = Component(inst.props)
            inst.renderCount += 1
          } finally {
            activeComponent = null
          }
          const effects = inst.pendingEffects.splice(0)
          for (const slot of effects) {
            const pending = slot.pending
            if (pending === undefined) continue
            slot.pending = undefined
            slot.cleanup?.()
            slot.deps = pending.deps
            const ret = pending.fn()
            slot.cleanup = typeof ret === 'function' ? ret : undefined
          }
          return inst.lastTree
        },
        unmount() {
          inst.unmounted = true
          for (const slot of inst.hooks) slot.cleanup?.()
          for (const c of inst.cleanups) c()
          instances.delete(inst)
        },
      }
      instances.add(inst)
      inst.render(initialProps)
      return inst
    }

    return { React, mount }
  }

  const reactHarness = createReactHarness()
  vm.runInThisContext(source, { filename: 'client.js' })
  const pluginDef = registeredPlugin.factory((id) => {
    if (id === 'react') return reactHarness.React
    if (id === '@deepseek-ai/dsh-client-ui-primitives' && primitives !== undefined) return primitives
    throw new Error(`unexpected client require: ${id}`)
  })

  const slotEntries = new Map()
  const slotRegisterCounts = new Map()
  const slotDropEvents = []
  const effectCleanups = []

  const mockCtx = {
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') effectCleanups.push(cleanup)
      return () => cleanup?.()
    },
    locale: {
      register: () => () => {},
      bind: () => key => key,
    },
    slots: {
      register(desc, component) {
        return { desc, component }
      },
      inject(name, factory) {
        const entry = factory()
        slotRegisterCounts.set(name, (slotRegisterCounts.get(name) ?? 0) + 1)
        if (!slotEntries.has(name)) slotEntries.set(name, [])
        const list = slotEntries.get(name)
        list.push(entry)
        return () => {
          const i = list.indexOf(entry)
          if (i !== -1) list.splice(i, 1)
          if (list.length === 0) slotDropEvents.push(name)
        }
      },
    },
  }

  pluginDef.apply(mockCtx)

  const cleanup = () => {
    for (const c of effectCleanups) c()
    globalThis.window = prevWindow
    globalThis.document = prevDocument
    globalThis.fetch = prevFetch
  }

  return {
    reactHarness,
    slotEntries,
    slotRegisterCounts,
    slotDropEvents,
    styles,
    intervals,
    pointerdownListenersCount: () => docListeners.get('pointerdown')?.size ?? 0,
    emitFocus: () => {
      for (const fn of windowListeners.get('focus') ?? []) fn()
    },
    emitVisible: () => {
      fakeDocument.visibilityState = 'visible'
      for (const fn of docListeners.get('visibilitychange') ?? []) fn()
    },
    cleanup,
  }
}

const work = await mkdtemp(join(tmpdir(), 'acp-bugfix-work-'))
const dir = await mkdtemp(join(tmpdir(), 'acp-bugfix-dir-'))
const dirB = dir
const logPath = join(work, 'agent.jsonl')
const emptyResumeFlag = join(work, 'empty-resume.flag')
const scriptedAgentPath = join(work, 'scripted-error-agent.mjs')

await writeFile(scriptedAgentPath, `#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { Readable, Writable } from 'node:stream'
import { agent, ndJsonStream } from ${JSON.stringify(ACP_SDK_URL)}

const flagPath = ${JSON.stringify(emptyResumeFlag)}
const state = { model: 'm-default', thought: 'med', mode: 'code' }
let counter = 0

function configOptions() {
  return [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: state.model,
      options: [
        { value: 'm-default', name: 'Default Model' },
        { value: 'm-pro', name: 'Pro Model' },
      ],
    },
    {
      id: 'thought_level',
      name: 'Thinking',
      category: 'thought_level',
      type: 'select',
      currentValue: state.thought,
      options: [
        { value: 'med', name: 'Medium' },
        { value: 'high', name: 'High' },
      ],
    },
  ]
}
function modes() {
  return {
    currentModeId: state.mode,
    availableModes: [
      { id: 'code', name: 'Code' },
      { id: 'architect', name: 'Architect' },
    ],
  }
}

const stream = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))
const app = agent({ name: 'scripted-error-agent' })

app.onRequest('initialize', () => ({
  protocolVersion: 1,
  agentCapabilities: { loadSession: false, sessionCapabilities: { resume: {} } },
}))

app.onRequest('session/new', () => {
  counter += 1
  return { sessionId: \`err-sess-\${process.pid}-\${counter}\`, configOptions: configOptions(), modes: modes() }
})

app.onRequest('session/resume', () => {
  if (existsSync(flagPath)) return {}
  return { configOptions: configOptions(), modes: modes() }
})

app.onRequest('session/set_config_option', ({ params }) => {
  if (params.configId === 'model') state.model = String(params.value)
  if (params.configId === 'thought_level') state.thought = String(params.value)
  return { configOptions: configOptions() }
})

app.onRequest('session/set_mode', ({ params }) => {
  state.mode = String(params.modeId)
  return {}
})

app.onRequest('session/prompt', async ({ params, client }) => {
  const promptText = params.prompt?.map(b => b.text ?? '').join('') ?? ''
  if (promptText.includes('CRASH')) {
    await client.notify('session/update', {
      sessionId: params.sessionId,
      update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'partial output before crash' } },
    })
    throw new Error('upstream model failed')
  }
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'ok' } },
  })
  return { stopReason: 'end_turn' }
})

app.connect(stream)
`)

try {
  // ===========================================================================
  // 1. Bug 2 + Bug 5: agent/turn-stopping before turn/end + error preservation
  // ===========================================================================
  console.log('1. turn-stopping hook ordering & error turn recovery')
  const serialCalls = []
  const h1 = makeHarnessContext(work, {
    async onSerial(target, eventName, payload) {
      serialCalls.push({ target, eventName, payload })
      // Defer async work like workspace-changes scanning git/files before returning.
      await new Promise(resolve => setTimeout(resolve, 15))
      payload.agent.session.append('workspace/changes', { turn: payload.turn, files: ['foo.js'] })
    },
  })
  const m1 = new AcpManager(h1.ctx, { dir, logger: h1.logger })
  await m1.load()
  await m1.saveConfig([{
    id: 'err-agent',
    name: 'Scripted Error Agent',
    command: NODE,
    args: [scriptedAgentPath],
    env: { FAKE_CONFIG_LOG: logPath },
    enabled: true,
  }])

  const sess1Id = 'sess-turn-stopping'
  h1.makeSession(sess1Id)
  await m1.attach(sess1Id, 'err-agent')
  await m1.setConfigOption(sess1Id, 'model', 'm-pro')
  await m1.setConfigOption(sess1Id, 'thought_level', 'high')
  await m1.setMode(sess1Id, 'architect')

  await m1.prompt(sess1Id, 'normal turn')
  await waitUntil(() => !m1.stateView(sess1Id).running)

  const list1 = h1.events.get(sess1Id)
  const wc1 = list1.find(e => e.type === 'workspace/changes')
  const end1 = list1.find(e => e.type === 'turn/end')
  check('turn-stopping called on completed turn', serialCalls.length === 1 && serialCalls[0].eventName === 'agent/turn-stopping')
  check('turn-stopping payload provides signal and turn 1',
    serialCalls[0]?.payload?.turn === 1 && serialCalls[0]?.payload?.signal instanceof AbortSignal)
  check('workspace/changes recorded strictly before turn/end',
    wc1 !== undefined && end1 !== undefined && wc1.seq < end1.seq,
    `wc=${wc1?.seq} end=${end1?.seq}`)

  // Trigger an ACP agent error mid-turn and verify Bug 2 + Bug 5 fixes
  await m1.prompt(sess1Id, 'please CRASH')
  await waitUntil(() => !m1.stateView(sess1Id).running)

  const wc2 = list1.filter(e => e.type === 'workspace/changes')[1]
  const end2 = list1.filter(e => e.type === 'turn/end')[1]
  const errState = m1.stateView(sess1Id)
  check('turn-stopping still fires before errored turn/end',
    wc2 !== undefined && end2 !== undefined && wc2.seq < end2.seq && end2.data.reason?.kind === 'error',
    `wc2=${wc2?.seq} end2=${end2?.seq} reason=${JSON.stringify(end2?.data?.reason)}`)
  check('errored turn clears running and sets status=error',
    errState.running === false && errState.status === 'error' && errState.attached === true)
  check('errored turn keeps model, thinking level, and mode',
    errState.modelLabel === 'Pro Model'
      && errState.configOptions?.find(o => o.id === 'thought_level')?.currentValue === 'high'
      && errState.currentModeId === 'architect',
    JSON.stringify({ modelLabel: errState.modelLabel, mode: errState.currentModeId, opts: errState.configOptions }))

  await m1.dispose()

  // Simulate empty capabilities returned on reconnect (empty-resume.flag set)
  await writeFile(emptyResumeFlag, '1')
  const h1b = makeHarnessContext(work)
  h1b.makeSession(sess1Id)
  const m1b = new AcpManager(h1b.ctx, { dir, logger: h1b.logger })
  await m1b.load()
  await m1b.prompt(sess1Id, 'normal turn after restart')
  await waitUntil(() => !m1b.stateView(sess1Id).running)
  const afterEmptyResume = m1b.stateView(sess1Id)
  check('empty reconnect preserves saved configOptions and modelLabel',
    afterEmptyResume.modelLabel === 'Pro Model'
      && afterEmptyResume.configOptions?.some(o => o.id === 'thought_level' && o.currentValue === 'high')
      && afterEmptyResume.currentModeId === 'architect',
    JSON.stringify({ modelLabel: afterEmptyResume.modelLabel, opts: afterEmptyResume.configOptions }))
  await m1b.dispose()

  // ===========================================================================
  // 2. Bug 4 & 5: Multi-host concurrent sessions.json merge, tombstones & locks
  // ===========================================================================
  console.log('2. concurrent multi-host sessions.json merge & cold resolution')
  const hA = makeHarnessContext(work)
  const hB = makeHarnessContext(work)
  hA.makeSession('sess-host-a')
  hB.makeSession('sess-host-b')
  const managerA = new AcpManager(hA.ctx, { dir, logger: hA.logger })
  const managerB = new AcpManager(hB.ctx, { dir: dirB, logger: hB.logger })
  await managerA.load()
  await managerB.load()

  // Both hosts attach their own sessions concurrently without clobbering each other.
  await Promise.all([
    managerA.attach('sess-host-a', 'err-agent'),
    managerB.attach('sess-host-b', 'err-agent'),
  ])
  const diskAfterConcurrent = JSON.parse(await readFile(join(dir, 'sessions.json'), 'utf8'))
  check('sessions.json retains previous + both concurrent host sessions',
    Boolean(diskAfterConcurrent.sessions[sess1Id]
      && diskAfterConcurrent.sessions['sess-host-a']
      && diskAfterConcurrent.sessions['sess-host-b']),
    Object.keys(diskAfterConcurrent.sessions ?? {}).join(', '))

  await managerA.syncMappings()
  check('syncMappings discovers session created by peer host', managerA.has('sess-host-b'))

  await managerB.detach('sess-host-b')
  const diskAfterDetach = JSON.parse(await readFile(join(dir, 'sessions.json'), 'utf8'))
  check('detach removes target and leaves tombstone without dropping peer sessions',
    diskAfterDetach.sessions['sess-host-b'] === undefined
      && Boolean(diskAfterDetach.sessions['sess-host-a'])
      && typeof diskAfterDetach.detached?.['sess-host-b'] === 'number')

  await managerA.syncMappings()
  check('syncMappings removes session detached by peer host', !managerA.has('sess-host-b'))

  // Re-attaching the previously detached session clears tombstone cleanly across restart.
  await managerB.attach('sess-host-b', 'err-agent')
  const diskAfterReattach = JSON.parse(await readFile(join(dir, 'sessions.json'), 'utf8'))
  check('re-attach after detach persists session and clears tombstone',
    Boolean(diskAfterReattach.sessions['sess-host-b'])
      && diskAfterReattach.detached?.['sess-host-b'] === undefined)

  await managerA.dispose()
  await managerB.dispose()

  // Corrupt sessions.json must warn and preserve a .corrupt-* backup file.
  const corruptDir = await mkdtemp(join(tmpdir(), 'acp-corrupt-'))
  try {
    await writeFile(join(corruptDir, 'sessions.json'), '{broken json')
    const hCorrupt = makeHarnessContext(work)
    const mCorrupt = new AcpManager(hCorrupt.ctx, { dir: corruptDir, logger: hCorrupt.logger })
    await mCorrupt.load()
    const files = await readdir(corruptDir)
    const backupName = files.find(name => name.startsWith('sessions.json.corrupt-'))
    const backupText = backupName === undefined ? '' : await readFile(join(corruptDir, backupName), 'utf8')
    check('corrupt sessions.json logs warning and writes backup copy',
      backupName !== undefined
        && backupText === '{broken json'
        && hCorrupt.loggers.warn.some(w => w.includes('failed to read')),
      `${files.join(', ')} | ${hCorrupt.loggers.warn.join(' | ')}`)
    await mCorrupt.dispose()
  } finally {
    await rm(corruptDir, { recursive: true, force: true })
  }

  // `sessionController.resolveAgent` error propagation (`session/writer-held`)
  const heldHarness = makeHarnessContext(work, {
    controller: {
      async resolveAgent(sessionId) {
        return { error: { code: 'session/writer-held', message: `held for ${sessionId}` } }
      },
    },
  })
  const heldManager = new AcpManager(heldHarness.ctx, { dir, logger: heldHarness.logger })
  await heldManager.load()
  let heldError
  try {
    await heldManager.prompt('sess-host-a', 'hello while locked')
  } catch (error) {
    heldError = error
  }
  check('session/writer-held surfaces error cleanly instead of falling through to broken legacy restore',
    heldError?.code === 'session/writer-held' && heldManager.has('sess-host-a'),
    `code=${heldError?.code} msg=${heldError?.message}`)
  await heldManager.dispose()

  // Headless `sessionData.open` restore path when no `sessionController` exists
  let closedSessionData = 0
  const sdHarness = makeHarnessContext(work, {
    sessionData: {
      async open(sessionId, opts) {
        check('sessionData.open called with write mode', opts?.mode === 'write')
        return {
          id: sessionId,
          header: { id: sessionId, cwd: work, version: 4, createdAt: Date.now() },
          async flush() {},
          async close() { closedSessionData += 1 },
        }
      },
    },
  })
  const sdManager = new AcpManager(sdHarness.ctx, { dir, logger: sdHarness.logger })
  await sdManager.load()
  await sdManager.prompt('sess-host-a', 'hello via sessionData restore')
  await waitUntil(() => !sdManager.stateView('sess-host-a').running)
  await sdManager.dispose()
  check('headless sessionData restore ran turn and closed handle on dispose',
    sdHarness.events.get('sess-host-a')?.some(e => e.type === 'turn/end') && closedSessionData === 1,
    `closed=${closedSessionData}`)

  // ===========================================================================
  // 3. Client bundle (`client.js`): Bug 3 off-screen transition & bootstrap retries
  // ===========================================================================
  console.log('3. client.js sidebar running->completed transition & bootstrap backoff')
  let sessionsCalls = 0
  let failSessions = true
  let failState = false
  let serverSessions = {
    'sess-offscreen': {
      backendId: 'agy',
      backendName: 'Antigravity',
      status: 'running',
      running: true,
      lastTurn: null,
      model: 'Claude Sonnet',
    },
  }
  let serverStates = {
    'sess-offscreen': {
      attached: true,
      sessionId: 'sess-offscreen',
      backendId: 'agy',
      backendName: 'Antigravity',
      running: true,
      status: 'running',
      modelLabel: 'Claude Sonnet',
    },
  }

  const client = await mountClientBundle(async (url) => {
    const path = String(url)
    if (path === '/plugin-acp/sessions') {
      sessionsCalls += 1
      if (failSessions) {
        return {
          ok: false,
          status: 503,
          async json() { return { ok: false, error: { message: 'booting' } } },
        }
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            sessions: structuredClone(serverSessions),
            backends: [{ id: 'agy', name: 'Antigravity' }],
          }
        },
      }
    }
    if (path.startsWith('/plugin-acp/state?sessionId=')) {
      const id = decodeURIComponent(path.split('sessionId=')[1])
      if (failState) {
        return {
          ok: false,
          status: 500,
          async json() { return { ok: false, error: { message: 'backend temporary error' } } },
        }
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true, state: structuredClone(serverStates[id] ?? { attached: false }) }
        },
      }
    }
    throw new Error(`unexpected fetch: ${path}`)
  })

  try {
    await new Promise(resolve => setTimeout(resolve, 20))
    const poll = client.intervals.find(entry => !entry.cleared)
    check('initial /sessions failure happened at boot', sessionsCalls === 1 && failSessions)

    // First retry happens at ~1s (NOT 30s). Simulate 1000ms elapsed and recover backend.
    failSessions = false
    const realNow = Date.now
    let fakeNow = realNow() + 1000
    Date.now = () => fakeNow
    try {
      poll.fn()
    } finally {
      Date.now = realNow
    }
    await new Promise(resolve => setTimeout(resolve, 20))
    check('bootstrap failure retried on 1s tick instead of waiting 30s', sessionsCalls === 2)

    const chainEntry = () => client.slotEntries.get('conversation.composer')?.at(-1)
    check('chain slot elects ACP composer without dropping contributor count to zero',
      chainEntry()?.desc.select({ sessionId: 'sess-offscreen' })?.backendName === 'Antigravity'
        && !client.slotDropEvents.includes('conversation.composer'),
      `drops=${client.slotDropEvents.join(',')}`)

    const Composer = chainEntry().component
    const SidebarDot = client.slotEntries.get('sidebar.session.row.leading')[0].component
    const Picker = client.slotEntries.get('conversation.input.right')[0].component

    // Mount dot + composer on sess-offscreen (active & running), then switch away.
    const dotInst = client.reactHarness.mount(SidebarDot, { sessionId: 'sess-offscreen', t: k => k })
    const composerInst = client.reactHarness.mount(Composer, {
      sessionId: 'sess-offscreen',
      matched: { backendId: 'agy', backendName: 'Antigravity' },
      t: k => k,
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    check('dot shows busy while active turn runs', dotInst.lastTree?.props['data-state'] === 'busy')

    // User switches away to another session: AcpComposer unmounts (freezing states.get(id).running=true).
    composerInst.unmount()

    // Server turn finishes while off-screen.
    serverSessions['sess-offscreen'] = {
      ...serverSessions['sess-offscreen'],
      running: false,
      status: 'idle',
      lastTurn: { reason: 'completed', at: Date.now() },
    }
    // Next tick fast-polls because `running` was still true client-side -> clears off-screen state!
    fakeNow += 2000
    Date.now = () => fakeNow
    try {
      poll.fn()
    } finally {
      Date.now = realNow
    }
    await new Promise(resolve => setTimeout(resolve, 20))

    check('off-screen completed ACP turn flips dot from busy (blue pulse) to completed (green)',
      dotInst.lastTree?.props['data-state'] === 'completed',
      `data-state=${dotInst.lastTree?.props['data-state']}`)

    // Focusing window triggers an immediate roster check.
    const callsBeforeFocus = sessionsCalls
    fakeNow += 2000
    Date.now = () => fakeNow
    try {
      client.emitFocus()
    } finally {
      Date.now = realNow
    }
    await new Promise(resolve => setTimeout(resolve, 20))
    check('window focus triggers immediate /sessions sync', sessionsCalls > callsBeforeFocus)

    // BackendPicker re-syncs when switching sessionId.
    const callsBeforeSwitch = sessionsCalls
    const pickerInst = client.reactHarness.mount(Picker, {
      sessionId: 'blank-1',
      useSession: sel => sel({ blank: true }),
      t: k => k,
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    pickerInst.render({ sessionId: 'blank-2', useSession: sel => sel({ blank: true }), t: k => k })
    await new Promise(resolve => setTimeout(resolve, 20))
    check('BackendPicker refreshes /sessions when switching sessions', sessionsCalls >= callsBeforeSwitch + 2)
    pickerInst.unmount()

    // Cold session whose first /state call fails retains roster backend identity + error banner.
    serverSessions['sess-cold-fail'] = {
      backendId: 'agy',
      backendName: 'Antigravity',
      status: 'idle',
      running: false,
      lastTurn: null,
      model: 'Claude Opus',
    }
    fakeNow += 2000
    Date.now = () => fakeNow
    try {
      client.emitFocus()
    } finally {
      Date.now = realNow
    }
    await new Promise(resolve => setTimeout(resolve, 20))

    failState = true
    const coldFailInst = client.reactHarness.mount(Composer, {
      sessionId: 'sess-cold-fail',
      matched: { backendId: 'agy', backendName: 'Antigravity' },
      t: k => k,
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    const treeJson = JSON.stringify(coldFailInst.lastTree)
    check('cold /state error preserves ACP composer and displays error instead of losing identity',
      treeJson.includes('Antigravity') && treeJson.includes('backend temporary error'))
    coldFailInst.unmount()
    dotInst.unmount()
  } finally {
    client.cleanup()
  }

  // ===========================================================================
  // 4. Host entry (`index.js`): HTTP routes & guards sync peer mappings
  // ===========================================================================
  console.log('4. index.js HTTP routes and sessionController guard cross-host sync')
  const prevHome = process.env.DSH_HOME
  const hostHome = await mkdtemp(join(tmpdir(), 'acp-host-home-'))
  process.env.DSH_HOME = hostHome
  const hostCleanups = []
  let registeredRoute
  let nativeSelectCalled = 0
  const hostController = {
    async prompt() { return { accepted: true } },
    cancel() { return { accepted: true } },
    async selectModel() { nativeSelectCalled += 1 },
  }
  const hostHarness = makeHarnessContext(work, { sessionController: hostController })
  hostHarness.ctx.webServer = {
    register(def) {
      registeredRoute = def
      return () => {}
    },
  }
  hostHarness.ctx.inject = (_deps, cb) => {
    cb({
      ctx: hostHarness.ctx,
      sessionController: hostController,
      effect(fn) {
        const c = fn()
        if (typeof c === 'function') hostCleanups.push(c)
        return () => {}
      },
      logger: hostHarness.logger,
    })
    return () => {}
  }
  hostHarness.ctx.effect = (fn) => {
    const c = fn()
    if (typeof c === 'function') hostCleanups.push(c)
    return () => {}
  }

  try {
    applyHostPlugin(hostHarness.ctx)

    // Invoke HTTP routes on host route handler.
    const runRoute = async (urlPath) => {
      const req = Object.assign(Readable.from([]), {
        method: 'GET',
        url: urlPath,
        headers: { host: '127.0.0.1' },
      })
      const chunks = []
      const res = new PassThrough()
      res.statusCode = 200
      res.headersSent = false
      res.headers = new Map()
      res.setHeader = (k, v) => { res.headers.set(k.toLowerCase(), v) }
      res.on('data', chunk => chunks.push(chunk))
      const ended = new Promise(resolve => res.on('end', resolve))
      await registeredRoute.handler(req, res)
      await ended
      return JSON.parse(Buffer.concat(chunks).toString('utf8'))
    }

    // Let initial host load() finish seeding before the peer process writes.
    await runRoute('/plugin-acp/sessions')

    // Another DSH process writes a session into `${hostHome}/acp-client/sessions.json`.
    const peerManager = new AcpManager(makeHarnessContext(work).ctx, { dir: join(hostHome, 'acp-client'), logger: hostHarness.logger })
    await peerManager.load()
    await peerManager.saveConfig([{ id: 'err-agent', name: 'Scripted Error Agent', command: NODE, args: [scriptedAgentPath], enabled: true }])
    await peerManager.dispose()
    await writeFile(join(hostHome, 'acp-client', 'sessions.json'), JSON.stringify({
      version: 1,
      sessions: {
        'sess-from-peer': {
          dshSessionId: 'sess-from-peer',
          backendId: 'err-agent',
          acpSessionId: 'acp-peer-1',
          cwd: work,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      },
    }))

    const sessionsPayload = await runRoute('/plugin-acp/sessions')
    check('GET /sessions syncs peer-written ACP mapping', Boolean(sessionsPayload.sessions?.['sess-from-peer']),
      JSON.stringify(sessionsPayload))
    const statePayload = await runRoute('/plugin-acp/state?sessionId=sess-from-peer')
    check('GET /state reports attached=true for peer mapping', statePayload.state?.attached === true,
      JSON.stringify(statePayload))

    let guardRejected = false
    try {
      await hostController.selectModel({ sessionId: 'sess-from-peer' })
    } catch (error) {
      guardRejected = error.message.includes('ACP agent control')
    }
    check('wrapped sessionController.selectModel blocks ACP session synced from peer',
      guardRejected && nativeSelectCalled === 0)

    // Write another peer session without hitting /sessions first to verify
    // installSessionGuards syncs on its own before routing to native methods.
    await writeFile(join(hostHome, 'acp-client', 'sessions.json'), JSON.stringify({
      version: 1,
      sessions: {
        'sess-from-peer': {
          dshSessionId: 'sess-from-peer',
          backendId: 'err-agent',
          acpSessionId: 'acp-peer-1',
          cwd: work,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        'sess-from-peer-guard': {
          dshSessionId: 'sess-from-peer-guard',
          backendId: 'err-agent',
          acpSessionId: 'acp-peer-2',
          cwd: work,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      },
    }))
    let promptIntercepted = false
    try {
      await hostController.prompt({ sessionId: 'sess-from-peer-guard', content: [] })
    } catch (error) {
      promptIntercepted = error.message.includes('text prompts only')
    }
    check('wrapped sessionController.prompt syncs peer mapping independently of HTTP routes',
      promptIntercepted)
  } finally {
    let sawPromiseDispose = false
    for (const c of hostCleanups) {
      const ret = c?.()
      if (ret instanceof Promise) {
        sawPromiseDispose = true
        await ret
      }
    }
    check('index.js dispose effect returns an awaitable Promise from manager.dispose()', sawPromiseDispose)
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    await rm(hostHome, { recursive: true, force: true })
  }

  // ===========================================================================
  // 5. Batch 1 fixes: title protection, cold detach, archive admission & create guard
  // ===========================================================================
  console.log('5. title protection, cold detach, archive hooks, agent/created & create/requestId guards')
  const titleAgentPath = join(work, 'scripted-title-agent.mjs')
  const titleModeFlag = join(work, 'title-mode.flag')
  await writeFile(titleAgentPath, `#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { Readable, Writable } from 'node:stream'
import { agent, ndJsonStream } from ${JSON.stringify(ACP_SDK_URL)}

const flagFile = ${JSON.stringify(titleModeFlag)}
let counter = 0
const stream = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))
const app = agent({ name: 'scripted-title-agent' })
app.onRequest('initialize', () => ({ protocolVersion: 1, agentCapabilities: {} }))
app.onRequest('session/new', () => ({ sessionId: \`title-sess-\${++counter}\` }))
app.onRequest('session/prompt', async ({ params, client }) => {
  let mode = 'slow'
  try { mode = readFileSync(flagFile, 'utf8').trim() } catch {}
  if (mode === 'control') {
    await client.notify('session/update', {
      sessionId: params.sessionId,
      update: { sessionUpdate: 'session_info_update', title: '   \\u001b]0;hidden\\u0007\\u001b[31m  Clean\\nTitle \\u202e😀  ' },
    })
  } else if (mode === 'empty') {
    await client.notify('session/update', {
      sessionId: params.sessionId,
      update: { sessionUpdate: 'session_info_update', title: '\\u001b]0;only-ctrl\\u0007   \\u202e' },
    })
  } else if (mode === 'slow') {
    await new Promise(resolve => {
      app.onNotification('session/cancel', () => resolve())
      setTimeout(resolve, 4000).unref?.()
    })
  }
  return { stopReason: 'end_turn' }
})
app.connect(stream)
`)

  const batchDir = await mkdtemp(join(tmpdir(), 'acp-batch1-dir-'))
  try {
    const pinnedSessions = new Set()
    const archivedIds = []
    const createCalls = []
    const persistedColdTurn = true
    const batchHarness = makeHarnessContext(work, {
      sessionTitle: {
        get: (session) => pinnedSessions.has(session.id) ? { source: { kind: 'user' }, title: 'Pinned User Title' } : undefined,
      },
      workspaceRegistry: { archivedSessionIds: archivedIds },
      sessionData: {
        async open(sessionId, opts) {
          if (opts?.mode !== 'read') throw new Error('unexpected write open')
          if (sessionId === 'cold-unpersisted') {
            const err = new Error('session not found')
            err.name = 'SessionPersistenceNotFoundError'
            throw err
          }
          return {
            id: sessionId,
            header: { id: sessionId, cwd: work, version: 4, createdAt: Date.now() },
            isEmpty: false,
            readEvents: async () => persistedColdTurn
              ? [{ type: 'turn/start', seq: 0, time: Date.now(), data: { turn: 1 } }]
              : [],
            close: async () => {},
          }
        },
      },
    })

    const m5 = new AcpManager(batchHarness.ctx, { dir: batchDir, logger: batchHarness.logger, cancelSettleTimeoutMs: 200 })
    const batchHostCleanups = []
    await m5.load()
    const prevHome5 = process.env.DSH_HOME
    const home5 = await mkdtemp(join(tmpdir(), 'acp-home5-'))
    process.env.DSH_HOME = home5
    const guardedController = {
      async create(request) {
        createCalls.push(request)
        return { sessionId: request.sessionId ?? `minted-${createCalls.length}` }
      },
      async prompt() { return { accepted: true } },
      cancel() { return { accepted: true } },
      async selectModel() {},
    }
    let registeredRoute5
    const h5Route = makeHarnessContext(work, {
      sessionController: guardedController,
      sessionTitle: batchHarness.ctx.get('sessionTitle'),
      workspaceRegistry: { archivedSessionIds: archivedIds },
    })
    h5Route.ctx.webServer = {
      register(def) { registeredRoute5 = def; return () => {} },
    }
    h5Route.ctx.inject = (_deps, cb) => {
      cb({
        ctx: h5Route.ctx,
        effect(fn) { const c = fn(); if (typeof c === 'function') batchHostCleanups.push(c); return () => {} },
        logger: h5Route.logger,
      })
      return () => {}
    }
    h5Route.ctx.effect = (fn) => {
      const c = fn()
      if (typeof c === 'function') batchHostCleanups.push(c)
      return () => {}
    }

    await m5.saveConfig([{ id: 'title-agent', name: 'Title Agent', command: NODE, args: [titleAgentPath], enabled: true }])

    // 5a. #setTitle sanitization & user-pin protection
    const titleSessId = 'sess-title-test'
    batchHarness.makeSession(titleSessId)
    await m5.attach(titleSessId, 'title-agent')
    await writeFile(titleModeFlag, 'control')
    await m5.prompt(titleSessId, 'first prompt', { requestId: 'req-1' })
    await waitUntil(() => !m5.stateView(titleSessId).running)
    const titleEvents1 = batchHarness.events.get(titleSessId).filter(e => e.type === 'session/title')
    check('normalizes control/bidi chars from ACP session title',
      titleEvents1.length === 1 && titleEvents1[0].data.title === 'Clean Title 😀',
      JSON.stringify(titleEvents1))

    // Empty / control-only title is dropped cleanly instead of failing schema min(1)
    await writeFile(titleModeFlag, 'empty')
    await m5.prompt(titleSessId, 'second prompt', { requestId: 'req-2' })
    await waitUntil(() => !m5.stateView(titleSessId).running)
    const titleEvents2 = batchHarness.events.get(titleSessId).filter(e => e.type === 'session/title')
    check('drops empty or control-only title update', titleEvents2.length === 1)

    // requestId deduplication skips duplicate user/message
    const deduped = await m5.prompt(titleSessId, 'second prompt', { requestId: 'req-2' })
    const userMsgCount = batchHarness.events.get(titleSessId).filter(e => e.type === 'user/message').length
    check('manager.prompt deduplicates repeat requestId without writing second message',
      deduped.deduplicated === true && userMsgCount === 2,
      `deduped=${JSON.stringify(deduped)} count=${userMsgCount}`)

    // User-pinned title blocks subsequent provider updates
    pinnedSessions.add(titleSessId)
    await writeFile(titleModeFlag, 'control')
    await m5.prompt(titleSessId, 'third prompt')
    await waitUntil(() => !m5.stateView(titleSessId).running)
    const titleEvents3 = batchHarness.events.get(titleSessId).filter(e => e.type === 'session/title')
    check('ignores ACP title update once session title is user-pinned', titleEvents3.length === 1)

    // 5b. Cold detach() persisted-turn verification
    batchHarness.makeSession('cold-has-turn')
    await m5.attach('cold-has-turn', 'title-agent')
    // Simulate cold restart where neither session is open in ctx.sessions yet.
    const titleSessObj = batchHarness.ctx.sessions.get(titleSessId)
    const liveSessionsBacking = new Map([[titleSessId, titleSessObj]])
    batchHarness.ctx.sessions.get = (id) => liveSessionsBacking.get(id)
    let coldDetachBlocked = false
    try {
      await m5.detach('cold-has-turn')
    } catch (error) {
      coldDetachBlocked = error.message.includes('before the first turn')
    }
    check('cold detach rejects when persisted log already has a turn', coldDetachBlocked)

    // Reset sessions.get back to normal for unpersisted blank attach/detach test
    await writeFile(join(batchDir, 'sessions.json'), JSON.stringify({
      version: 1,
      sessions: {
        ...JSON.parse(await readFile(join(batchDir, 'sessions.json'), 'utf8')).sessions,
        'cold-unpersisted': {
          dshSessionId: 'cold-unpersisted',
          backendId: 'title-agent',
          acpSessionId: 'acp-cold-blank',
          cwd: work,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      },
    }))
    await m5.detach('cold-unpersisted')
    check('cold detach succeeds when session was never persisted on disk', !m5.has('cold-unpersisted'))

    // 5c. agent/created & agent/disposed lifecycle guards
    const agentSessId = 'sess-agent-lifecycle'
    const fakeAgentSession = {
      id: agentSessId,
      header: { id: agentSessId, cwd: work, version: 4, createdAt: Date.now() },
      append(type, data) {
        if (!batchHarness.events.has(agentSessId)) batchHarness.events.set(agentSessId, [])
        const e = { type, seq: batchHarness.events.get(agentSessId).length, time: Date.now(), data }
        batchHarness.events.get(agentSessId).push(e)
        return e
      },
    }
    liveSessionsBacking.set(agentSessId, fakeAgentSession)
    await m5.attach(agentSessId, 'title-agent')
    const preStepListeners = new Set()
    const fakeCreatedAgent = {
      id: agentSessId,
      session: fakeAgentSession,
      ctx: {
        on(ev, cb) {
          if (ev === 'agent/pre-step') preStepListeners.add(cb)
          return () => preStepListeners.delete(cb)
        },
      },
    }
    // Simulate host disposing existing guard first or firing agent/created for a resumed agent
    await batchHarness.dispatchSerial('agent/disposed', { agent: fakeCreatedAgent })
    await batchHarness.dispatchSerial('agent/created', { agent: fakeCreatedAgent })
    const preStepResults = [...preStepListeners].map(fn => fn())
    check('agent/created installs dormant agent/pre-step reject guard',
      preStepResults.some(r => r?.kind === 'reject'))
    await batchHarness.dispatchSerial('agent/disposed', { agent: fakeCreatedAgent })
    check('agent/disposed removes agent/pre-step guard cleanly', preStepListeners.size === 0)

    // 5d. Archive admission: workspace/session-activity, workspace/session-stop, archivedSessionIds
    await writeFile(titleModeFlag, 'slow')
    await m5.prompt(agentSessId, 'run slow task')
    const activeItems = await batchHarness.dispatchWaterfall('workspace/session-activity', { sessionId: agentSessId }, [])
    check('workspace/session-activity reports running ACP turn as kind=turn',
      Array.isArray(activeItems) && activeItems.some(item => item.kind === 'turn'),
      JSON.stringify(activeItems))
    await batchHarness.dispatchSerial('workspace/session-stop', { sessionId: agentSessId })
    await waitUntil(() => !m5.stateView(agentSessId).running)
    check('workspace/session-stop cancels running ACP turn', !m5.stateView(agentSessId).running)

    archivedIds.push(agentSessId)
    let archivedRejected = false
    try {
      await m5.prompt(agentSessId, 'after archive')
    } catch (error) {
      archivedRejected = error.message.includes('archived')
    }
    check('archived ACP session rejects new prompt', archivedRejected)

    // 5e. index.js sessionController.create + aborted signal + archived guard
    applyHostPlugin(h5Route.ctx)
    const waitReadyReq = Object.assign(Readable.from([]), {
      method: 'GET',
      url: '/plugin-acp/sessions',
      headers: { host: '127.0.0.1' },
    })
    const waitReadyRes = new PassThrough()
    waitReadyRes.statusCode = 200
    waitReadyRes.setHeader = () => {}
    const waitReadyDone = new Promise(resolve => waitReadyRes.on('end', resolve))
    waitReadyRes.on('data', () => {})
    await registeredRoute5.handler(waitReadyReq, waitReadyRes)
    await waitReadyDone
    // Seed mapping into home5/acp-client cleanly
    const routeCheckDir = join(home5, 'acp-client')
    await writeFile(join(routeCheckDir, 'sessions.json'), JSON.stringify({
      version: 1,
      sessions: {
        'blank-acp-reuse': {
          dshSessionId: 'blank-acp-reuse',
          backendId: 'err-agent',
          acpSessionId: 'acp-reuse-1',
          cwd: work,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        [agentSessId]: {
          dshSessionId: agentSessId,
          backendId: 'err-agent',
          acpSessionId: 'acp-arch-1',
          cwd: work,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      },
    }))
    const reused = await guardedController.create({ sessionId: 'blank-acp-reuse', cwd: work })
    check('sessionController.create strips sessionId when blank session already uses ACP',
      createCalls[0]?.sessionId === undefined && reused.sessionId === 'minted-1',
      JSON.stringify({ arg: createCalls[0], reused }))

    const ac = new AbortController()
    ac.abort(new Error('caller cancelled'))
    let abortThrew = false
    try {
      await guardedController.prompt({ sessionId: 'blank-acp-reuse', content: [{ type: 'text', text: 'hi' }], requestId: 'r-abort' }, ac.signal)
    } catch (error) {
      abortThrew = error.message === 'caller cancelled'
    }
    check('wrapped sessionController.prompt checks signal.throwIfAborted', abortThrew)

    let guardArchivedCode
    try {
      await guardedController.prompt({ sessionId: agentSessId, content: [{ type: 'text', text: 'hi' }], requestId: 'r-arch' })
    } catch (error) {
      guardArchivedCode = error.code
    }
    check('wrapped sessionController.prompt rejects archived session with session/archived',
      guardArchivedCode === 'session/archived',
      guardArchivedCode)

    await m5.dispose()
    for (const c of batchHostCleanups) await c?.()
    if (prevHome5 === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome5
    await rm(home5, { recursive: true, force: true })
  } finally {
    await rm(batchDir, { recursive: true, force: true })
  }

  // ===========================================================================
  // 6. Batch 2 fixes: primitives reuse, chain stability, manifest & basePath
  // ===========================================================================
  console.log('6. ui-primitives reuse, active-session chain stability, CSS & subpath support')
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  check('package.json omits stage-1 immediately flag', pkg.dsh?.client?.immediately === undefined)

  const P = {
    StateDot: function MockStateDot(props) { return { kind: 'StateDot', props } },
    Menu: function MockMenu(props) { return { kind: 'Menu', props } },
    MenuItemButton: function MockMenuItemButton(props) { return { kind: 'MenuItemButton', props } },
    DisclosureRow: function MockDisclosureRow(props) { return { kind: 'DisclosureRow', props } },
    DiffBlock: function MockDiffBlock(props) { return { kind: 'DiffBlock', props } },
    JsonBlock: function MockJsonBlock(props) { return { kind: 'JsonBlock', props } },
    InspectButton: function MockInspectButton(props) { return { kind: 'InspectButton', props } },
    Button: function MockButton(props) { return { kind: 'Button', props } },
    Input: function MockInput(props) { return { kind: 'Input', props } },
    Switch: function MockSwitch(props) { return { kind: 'Switch', props } },
    Tooltip: function MockTooltip(props) { return { kind: 'Tooltip', props } },
    CommandText: function MockCommandText(props) { return { kind: 'CommandText', props } },
    CodeBlock: function MockCodeBlock(props) { return { kind: 'CodeBlock', props } },
    IconPlusOutlineMedium: function MockPlus(props) { return { kind: 'IconPlus', props } },
    IconChevronDownOutlineRegular: function MockChevron(props) { return { kind: 'IconChevron', props } },
  }

  const fetchedUrls = []
  let s6SessionsCalls = 0
  let s6Sessions = {
    'sess-active-a': {
      backendId: 'agy',
      backendName: 'Antigravity',
      status: 'running',
      running: true,
      lastTurn: null,
    },
  }
  const c6 = await mountClientBundle(async (url) => {
    fetchedUrls.push(String(url))
    if (String(url).endsWith('/sessions')) {
      s6SessionsCalls += 1
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true, sessions: structuredClone(s6Sessions), backends: [{ id: 'agy', name: 'Antigravity' }] }
        },
      }
    }
    if (String(url).includes('/state?')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            state: {
              attached: true,
              sessionId: 'sess-active-a',
              backendId: 'agy',
              backendName: 'Antigravity',
              running: true,
              status: 'running',
              configOptions: [{ id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'm1', options: [{ value: 'm1', name: 'M1' }] }],
              modes: { currentModeId: 'code', availableModes: [{ id: 'code', name: 'Code' }] },
              commands: [{ name: 'plan', description: 'Make a plan' }],
            },
          }
        },
      }
    }
    if (String(url).endsWith('/config')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            agents: [{ id: 'agy', name: 'Antigravity', command: '/usr/bin/agy', args: ['acp'], env: {}, enabled: true }],
            examples: [],
            path: '/tmp/agents.json',
          }
        },
      }
    }
    throw new Error(`unexpected fetch: ${url}`)
  }, { primitives: P, basePath: '/dsh-sub/' })

  try {
    await new Promise(resolve => setTimeout(resolve, 20))
    check('apiUrl honors __DSH_BASE_PATH__ subpath', fetchedUrls.some(u => u === '/dsh-sub/plugin-acp/sessions'),
      fetchedUrls.join(', '))
    check('removed sidebar-status :has() style element completely',
      c6.styles.length === 1 && !c6.styles[0].textContent.includes(':not(:has('),
      `styles=${c6.styles.length}`)
    check('aligned composer .acp-add and .acp-send to 32px without vertical shift',
      c6.styles[0].textContent.includes('.acp-add {\n  display: grid; place-items: center; flex: none; width: 32px; height: 32px;')
        && c6.styles[0].textContent.includes('.acp-send {\n  display: grid; place-items: center; flex: none; width: 32px; height: 32px;')
        && !c6.styles[0].textContent.includes('translateY(-2px)'))

    const Composer6 = c6.slotEntries.get('conversation.composer')[0].component
    const SidebarDot6 = c6.slotEntries.get('sidebar.session.row.leading')[0].component
    const Picker6 = c6.slotEntries.get('conversation.input.right')[0].component
    const ToolView6 = c6.slotEntries.get('tool.call.toolview')[0].component
    const Settings6 = c6.slotEntries.get('settings.section')[0].component

    let s6FakeNow = Date.now()
    const realS6Now = Date.now
    const syncViaFocus6 = async () => {
      s6FakeNow += 2000
      Date.now = () => s6FakeNow
      try {
        c6.emitFocus()
      } finally {
        Date.now = realS6Now
      }
      await new Promise(resolve => setTimeout(resolve, 20))
    }

    // Active composer stays mounted across background session attach/detach changes.
    const compInst = c6.reactHarness.mount(Composer6, {
      sessionId: 'sess-active-a',
      matched: { backendId: 'agy', backendName: 'Antigravity' },
      t: k => k,
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    const registerCountBeforeBg = c6.slotRegisterCounts.get('conversation.composer')
    const sessionsBeforeBg = s6SessionsCalls
    s6Sessions['sess-bg-b'] = { backendId: 'agy', backendName: 'Antigravity', status: 'idle', running: false, lastTurn: null }
    await syncViaFocus6()
    check('adding an unrelated background session does NOT re-register active conversation.composer',
      s6SessionsCalls > sessionsBeforeBg
        && c6.slotRegisterCounts.get('conversation.composer') === registerCountBeforeBg,
      `calls=${sessionsBeforeBg}->${s6SessionsCalls} regs=${registerCountBeforeBg} vs ${c6.slotRegisterCounts.get('conversation.composer')}`)

    // Native StateDot in AcpSidebarDot
    const dotInst6 = c6.reactHarness.mount(SidebarDot6, { sessionId: 'sess-active-a', t: k => k })
    const findNode = (node, pred) => {
      if (node === null || node === undefined || typeof node !== 'object') return undefined
      if (Array.isArray(node)) {
        for (const item of node) {
          const hit = findNode(item, pred)
          if (hit !== undefined) return hit
        }
        return undefined
      }
      if (pred(node)) return node
      const kids = Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]
      for (const child of kids) {
        const hit = findNode(child, pred)
        if (hit !== undefined) return hit
      }
      if (typeof node.type === 'function' && !node.type.name?.startsWith('Mock') && !node.type.name?.endsWith('Chip') && node.type.name !== 'CommandsButton' && node.type.name !== 'PopupMenu') {
        try { return findNode(node.type(node.props), pred) } catch { /* skip stateful */ }
      }
      return undefined
    }
    const dotPrimitiveNode = findNode(dotInst6.lastTree, n => n.type === P.StateDot)
    check('AcpSidebarDot renders native ui-primitives StateDot ongoing when running',
      dotPrimitiveNode?.props?.state === 'ongoing',
      JSON.stringify(dotPrimitiveNode?.props))

    // AcpComposer agent menu keeps only Logs (no Detach) and avoids pointerdown outside-close race with portaled Menu
    const compAgentPopup = findNode(compInst.lastTree, n => typeof n.type === 'function' && n.type.name === 'PopupMenu' && n.props?.title === 'composer.agentMenu')
    compAgentPopup?.props?.anchor?.props?.onClick?.()
    const compAgentPopupInst = compAgentPopup === undefined ? undefined : c6.reactHarness.mount(compAgentPopup.type, compAgentPopup.props)
    const compAgentIds = compAgentPopup?.props?.items?.map(item => item.id) ?? []
    check('AcpComposer agent menu omits detach and installs no conflicting pointerdown listener',
      compAgentIds.length === 1 && compAgentIds[0] === 'logs' && c6.pointerdownListenersCount() === 0,
      `ids=${JSON.stringify(compAgentIds)} listeners=${c6.pointerdownListenersCount()}`)
    compAgentPopupInst?.unmount()
    compAgentPopup?.props?.onSelect?.('logs')
    check('selecting Logs in AcpComposer agent menu reveals ACP logs banner',
      JSON.stringify(compInst.lastTree).includes('composer.logsHint'))

    // Native portal Menu in BackendPicker
    const pickerInst6 = c6.reactHarness.mount(Picker6, {
      sessionId: 'blank-s6',
      useSession: sel => sel({ blank: true }),
      t: k => k,
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    const popupNode6 = findNode(pickerInst6.lastTree, n => typeof n.type === 'function' && n.type.name === 'PopupMenu')
    const popupInst6 = popupNode6 === undefined ? undefined : c6.reactHarness.mount(popupNode6.type, popupNode6.props)
    const pickerMenuChild = popupInst6 === undefined ? undefined : findNode(popupInst6.lastTree, n => n.type === P.Menu)
    check('BackendPicker delegates menu to portaled ui-primitives Menu',
      pickerMenuChild !== undefined && pickerMenuChild.props.portal === true && pickerMenuChild.props.align === 'end')
    popupInst6?.unmount()

    // Viewing blank-s6 and attaching it via refreshSessions re-elects chain
    compInst.unmount()
    const countBeforeViewedAttach = c6.slotRegisterCounts.get('conversation.composer')
    const sessionsBeforeAttach = s6SessionsCalls
    s6Sessions['blank-s6'] = { backendId: 'agy', backendName: 'Antigravity', status: 'idle', running: false, lastTurn: null }
    await syncViaFocus6()
    check('attaching the currently viewed session DOES trigger chain re-election',
      s6SessionsCalls > sessionsBeforeAttach
        && c6.slotRegisterCounts.get('conversation.composer') === countBeforeViewedAttach + 1,
      `calls=${sessionsBeforeAttach}->${s6SessionsCalls} regs=${countBeforeViewedAttach}->${c6.slotRegisterCounts.get('conversation.composer')}`)
    pickerInst6.unmount()

    // Native DisclosureRow, useDisclosure, DiffBlock, JsonBlock & InspectButton in AcpToolView
    let extExpanded = false
    let toggledCount = 0
    let inspectClicked = 0
    const useTestDisclosure = () => {
      const [exp, setExp] = c6.reactHarness.React.useState(extExpanded)
      return {
        expanded: exp,
        toggle: () => {
          toggledCount += 1
          extExpanded = !extExpanded
          setExp(extExpanded)
        },
      }
    }
    const outerToolTree = ToolView6({
      phase: 'result',
      callId: 'tc-1',
      toolName: 'acp',
      useDisclosure: useTestDisclosure,
      inspect: () => { inspectClicked += 1 },
      t: k => k,
      block: {
        isError: false,
        call: { argsRaw: JSON.stringify({ title: 'Run custom', kind: 'other' }) },
        meta: {
          acp: {
            title: 'Apply custom patch',
            kind: 'other',
            status: 'completed',
            content: [{ type: 'diff', path: 'src/x.js', oldText: 'a', newText: 'b' }],
            rawInput: { foo: 1 },
            rawOutput: { ok: true },
          },
        },
      },
    })
    const toolInnerInst = c6.reactHarness.mount(outerToolTree.type, outerToolTree.props)
    const collapsedDisclosure = findNode(toolInnerInst.lastTree, n => n.type === P.DisclosureRow)
    check('AcpToolView renders native DisclosureRow respecting external useDisclosure',
      collapsedDisclosure !== undefined && collapsedDisclosure.props.open === false && collapsedDisclosure.props.expandable === true)

    collapsedDisclosure.props.onToggle()
    const expandedDisclosure = findNode(toolInnerInst.lastTree, n => n.type === P.DisclosureRow)
    const diffNode = findNode(expandedDisclosure, n => n.type === P.DiffBlock)
    const jsonNode = findNode(expandedDisclosure, n => n.type === P.JsonBlock)
    const inspectNode = findNode(expandedDisclosure, n => n.type === P.InspectButton)
    inspectNode?.props?.onClick?.()
    check('AcpToolView expanded renders native DiffBlock, JsonBlock, and InspectButton',
      expandedDisclosure.props.open === true
        && diffNode?.props?.diffs?.[0]?.newText === 'b'
        && jsonNode?.props?.label === 'input'
        && inspectClicked === 1
        && toggledCount === 1)
    toolInnerInst.unmount()

    // Native Button, Switch, Input in AgentsSection
    const settingsInst = c6.reactHarness.mount(Settings6, { t: k => k })
    await new Promise(resolve => setTimeout(resolve, 20))
    const agentRowWrapper = findNode(settingsInst.lastTree, n => typeof n.type === 'function' && n.type.name === 'AgentRow')
    const agentRowInst = c6.reactHarness.mount(agentRowWrapper.type, agentRowWrapper.props)
    const sawInput = findNode(agentRowInst.lastTree, n => n.type === P.Input)
    const sawSwitch = findNode(agentRowInst.lastTree, n => n.type === P.Switch)
    const sawButton = findNode(agentRowInst.lastTree, n => n.type === P.Button)
    check('AgentsSection & AgentRow reuse native Input, Switch, and Button primitives',
      sawInput !== undefined && sawSwitch?.props?.label === 'settings.enabled' && sawButton !== undefined)
    agentRowInst.unmount()
    settingsInst.unmount()
    dotInst6.unmount()
  } finally {
    c6.cleanup()
  }

  // ===========================================================================
  // 7. Batch 3 fixes: PermissionPanel alignment + shortcuts & IME guard
  // ===========================================================================
  console.log('7. PermissionPanel native alignment, Enter/Esc shortcuts & IME composition guards')
  const permPosts = []
  const promptPosts = []
  let activePermission7 = {
    id: 'perm-1',
    toolCallId: 'tc-perm',
    title: 'Run git status',
    toolCall: { toolCallId: 'tc-perm', title: 'Run git status', rawInput: { cmd: 'git status' } },
    options: [
      { optionId: 'reject-once', kind: 'reject_once', name: 'Reject' },
      { optionId: 'allow-always', kind: 'allow_always', name: 'Always allow' },
      { optionId: 'allow-once', kind: 'allow_once', name: 'Allow once' },
    ],
  }
  const c7 = await mountClientBundle(async (url, init) => {
    if (String(url).endsWith('/sessions')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            sessions: {
              'sess-ime': { backendId: 'agy', backendName: 'Antigravity', status: 'idle', running: false, lastTurn: null },
            },
            backends: [{ id: 'agy', name: 'Antigravity' }],
          }
        },
      }
    }
    if (String(url).includes('/state?')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            state: {
              attached: true,
              sessionId: 'sess-ime',
              backendId: 'agy',
              backendName: 'Antigravity',
              running: false,
              status: 'idle',
              permissions: activePermission7 === null ? [] : [activePermission7],
              configOptions: [],
              modes: null,
              commands: [],
            },
          }
        },
      }
    }
    if (String(url).endsWith('/permission')) {
      permPosts.push(JSON.parse(init?.body ?? '{}'))
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true }
        },
      }
    }
    if (String(url).endsWith('/prompt')) {
      promptPosts.push(JSON.parse(init?.body ?? '{}'))
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true }
        },
      }
    }
    throw new Error(`unexpected fetch in s7: ${url}`)
  }, { primitives: P })

  try {
    await new Promise(resolve => setTimeout(resolve, 20))
    const Composer7 = c7.slotEntries.get('conversation.composer')[0].component
    const comp7 = c7.reactHarness.mount(Composer7, {
      sessionId: 'sess-ime',
      matched: { backendId: 'agy', backendName: 'Antigravity' },
      t: k => k,
    })
    await new Promise(resolve => setTimeout(resolve, 20))

    const findNode7 = (node, pred) => {
      if (node === null || node === undefined || typeof node !== 'object') return undefined
      if (Array.isArray(node)) {
        for (const item of node) {
          const hit = findNode7(item, pred)
          if (hit !== undefined) return hit
        }
        return undefined
      }
      if (pred(node)) return node
      const kids = Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]
      for (const child of kids) {
        const hit = findNode7(child, pred)
        if (hit !== undefined) return hit
      }
      if (typeof node.type === 'function' && !node.type.name?.startsWith('Mock') && node.type.name !== 'PopupMenu') {
        try { return findNode7(node.type(node.props), pred) } catch { /* skip stateful */ }
      }
      return undefined
    }

    const permWrapper = findNode7(comp7.lastTree, n => typeof n.type === 'function' && n.type.name === 'PermissionPanel')
    const cardNode7 = findNode7(comp7.lastTree, n => n.props?.className === 'acp-card')
    const cardContainsPerm = findNode7(cardNode7, n => typeof n.type === 'function' && n.type.name === 'PermissionPanel') !== undefined
    check('PermissionPanel mounts as native sibling card outside .acp-card',
      permWrapper !== undefined && !cardContainsPerm)

    const permInst7 = c7.reactHarness.mount(permWrapper.type, permWrapper.props)
    const permStripDot = findNode7(findNode7(permInst7.lastTree, n => n.props?.className === 'acp-permission-strip'), n => n.type === P.StateDot)
    const permBody = findNode7(permInst7.lastTree, n => n.props?.className === 'acp-permission-body')
    const permJson = findNode7(permInst7.lastTree, n => n.type === P.JsonBlock)
    const rejectBtn = findNode7(permInst7.lastTree, n => n.type === P.Button && n.props?.className?.includes('acp-button-reject'))
    check('PermissionPanel mirrors ApprovalCard strip, body, JsonBlock detail, and md buttons',
      permStripDot?.props?.state === 'warning'
        && permBody?.props?.tabIndex === 0
        && permJson?.props?.payload?.cmd === 'git status'
        && rejectBtn?.props?.size === 'md')

    // IME guards & Enter/Esc shortcuts on PermissionPanel
    let preventCount = 0
    const mkKey = (key, extra = {}) => ({
      key,
      preventDefault: () => { preventCount += 1 },
      stopPropagation: () => {},
      target: { closest: () => null },
      ...extra,
    })
    permInst7.lastTree.props.onCompositionStartCapture()
    permInst7.lastTree.props.onKeyDown(mkKey('Enter'))
    permInst7.lastTree.props.onCompositionEndCapture()
    permInst7.lastTree.props.onKeyDown(mkKey('Enter'))
    permInst7.lastTree.props.onKeyUpCapture()
    permInst7.lastTree.props.onKeyDown(mkKey('Enter', { keyCode: 229 }))
    check('PermissionPanel ignores Enter during active IME and same-tick compositionend',
      permPosts.length === 0)

    // Button target lets button click own Enter without double-submit
    permInst7.lastTree.props.onKeyDown(mkKey('Enter', { target: { closest: sel => sel.includes('button') ? {} : null } }))
    check('PermissionPanel leaves Enter on button targets to native click', permPosts.length === 0)

    // Clean Enter picks allow_once (not allow_always); Esc picks reject_once
    permInst7.lastTree.props.onKeyDown(mkKey('Enter'))
    await new Promise(resolve => setTimeout(resolve, 20))
    permInst7.lastTree.props.onKeyDown(mkKey('Escape'))
    await new Promise(resolve => setTimeout(resolve, 20))
    check('PermissionPanel Enter picks allow_once and Esc picks reject_once',
      permPosts.length === 2 && permPosts[0].optionId === 'allow-once' && permPosts[1].optionId === 'reject-once' && preventCount >= 2,
      JSON.stringify(permPosts))

    // Single-line string detail -> CommandText; multi-line string -> CodeBlock
    permInst7.render({
      ...permWrapper.props,
      permission: {
        ...activePermission7,
        toolCall: { toolCallId: 'tc-cmd', title: 'Run shell command', rawInput: 'npm test' },
      },
    })
    const cmdTextNode = findNode7(permInst7.lastTree, n => n.type === P.CommandText)
    permInst7.render({
      ...permWrapper.props,
      permission: {
        ...activePermission7,
        toolCall: { toolCallId: 'tc-multi', title: 'Run multiline', rawInput: 'echo 1\necho 2' },
      },
    })
    const codeBlockNode = findNode7(permInst7.lastTree, n => n.type === P.CodeBlock)
    check('PermissionPanel renders single-line detail via CommandText and multi-line via CodeBlock',
      cmdTextNode?.props?.text === 'npm test'
        && codeBlockNode?.props?.code === 'echo 1\necho 2'
        && codeBlockNode?.props?.showHeader === false)
    permInst7.unmount()

    // AcpComposer textarea IME composition + same-tick Enter guard
    const textarea7 = findNode7(comp7.lastTree, n => n.type === 'textarea')
    textarea7.props.onChange({ target: { value: '你好' } })
    const taAfterDraft = findNode7(comp7.lastTree, n => n.type === 'textarea')
    taAfterDraft.props.onCompositionStartCapture()
    taAfterDraft.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault() {} })
    taAfterDraft.props.onCompositionEndCapture()
    taAfterDraft.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault() {} })
    check('AcpComposer blocks Enter during composition and same-tick compositionend',
      promptPosts.length === 0)

    taAfterDraft.props.onKeyUpCapture()
    taAfterDraft.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault() {} })
    await new Promise(resolve => setTimeout(resolve, 20))
    check('AcpComposer sends draft on clean Enter after composition keyup',
      promptPosts.length === 1 && promptPosts[0].text === '你好',
      JSON.stringify(promptPosts))

    comp7.unmount()
  } finally {
    c7.cleanup()
  }
} finally {
  await rm(work, { recursive: true, force: true })
  await rm(dir, { recursive: true, force: true })
}

if (failures > 0) {
  console.log(`\nFAILED: ${failures} assertions failed`)
  process.exit(1)
}
console.log('\nBUGFIX REGRESSION OK')
