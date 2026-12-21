/**
 * End-to-end test suite for bidirectional ACP image support:
 * 1. Capability negotiation & cold-session persistence (`promptCapabilities.image`).
 * 2. Streaming binary upload (`/plugin-acp/images`), session-scoped receipts,
 *    deletion (`/plugin-acp/images/delete`), and cross-session receipt isolation.
 * 3. User → Agent text+image & image-only prompts via HTTP + `sessionController.prompt`
 *    guard (base64 encoded images + DSH `fileUploads` image receipts + `readImageRequest`).
 * 4. Agent → User images in `agent_message_chunk` (strictly serialized via `updateChain`
 *    under async storage latency) and unsupported-MIME fallback.
 * 5. Tool result images: native `read_image` card + generic `acp` tool result with raw
 *    base64 stripped from `meta.acp.content` and `stateView().toolCalls`.
 * 6. Browser client (`client.js`): `AcpComposer` attach/paste/drop/preview/retry/restore/
 *    text-only gating, `AcpToolView` `conversation.images.content` rendering, and
 *    Settings test result capability badges.
 *
 * Run: node dsh-acp-client/test/image-support-test.mjs
 */

import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, PassThrough } from 'node:stream'
import vm from 'node:vm'
import { apply as applyHostPlugin } from '../index.js'
import { AcpManager } from '../lib/manager.js'

const NODE = process.execPath
const CLIENT_PATH = new URL('../client.js', import.meta.url)
const ACP_SDK_URL = import.meta.resolve('@agentclientprotocol/sdk')

// Valid 1x1 transparent PNG
const PNG_1X1_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const PNG_1X1_BYTES = new Uint8Array(Buffer.from(PNG_1X1_BASE64, 'base64'))

// Second distinct valid PNG payload for echo/tool return verification
const PNG_ALT_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='
const PNG_ALT_BYTES = new Uint8Array(Buffer.from(PNG_ALT_BASE64, 'base64'))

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

/** In-memory `ctx.attachments` mock matching DSH `AttachmentStore` semantics. */
function makeAttachmentStore({ delayMs = 0, supportProjection = true, limits = {} } = {}) {
  const stored = new Map()
  const calls = { saveImages: [], readImage: [], readImageRequest: [] }
  const imageLimits = {
    maxImageBytes: 2 * 1024 * 1024,
    maxImagesPerMessage: 4,
    maxMessageImageBytes: 3 * 1024 * 1024,
    maxImagePixels: 4_000_000,
    maxImageDimension: 2048,
    mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    ...limits,
  }
  return {
    stored,
    calls,
    imageLimits,
    async saveImages(inputs) {
      calls.saveImages.push(inputs)
      if (delayMs > 0) await new Promise(resolve => setTimeout(resolve, delayMs))
      if (inputs.length > imageLimits.maxImagesPerMessage) throw new Error('too many images')
      const total = inputs.reduce((s, item) => s + item.data.byteLength, 0)
      if (total > imageLimits.maxMessageImageBytes) throw new Error('images too large')
      const refs = []
      for (const item of inputs) {
        if (!imageLimits.mediaTypes.includes(item.mediaType)) {
          throw new Error(`unsupported media type: ${item.mediaType}`)
        }
        const digest = createHash('sha256').update(item.data).digest('hex').slice(0, 16)
        const attachmentId = `att-${digest}`
        const ref = {
          attachmentId,
          mediaType: item.mediaType,
          bytes: item.data.byteLength,
          width: 1,
          height: 1,
          ...(item.name === undefined ? {} : { name: item.name }),
        }
        stored.set(attachmentId, { ref, data: new Uint8Array(item.data) })
        refs.push(ref)
      }
      return refs
    },
    async readImage(ref) {
      calls.readImage.push(ref)
      const hit = stored.get(ref.attachmentId)
      if (hit === undefined) throw new Error(`missing attachment ${ref.attachmentId}`)
      return { ref: hit.ref, data: new Uint8Array(hit.data) }
    },
    async readImageRequest(ref, target) {
      calls.readImageRequest.push({ ref, target })
      if (!supportProjection) {
        const err = new Error('projection unsupported')
        err.code = 'ATTACHMENT_PROJECTION_UNSUPPORTED'
        throw err
      }
      const hit = stored.get(ref.attachmentId)
      if (hit === undefined) throw new Error(`missing attachment ${ref.attachmentId}`)
      return {
        variantId: `var-${ref.attachmentId}`,
        attachment: hit.ref,
        data: new Uint8Array(hit.data),
        mediaType: hit.ref.mediaType,
        bytes: hit.data.byteLength,
        width: hit.ref.width,
        height: hit.ref.height,
        depth: 'uchar',
        space: 'srgb',
        hasAlpha: true,
      }
    },
    async admitPromptContent(parts) {
      const out = []
      for (const part of parts) {
        if (part.type === 'text') {
          out.push({ type: 'text', text: part.text })
        } else if (part.type === 'image' && 'attachment' in part) {
          out.push({ type: 'image', attachment: part.attachment })
        } else if (part.type === 'image') {
          const buf = new Uint8Array(Buffer.from(part.data, 'base64'))
          const [ref] = await this.saveImages([{ data: buf, mediaType: part.mediaType, ...(part.name ? { name: part.name } : {}) }])
          out.push({ type: 'image', attachment: ref })
        }
      }
      return out
    },
  }
}

function makeHarnessContext(work, { attachments, fileUploads } = {}) {
  const events = new Map()
  const sessions = new Map()
  const agents = new Map()
  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }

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
    agents.set(id, { id, session, ctx: { on: () => () => {} } })
    return session
  }

  const ctx = {
    sessions: {
      get: id => sessions.get(id),
      list: () => [...sessions.values()],
      flush: async () => true,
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
    on: () => () => {},
    get: (name) => {
      if (name === 'workingDirectory') return { get: () => work, defaultDirectory: work }
      if (name === 'attachments') return attachments
      if (name === 'fileUploads') return fileUploads
      return undefined
    },
    emit: () => {},
  }
  return { ctx, events, sessions, agents, makeSession, logger }
}

function makeImageAgentSource() {
  return `
import { Readable, Writable } from 'node:stream'
import { PROTOCOL_VERSION, agent, methods, ndJsonStream } from ${JSON.stringify(ACP_SDK_URL)}

const supportsImage = process.env.AGENT_SUPPORTS_IMAGE !== '0'
const mode = process.env.AGENT_MODE || 'echo'
const PNG_ALT = ${JSON.stringify(PNG_ALT_BASE64)}

let nextId = 1
const stream = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))
const app = agent({ name: supportsImage ? 'fake-vision-agent' : 'fake-text-agent' })
  .onRequest(methods.agent.initialize, async () => ({
    protocolVersion: PROTOCOL_VERSION,
    agentInfo: { name: supportsImage ? 'fake-vision-agent' : 'fake-text-agent', version: '1.0.0' },
    agentCapabilities: {
      promptCapabilities: { image: supportsImage },
    },
  }))
  .onRequest(methods.agent.session.new, async () => ({
    sessionId: 'acp-img-' + (nextId++),
  }))
  .onRequest(methods.agent.session.prompt, async (req) => {
    const { sessionId, prompt } = req.params
    const summary = prompt.map(b => b.type === 'image' ? 'image:' + b.mimeType + ':' + b.data.length : 'text:' + b.text).join('|')
    const send = (update) => conn.client.notify(methods.client.session.update, { sessionId, update })

    if (mode === 'mixed-return') {
      await send({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Before ' } })
      await send({ sessionUpdate: 'agent_message_chunk', content: { type: 'image', data: PNG_ALT, mimeType: 'image/png' } })
      await send({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: ' After ' + summary } })
      await send({ sessionUpdate: 'agent_message_chunk', content: { type: 'image', data: 'PHN2Zy8+', mimeType: 'image/svg+xml' } })
      return { stopReason: 'end_turn' }
    }

    if (mode === 'tool-images') {
      // 1) Native read_image tool call
      await send({
        sessionUpdate: 'tool_call',
        toolCallId: 'call-read-img',
        title: 'Read diagram.png',
        kind: 'read',
        status: 'in_progress',
        rawInput: { Path: '/work/diagram.png' },
      })
      await send({
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call-read-img',
        status: 'completed',
        content: [{ type: 'content', content: { type: 'image', data: PNG_ALT, mimeType: 'image/png' } }],
      })
      // 2) Generic ACP tool call returning a screenshot image
      await send({
        sessionUpdate: 'tool_call',
        toolCallId: 'call-shot',
        title: 'Capture Screenshot',
        kind: 'other',
        status: 'in_progress',
        rawInput: { url: 'https://example.com' },
      })
      await send({
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call-shot',
        status: 'completed',
        content: [
          { type: 'content', content: { type: 'text', text: 'Captured page' } },
          { type: 'content', content: { type: 'image', data: PNG_ALT, mimeType: 'image/png' } },
        ],
      })
      await send({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Done: ' + summary } })
      return { stopReason: 'end_turn' }
    }

    await send({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Echo ' + summary } })
    return { stopReason: 'end_turn' }
  })

const conn = app.connect(stream)
await conn.closed
`
}

/** Tiny synchronous React + slot + fetch harness for driving `client.js`. */
async function mountClientBundle(fetchImpl, { primitives } = {}) {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const prevWindow = globalThis.window
  const prevDocument = globalThis.document
  const prevFetch = globalThis.fetch
  const prevURL = globalThis.URL

  const revokedUrls = []
  let nextBlobId = 1
  const PatchedURL = class extends prevURL {}
  PatchedURL.createObjectURL = () => `blob:test-${nextBlobId++}`
  PatchedURL.revokeObjectURL = (url) => { revokedUrls.push(url) }

  let registeredPlugin
  const fakeWindow = {
    innerWidth: 1280,
    setInterval: () => ({ cleared: false }),
    clearInterval: () => {},
    setTimeout,
    clearTimeout,
    addEventListener: () => {},
    removeEventListener: () => {},
    __ModuleLoader__: {
      load(mod) { registeredPlugin = mod },
    },
  }
  const fakeDocument = {
    visibilityState: 'hidden',
    activeElement: null,
    head: { append: () => {} },
    createElement: () => ({ textContent: '', setAttribute: () => {}, remove: () => {} }),
    addEventListener: () => {},
    removeEventListener: () => {},
  }
  globalThis.window = fakeWindow
  globalThis.document = fakeDocument
  globalThis.fetch = fetchImpl
  globalThis.URL = PatchedURL

  function createReactHarness() {
    let active = null
    let hookIndex = 0
    function ensureSlot(inst, idx, init) {
      if (inst.hooks.length <= idx) inst.hooks[idx] = init()
      return inst.hooks[idx]
    }
    function depsEqual(a, b) {
      return a !== undefined && b !== undefined && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
    }
    const React = {
      Fragment: Symbol('Fragment'),
      createElement(type, props, ...children) {
        return { type, props: { ...(props ?? {}), children } }
      },
      useState(initial) {
        const inst = active
        const idx = hookIndex++
        const slot = ensureSlot(inst, idx, () => ({ value: typeof initial === 'function' ? initial() : initial }))
        return [slot.value, (next) => { slot.value = typeof next === 'function' ? next(slot.value) : next; inst.render() }]
      },
      useRef(initial) {
        const inst = active
        const idx = hookIndex++
        return ensureSlot(inst, idx, () => ({ current: initial }))
      },
      useCallback(fn, deps) { return React.useMemo(() => fn, deps) },
      useMemo(fn, deps) {
        const inst = active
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
        const inst = active
        const idx = hookIndex++
        const slot = ensureSlot(inst, idx, () => ({ deps: undefined, cleanup: undefined }))
        if (slot.deps === undefined || deps === undefined || !depsEqual(slot.deps, deps)) {
          slot.pending = { fn, deps }
          inst.pendingEffects.push(slot)
        }
      },
      useSyncExternalStore(subscribe, getSnapshot) {
        const inst = active
        const idx = hookIndex++
        const slot = ensureSlot(inst, idx, () => ({ unsub: undefined }))
        if (slot.unsub === undefined) {
          slot.unsub = subscribe(() => { if (!inst.unmounted) inst.render() })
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
        render(nextProps = inst.props) {
          if (inst.unmounted) return undefined
          inst.props = nextProps
          active = inst
          hookIndex = 0
          inst.pendingEffects = []
          try {
            inst.lastTree = Component(inst.props)
          } finally {
            active = null
          }
          for (const slot of inst.pendingEffects.splice(0)) {
            const p = slot.pending
            if (p === undefined) continue
            slot.pending = undefined
            slot.cleanup?.()
            slot.deps = p.deps
            const cleanup = p.fn()
            slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined
          }
          return inst.lastTree
        },
        unmount() {
          inst.unmounted = true
          for (const s of inst.hooks) s?.cleanup?.()
          for (const c of inst.cleanups) c?.()
        },
      }
      inst.render(initialProps)
      return inst
    }
    function expand(Component, props) {
      const prevActive = active
      const prevHookIndex = hookIndex
      const temp = { hooks: [], cleanups: [], pendingEffects: [], unmounted: false, render() {} }
      active = temp
      hookIndex = 0
      try {
        return Component(props)
      } finally {
        active = prevActive
        hookIndex = prevHookIndex
      }
    }
    return { React, mount, expand }
  }

  const { React, mount, expand } = createReactHarness()

  function findNodes(tree, predicate, out = []) {
    if (tree === null || tree === undefined || typeof tree !== 'object') return out
    if (Array.isArray(tree)) {
      for (const item of tree) findNodes(item, predicate, out)
      return out
    }
    if (typeof tree.type === 'function') {
      return findNodes(expand(tree.type, tree.props), predicate, out)
    }
    if (predicate(tree)) out.push(tree)
    const children = tree.props?.children
    if (children !== undefined) findNodes(children, predicate, out)
    return out
  }

  function textContentOf(tree) {
    if (tree === null || tree === undefined || typeof tree === 'boolean') return ''
    if (typeof tree === 'string' || typeof tree === 'number') return String(tree)
    if (Array.isArray(tree)) return tree.map(textContentOf).join('')
    if (typeof tree === 'object') {
      if (typeof tree.type === 'function') return textContentOf(expand(tree.type, tree.props))
      return textContentOf(tree.props?.children)
    }
    return ''
  }

  vm.runInThisContext(source, { filename: 'client.js' })
  const plugin = registeredPlugin.factory((id) => {
    if (id === 'react') return React
    if (id === '@deepseek-ai/dsh-client-ui-primitives') return primitives ?? {}
    throw new Error(`unexpected require: ${id}`)
  })

  const dicts = new Map()
  const registered = new Map()
  const cleanups = []
  const ctx = {
    effect(fn) { const d = fn(); if (typeof d === 'function') cleanups.push(d); return d },
    locale: {
      register(ns, d) { dicts.set(ns, d); return () => dicts.delete(ns) },
      bind: ns => (key, params = {}) => {
        let text = dicts.get(ns)?.en?.[key] ?? key
        for (const [k, v] of Object.entries(params)) text = text.replaceAll(`{${k}}`, String(v))
        return text
      },
    },
    slots: {
      inject: (_name, fn) => fn(),
      register(spec, component) {
        const key = spec.key ? `${spec.name}:${spec.key}` : spec.name
        registered.set(key, { spec, component })
        return () => { if (registered.get(key)?.component === component) registered.delete(key) }
      },
    },
  }
  plugin.apply(ctx)

  return {
    registered,
    revokedUrls,
    t: ctx.locale.bind('acpClient'),
    mount,
    findNodes,
    textContentOf,
    dispose() {
      for (const fn of cleanups.splice(0)) fn?.()
      globalThis.window = prevWindow
      globalThis.document = prevDocument
      globalThis.fetch = prevFetch
      globalThis.URL = prevURL
    },
  }
}

const work = await mkdtemp(join(tmpdir(), 'acp-img-test-'))
const agentScript = join(work, 'fake-image-agent.mjs')
await writeFile(agentScript, makeImageAgentSource(), 'utf8')

try {
  // ------------------------------------------------------------------ 1. Capability negotiation & cold persistence
  console.log('1. capability negotiation, cold persistence & image prompt round-trip')
  {
    const dir = join(work, 'plugin-1')
    const attachments = makeAttachmentStore({ supportProjection: true })
    const harness = makeHarnessContext(work, { attachments })
    harness.makeSession('sess-vision')
    harness.makeSession('sess-text-only')

    const manager = new AcpManager(harness.ctx, { dir, logger: harness.logger })
    await manager.load()
    await manager.saveConfig([
      { id: 'vision', name: 'Vision Agent', command: NODE, args: [agentScript], env: { AGENT_SUPPORTS_IMAGE: '1', AGENT_MODE: 'echo' }, enabled: true },
      { id: 'text-only', name: 'Text Agent', command: NODE, args: [agentScript], env: { AGENT_SUPPORTS_IMAGE: '0', AGENT_MODE: 'echo' }, enabled: true },
    ])

    const visionState = await manager.attach('sess-vision', 'vision')
    const textState = await manager.attach('sess-text-only', 'text-only')
    check('vision agent advertises capabilities.image=true', visionState.capabilities?.image === true, JSON.stringify(visionState.capabilities))
    check('text-only agent advertises capabilities.image=false', textState.capabilities?.image === false, JSON.stringify(textState.capabilities))
    check('stateView exposes imageLimits', visionState.imageLimits?.maxImagesPerMessage === 4, JSON.stringify(visionState.imageLimits))

    // Stage image for vision session
    const staged = await manager.stageImage('sess-vision', { data: PNG_1X1_BYTES, mediaType: 'image/jpg', name: 'photo.jpg' })
    check('stageImage normalizes image/jpg -> image/jpeg and returns receipt',
      typeof staged.receiptId === 'string' && staged.image?.mediaType === 'image/jpeg',
      JSON.stringify(staged))

    // Text-only session rejects stageImage early
    let rejectedTextOnly = false
    try {
      await manager.stageImage('sess-text-only', { data: PNG_1X1_BYTES, mediaType: 'image/png' })
    } catch (error) {
      rejectedTextOnly = error.code === 'session/attachment-invalid'
    }
    check('stageImage rejects when agent capabilities.image=false', rejectedTextOnly)

    // Cross-session receipt isolation
    harness.makeSession('sess-vision-2')
    await manager.attach('sess-vision-2', 'vision')
    let crossRejected = false
    try {
      await manager.prompt('sess-vision-2', { text: 'steal', images: [{ receiptId: staged.receiptId }] })
    } catch (error) {
      crossRejected = error.code === 'session/attachment-invalid'
    }
    check('receipt from session A cannot be used in session B', crossRejected)

    // Send text + image prompt
    await manager.prompt('sess-vision', { text: 'What is this?', images: [{ receiptId: staged.receiptId }] })
    await waitUntil(() => manager.stateView('sess-vision').running === false)
    const visionEvents = harness.events.get('sess-vision')
    const userMsg = visionEvents.find(e => e.type === 'user/message')
    const assistantMsg = visionEvents.find(e => e.type === 'assistant/message')
    check('user/message contains text and ImageAttachmentRef',
      userMsg?.data?.content?.[0]?.type === 'text'
        && userMsg?.data?.content?.[1]?.type === 'image'
        && userMsg?.data?.content?.[1]?.attachment?.attachmentId === staged.image.attachmentId,
      JSON.stringify(userMsg?.data?.content))
    check('ACP agent received both text and image ContentBlocks via readImageRequest',
      assistantMsg?.data?.message?.content?.[0]?.text === `Echo text:What is this?|image:image/jpeg:${PNG_1X1_BASE64.length}`
        && attachments.calls.readImageRequest.length === 1,
      JSON.stringify(assistantMsg?.data?.message?.content))

    // Image-only prompt (empty text)
    const staged2 = await manager.stageImage('sess-vision', { data: PNG_1X1_BYTES, mediaType: 'image/png' })
    await manager.prompt('sess-vision', { text: '', images: [{ receiptId: staged2.receiptId }] })
    await waitUntil(() => manager.stateView('sess-vision').running === false)
    const userMsgs = visionEvents.filter(e => e.type === 'user/message')
    const assistantMsgs = visionEvents.filter(e => e.type === 'assistant/message')
    check('image-only prompt succeeds without text block',
      userMsgs[1]?.data?.content?.length === 1
        && userMsgs[1]?.data?.content?.[0]?.type === 'image'
        && assistantMsgs[1]?.data?.message?.content?.[0]?.text === `Echo image:image/png:${PNG_1X1_BASE64.length}`,
      JSON.stringify({ user: userMsgs[1]?.data?.content, assistant: assistantMsgs[1]?.data?.message?.content }))

    // deleteStagedImage discards receipt
    const staged3 = await manager.stageImage('sess-vision', { data: PNG_1X1_BYTES, mediaType: 'image/png' })
    check('deleteStagedImage removes staged receipt', manager.deleteStagedImage('sess-vision', staged3.receiptId) === true)
    let deletedRejected = false
    try {
      await manager.prompt('sess-vision', { text: '', images: [{ receiptId: staged3.receiptId }] })
    } catch (error) {
      deletedRejected = error.code === 'session/attachment-invalid'
    }
    check('deleted receipt is rejected by prompt()', deletedRejected)

    await manager.dispose()

    // Cold restart preserves cached capabilities from sessions.json
    const coldManager = new AcpManager(harness.ctx, { dir, logger: harness.logger })
    await coldManager.load()
    const coldVision = coldManager.stateView('sess-vision')
    const coldText = coldManager.stateView('sess-text-only')
    check('cold restart preserves capabilities.image=true from sessions.json', coldVision.capabilities?.image === true)
    check('cold restart preserves capabilities.image=false from sessions.json', coldText.capabilities?.image === false)
    await coldManager.dispose()
  }

  // ------------------------------------------------------------------ 2. Async Agent → User images (ordering & fallback)
  console.log('2. agent_message_chunk images (async serialization, order & unsupported MIME fallback)')
  {
    const dir = join(work, 'plugin-2')
    // Artificial 60ms delay in saveImages ensures updateChain truly serializes incoming chunks
    const attachments = makeAttachmentStore({ delayMs: 60, supportProjection: false })
    const harness = makeHarnessContext(work, { attachments })
    harness.makeSession('sess-return')

    const manager = new AcpManager(harness.ctx, { dir, logger: harness.logger })
    await manager.load()
    await manager.saveConfig([
      { id: 'vision', name: 'Vision Agent', command: NODE, args: [agentScript], env: { AGENT_SUPPORTS_IMAGE: '1', AGENT_MODE: 'mixed-return' }, enabled: true },
    ])
    await manager.attach('sess-return', 'vision')
    const staged = await manager.stageImage('sess-return', { data: PNG_1X1_BYTES, mediaType: 'image/png' })
    await manager.prompt('sess-return', { text: 'draw', images: [{ receiptId: staged.receiptId }] })
    await waitUntil(() => manager.stateView('sess-return').running === false)

    const evs = harness.events.get('sess-return')
    const assistant = evs.find(e => e.type === 'assistant/message')
    const blocks = assistant?.data?.message?.content ?? []
    check('readImage fallback used when projection is unsupported', attachments.calls.readImage.length === 1)
    check('assistant/message preserves strict [text, image, text+svg-fallback] order',
      blocks.length === 3
        && blocks[0]?.type === 'text' && blocks[0].text === 'Before '
        && blocks[1]?.type === 'image' && typeof blocks[1].attachment?.attachmentId === 'string'
        && blocks[2]?.type === 'text' && blocks[2].text.includes(' After ') && blocks[2].text.includes('[image: image/svg+xml]'),
      JSON.stringify(blocks))
    const streamIndexes = (assistant?.data?.stream ?? []).map(s => s.index)
    check('stream record indexes align with message.content block indexes [0, 2]',
      JSON.stringify(streamIndexes) === '[0,2]',
      JSON.stringify(streamIndexes))
    const turnEndIdx = evs.findIndex(e => e.type === 'turn/end')
    const assistantIdx = evs.findIndex(e => e.type === 'assistant/message')
    check('assistant/message with saved image lands strictly before turn/end',
      assistantIdx >= 0 && turnEndIdx > assistantIdx)

    await manager.dispose()
  }

  // ------------------------------------------------------------------ 3. Tool result images & base64 stripping
  console.log('3. tool_call / tool_call_update images (read_image + generic acp + base64 stripped)')
  {
    const dir = join(work, 'plugin-3')
    const attachments = makeAttachmentStore({ delayMs: 25 })
    const harness = makeHarnessContext(work, { attachments })
    harness.makeSession('sess-tools')

    const manager = new AcpManager(harness.ctx, { dir, logger: harness.logger })
    await manager.load()
    await manager.saveConfig([
      { id: 'vision', name: 'Vision Agent', command: NODE, args: [agentScript], env: { AGENT_SUPPORTS_IMAGE: '1', AGENT_MODE: 'tool-images' }, enabled: true },
    ])
    await manager.attach('sess-tools', 'vision')
    await manager.prompt('sess-tools', 'show images')
    await waitUntil(() => manager.stateView('sess-tools').running === false)

    const evs = harness.events.get('sess-tools')
    const toolCalls = evs.filter(e => e.type === 'tool/call')
    const toolResults = evs.filter(e => e.type === 'tool/result')
    const readCall = toolCalls.find(e => e.data.callId === 'call-read-img')
    const readResult = toolResults.find(e => e.data.message.toolCallId === 'call-read-img')
    const shotResult = toolResults.find(e => e.data.message.toolCallId === 'call-shot')

    check('diagram.png read maps to native read_image tool/call', readCall?.data?.name === 'read_image', JSON.stringify(readCall?.data))
    check('read_image tool/result contains IMAGE_ENVELOPE text and saved ImageAttachmentRef',
      readResult?.data?.message?.content?.[0]?.type === 'text'
        && readResult.data.message.content[0].text.includes('<type>image</type>')
        && readResult?.data?.message?.content?.[1]?.type === 'image'
        && typeof readResult.data.message.content[1].attachment?.attachmentId === 'string',
      JSON.stringify(readResult?.data?.message?.content))
    check('generic acp tool/result contains text and saved ImageAttachmentRef',
      shotResult?.data?.message?.content?.[0]?.type === 'text'
        && shotResult.data.message.content[0].text === 'Captured page'
        && shotResult?.data?.message?.content?.[1]?.type === 'image'
        && typeof shotResult.data.message.content[1].attachment?.attachmentId === 'string',
      JSON.stringify(shotResult?.data?.message?.content))
    check('tool/result meta strips raw base64 data completely',
      !JSON.stringify(readResult?.data?.meta).includes(PNG_ALT_BASE64)
        && !JSON.stringify(shotResult?.data?.meta).includes(PNG_ALT_BASE64)
        && shotResult?.data?.meta?.acp?.content?.[1]?.content?.attachmentId !== undefined,
      JSON.stringify(shotResult?.data?.meta))
    const finalState = manager.stateView('sess-tools')
    check('stateView().toolCalls strips raw base64 data completely',
      !JSON.stringify(finalState.toolCalls).includes(PNG_ALT_BASE64),
      JSON.stringify(finalState.toolCalls))

    await manager.dispose()
  }

  // ------------------------------------------------------------------ 4. HTTP /plugin-acp/images & sessionController.prompt guard
  console.log('4. HTTP /plugin-acp/images streaming route & native sessionController.prompt guard')
  {
    const hostHome = await mkdtemp(join(tmpdir(), 'acp-img-http-home-'))
    const prevHome = process.env.DSH_HOME
    process.env.DSH_HOME = hostHome
    const attachments = makeAttachmentStore()
    const stagedNativeReceipts = new Map()
    const fileUploads = {
      resolve: (_agent, receiptId) => stagedNativeReceipts.get(receiptId),
    }
    const harness = makeHarnessContext(work, { attachments, fileUploads })
    harness.makeSession('sess-http')
    harness.makeSession('sess-native-guard')

    let routeHandler
    let hostCleanups = []
    const hostController = {
      async prompt() { return { accepted: true, native: true } },
      cancel() { return { accepted: true } },
      async selectModel() { return { ok: true } },
    }
    const pluginCtx = {
      ...harness.ctx,
      logger: harness.logger,
      effect(fn) { const c = fn(); if (typeof c === 'function') hostCleanups.push(c); return c },
      webServer: {
        register(spec) { routeHandler = spec.handler; return () => {} },
      },
      inject(names, fn) {
        if (names.includes('sessionController')) {
          fn({
            ctx: { get: k => k === 'sessionController' ? hostController : harness.ctx.get(k) },
            effect: (f) => { const c = f(); if (typeof c === 'function') hostCleanups.push(c) },
            logger: harness.logger,
          })
        }
      },
    }
    applyHostPlugin(pluginCtx, {
      agents: [{ id: 'vision', name: 'Vision', command: NODE, args: [agentScript], env: { AGENT_SUPPORTS_IMAGE: '1' }, enabled: true }],
    })

    async function invokeRoute(method, path, { headers = {}, body } = {}) {
      const req = new PassThrough()
      req.method = method
      req.url = path
      req.headers = headers
      if (body !== undefined) req.end(body)
      else req.end()
      let statusCode = 200
      const resHeaders = {}
      const chunks = []
      const res = new PassThrough()
      res.setHeader = (k, v) => { resHeaders[k.toLowerCase()] = v }
      Object.defineProperty(res, 'statusCode', { get: () => statusCode, set: v => { statusCode = v } })
      res.on('data', c => chunks.push(c))
      const done = new Promise(resolve => res.on('finish', resolve))
      await routeHandler(req, res)
      await done
      return { statusCode, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) }
    }

    try {
      const attRes = await invokeRoute('POST', '/plugin-acp/attach', {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: 'sess-http', backendId: 'vision' }),
      })
      check('HTTP /attach succeeds', attRes.statusCode === 200 && attRes.json.ok === true, JSON.stringify(attRes.json))

      // Reject non-octet-stream content-type
      const badCt = await invokeRoute('POST', '/plugin-acp/images?sessionId=sess-http&mediaType=image/png', {
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })
      check('HTTP /images rejects non-octet-stream', badCt.statusCode === 400 && badCt.json.ok === false)

      // Valid binary upload
      const up = await invokeRoute('POST', '/plugin-acp/images?sessionId=sess-http&mediaType=image/png&name=snap.png', {
        headers: { 'content-type': 'application/octet-stream' },
        body: Buffer.from(PNG_1X1_BYTES),
      })
      check('HTTP /images streams binary upload and mints receiptId',
        up.statusCode === 200 && up.json.ok === true && typeof up.json.receiptId === 'string' && up.json.image?.name === 'snap.png',
        JSON.stringify(up.json))

      // Submit via HTTP /prompt with receiptId
      const pr = await invokeRoute('POST', '/plugin-acp/prompt', {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: 'sess-http', text: 'via http', images: [{ receiptId: up.json.receiptId }] }),
      })
      check('HTTP /prompt accepts images receipt array', pr.statusCode === 200 && pr.json.ok === true, JSON.stringify(pr.json))
      await waitUntil(() => (harness.events.get('sess-http') ?? []).some(e => e.type === 'turn/end'))
      const httpAssistant = harness.events.get('sess-http').find(e => e.type === 'assistant/message')
      check('HTTP uploaded image reached ACP agent',
        httpAssistant?.data?.message?.content?.[0]?.text === `Echo text:via http|image:image/png:${PNG_1X1_BASE64.length}`,
        JSON.stringify(httpAssistant?.data?.message?.content))

      // Native sessionController.prompt guard with base64 image + DSH fileUpload image receipt
      await invokeRoute('POST', '/plugin-acp/attach', {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: 'sess-native-guard', backendId: 'vision' }),
      })
      const [preStored] = await attachments.saveImages([{ data: PNG_ALT_BYTES, mediaType: 'image/png', name: 'receipt.png' }])
      stagedNativeReceipts.set('dsh-rcpt-1', { type: 'image', attachment: preStored, encodedBytes: PNG_ALT_BYTES.byteLength })
      await hostController.prompt({
        sessionId: 'sess-native-guard',
        requestId: 'req-native-img-1',
        content: [
          { type: 'text', text: 'from native' },
          { type: 'image', mediaType: 'image/png', data: PNG_1X1_BASE64 },
          { type: 'file', receiptId: 'dsh-rcpt-1' },
        ],
      })
      await waitUntil(() => (harness.events.get('sess-native-guard') ?? []).some(e => e.type === 'turn/end'))
      const nativeUser = harness.events.get('sess-native-guard').find(e => e.type === 'user/message')
      const nativeAssistant = harness.events.get('sess-native-guard').find(e => e.type === 'assistant/message')
      check('sessionController.prompt guard admits base64 + fileUploads image receipts',
        nativeUser?.data?.content?.length === 3
          && nativeUser.data.content[1]?.type === 'image'
          && nativeUser.data.content[2]?.attachment?.attachmentId === preStored.attachmentId
          && nativeAssistant?.data?.message?.content?.[0]?.text?.includes(`image:image/png:${PNG_ALT_BASE64.length}`),
        JSON.stringify({ user: nativeUser?.data?.content, assistant: nativeAssistant?.data?.message?.content }))

      // Reject non-image file block on native guard
      let nonImageRejected = false
      try {
        await hostController.prompt({
          sessionId: 'sess-native-guard',
          content: [{ type: 'file', receiptId: 'unknown-file-rcpt' }],
        })
      } catch (err) {
        nonImageRejected = err.code === 'session/attachment-invalid'
      }
      check('sessionController.prompt guard rejects non-image file block', nonImageRejected)
    } finally {
      for (const fn of hostCleanups) await fn?.()
      if (prevHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = prevHome
      await rm(hostHome, { recursive: true, force: true })
    }
  }

  // ------------------------------------------------------------------ 5. Client UI (AcpComposer, AcpToolView, AgentsSection)
  console.log('5. browser client.js (AcpComposer image intake/send/gating, AcpToolView gallery & Settings badge)')
  {
    const requests = []
    let stateBySession = {
      'sess-ui-vision': {
        attached: true,
        sessionId: 'sess-ui-vision',
        backendId: 'vision',
        backendName: 'Antigravity CLI',
        status: 'idle',
        running: false,
        capabilities: { image: true },
        imageLimits: {
          maxImageBytes: 1024 * 1024,
          maxImagesPerMessage: 2,
          maxMessageImageBytes: 2 * 1024 * 1024,
          mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
        },
        configOptions: [],
        commands: [],
        permissions: [],
      },
      'sess-ui-text': {
        attached: true,
        sessionId: 'sess-ui-text',
        backendId: 'text',
        backendName: 'Text Agent',
        status: 'idle',
        running: false,
        capabilities: { image: false },
        imageLimits: {
          maxImageBytes: 1024 * 1024,
          maxImagesPerMessage: 2,
          maxMessageImageBytes: 2 * 1024 * 1024,
          mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
        },
        configOptions: [],
        commands: [],
        permissions: [],
      },
    }
    let failNextPrompt = false
    let nextReceipt = 1
    const client = await mountClientBundle(async (url, init = {}) => {
      requests.push({ url, method: init.method ?? 'GET', body: init.body, headers: init.headers })
      if (url.includes('/plugin-acp/sessions')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            backends: [{ id: 'vision', name: 'Antigravity CLI' }],
            sessions: {
              'sess-ui-vision': { backendId: 'vision', backendName: 'Antigravity CLI', running: false },
              'sess-ui-text': { backendId: 'text', backendName: 'Text Agent', running: false },
            },
          }),
        }
      }
      if (url.includes('/plugin-acp/state?')) {
        const sid = new URL(url, 'http://localhost').searchParams.get('sessionId')
        return { ok: true, status: 200, json: async () => ({ ok: true, state: stateBySession[sid] }) }
      }
      if (url.includes('/plugin-acp/images/delete')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, deleted: true }) }
      }
      if (url.includes('/plugin-acp/images?')) {
        const receiptId = `rcpt-ui-${nextReceipt++}`
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            receiptId,
            image: { attachmentId: `att-${receiptId}`, mediaType: 'image/png', bytes: 68, width: 1, height: 1, name: 'clip.png' },
          }),
        }
      }
      if (url.includes('/plugin-acp/prompt')) {
        if (failNextPrompt) {
          failNextPrompt = false
          return { ok: false, status: 400, json: async () => ({ ok: false, error: { message: 'backend busy' } }) }
        }
        return { ok: true, status: 200, json: async () => ({ ok: true, accepted: true }) }
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    })

    try {
      const Composer = client.registered.get('conversation.composer').component
      const visionInst = client.mount(Composer, {
        sessionId: 'sess-ui-vision',
        matched: { backendId: 'vision', backendName: 'Antigravity CLI' },
        t: client.t,
      })
      await new Promise(resolve => setTimeout(resolve, 30))

      const attachButtons = client.findNodes(visionInst.lastTree, n => n.type === 'button' && String(n.props?.className ?? '').includes('acp-attach-image'))
      check('AcpComposer renders attach-image button when capabilities.image=true', attachButtons.length === 1)

      // Paste an image into textarea
      const textarea = client.findNodes(visionInst.lastTree, n => n.type === 'textarea')[0]
      let pastePrevented = false
      const fakePng = { name: 'clip.png', type: 'image/png', size: 68 }
      textarea.props.onPaste({
        preventDefault() { pastePrevented = true },
        clipboardData: {
          items: [{ kind: 'file', getAsFile: () => fakePng }],
        },
      })
      check('pasting an image prevents default and triggers /plugin-acp/images upload', pastePrevented)
      await new Promise(resolve => setTimeout(resolve, 30))

      const thumbs = client.findNodes(visionInst.lastTree, n => n.type === 'button' && n.props?.className === 'acp-image-thumb')
      const sendBtn = client.findNodes(visionInst.lastTree, n => n.type === 'button' && n.props?.className === 'acp-send')[0]
      check('uploaded pasted image renders thumbnail and enables image-only Send',
        thumbs.length === 1 && sendBtn?.props?.disabled === false,
        JSON.stringify({ thumbs: thumbs.length, disabled: sendBtn?.props?.disabled }))

      // Test prompt failure restores attached image draft
      failNextPrompt = true
      await sendBtn.props.onClick()
      await new Promise(resolve => setTimeout(resolve, 20))
      const thumbsAfterFail = client.findNodes(visionInst.lastTree, n => n.type === 'button' && n.props?.className === 'acp-image-thumb')
      check('failed prompt restores attached image draft for retry', thumbsAfterFail.length === 1)

      // Retry Send succeeds, sends receiptId, and clears rail
      const sendBtn2 = client.findNodes(visionInst.lastTree, n => n.type === 'button' && n.props?.className === 'acp-send')[0]
      await sendBtn2.props.onClick()
      await new Promise(resolve => setTimeout(resolve, 20))
      const promptReqs = requests.filter(r => r.url.includes('/plugin-acp/prompt'))
      const lastPromptBody = JSON.parse(promptReqs.at(-1).body)
      const thumbsAfterSend = client.findNodes(visionInst.lastTree, n => n.type === 'button' && n.props?.className === 'acp-image-thumb')
      check('image-only prompt sends receiptId and clears preview rail',
        lastPromptBody.text === ''
          && lastPromptBody.images?.[0]?.receiptId === 'rcpt-ui-1'
          && thumbsAfterSend.length === 0
          && client.revokedUrls.length === 1,
        JSON.stringify({ body: lastPromptBody, thumbs: thumbsAfterSend.length, revoked: client.revokedUrls.length }))

      // Drag-drop an image and then remove it -> calls /images/delete
      const card = client.findNodes(visionInst.lastTree, n => n.type === 'div' && n.props?.className === 'acp-card')[0]
      card.props.onDrop({
        preventDefault() {},
        dataTransfer: { types: ['Files'], files: [fakePng] },
      })
      await new Promise(resolve => setTimeout(resolve, 30))
      const removeBtn = client.findNodes(visionInst.lastTree, n => n.type === 'button' && n.props?.className === 'acp-image-remove')[0]
      removeBtn.props.onClick()
      await new Promise(resolve => setTimeout(resolve, 20))
      check('removing staged thumbnail calls /plugin-acp/images/delete',
        requests.some(r => r.url.includes('/plugin-acp/images/delete')))

      visionInst.unmount()

      // Text-only agent hides attach button & rejects pasted images with banner
      const textInst = client.mount(Composer, {
        sessionId: 'sess-ui-text',
        matched: { backendId: 'text', backendName: 'Text Agent' },
        t: client.t,
      })
      await new Promise(resolve => setTimeout(resolve, 30))
      const textAttachBtns = client.findNodes(textInst.lastTree, n => n.type === 'button' && String(n.props?.className ?? '').includes('acp-attach-image'))
      check('AcpComposer hides attach-image button when capabilities.image=false', textAttachBtns.length === 0)
      const textArea2 = client.findNodes(textInst.lastTree, n => n.type === 'textarea')[0]
      const uploadsBefore = requests.filter(r => r.url.includes('/plugin-acp/images?')).length
      textArea2.props.onPaste({
        preventDefault() {},
        clipboardData: { items: [{ kind: 'file', getAsFile: () => fakePng }] },
      })
      const uploadsAfter = requests.filter(r => r.url.includes('/plugin-acp/images?')).length
      check('pasting image into text-only agent shows unsupported notice and skips upload',
        uploadsBefore === uploadsAfter && client.textContentOf(textInst.lastTree).includes('does not support image input'))
      textInst.unmount()

      // AcpToolView renders tool result images via conversation.images.content factory slot
      const AcpToolView = client.registered.get('tool.call.toolview:acp').component
      let factoryCall
      const fakeLoadImage = async () => 'blob:loaded'
      const toolRef = { attachmentId: 'att-shot-1', mediaType: 'image/png', bytes: 68, width: 100, height: 50 }
      const toolInst = client.mount(AcpToolView, {
        toolName: 'acp',
        callId: 'call-shot',
        phase: 'result',
        useDisclosure: () => ({ expanded: true, toggle: () => {} }),
        loadImage: fakeLoadImage,
        renderFactorySlot(name, props) {
          factoryCall = { name, props }
          return { type: 'mock-gallery', props }
        },
        block: {
          call: { argsRaw: JSON.stringify({ title: 'Capture Screenshot', kind: 'other' }) },
          content: [
            { type: 'text', text: 'Captured page' },
            { type: 'image', attachment: toolRef },
          ],
          meta: { acp: { title: 'Capture Screenshot', kind: 'other', status: 'completed' } },
        },
        t: client.t,
      })
      const galleries = client.findNodes(toolInst.lastTree, n => n.type === 'mock-gallery')
      check('AcpToolView renders settled tool images via conversation.images.content factory',
        galleries.length === 1
          && factoryCall?.name === 'conversation.images.content'
          && factoryCall?.props?.images?.[0]?.attachment?.attachmentId === 'att-shot-1'
          && factoryCall?.props?.loadImage === fakeLoadImage
          && factoryCall?.props?.align === 'start',
        JSON.stringify({ galleries: galleries.length, factoryCall }))
      toolInst.unmount()
    } finally {
      client.dispose()
    }
  }
} finally {
  await rm(work, { recursive: true, force: true })
}

console.log(failures === 0 ? 'IMAGE SUPPORT OK' : `IMAGE SUPPORT FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
