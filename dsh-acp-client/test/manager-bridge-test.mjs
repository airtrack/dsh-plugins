/**
 * Host-bridge test: drives AcpManager against DSH's own ACP server with a
 * stub Session that records every appended event. Verifies the ACP→DSH event
 * sequence, assistant stream records, and tool-call/result pairing without a
 * browser.
 *
 * Run:
 *   ELECTRON_RUN_AS_NODE=1 "<Electron>" test/manager-bridge-test.mjs
 */

import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { AcpManager } from '../lib/manager.js'

const fmt = await import('file:///Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-session-format-v3-to-v4/lib/index.js')
const ses = await import('file:///Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-session/lib/index.js')

const ELECTRON = '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'
const DSH_BIN = '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js'

const home = await mkdtemp(join(tmpdir(), 'dsh-acp-bridge-home-'))
const workspace = await mkdtemp(join(tmpdir(), 'dsh-acp-bridge-work-'))
const pluginDir = await mkdtemp(join(tmpdir(), 'dsh-acp-bridge-plugin-'))
await mkdir(join(home, 'profiles'), { recursive: true })
const dshHome = join(homedir(), '.dsh')
await copyFile(join(dshHome, '.credentials.yaml'), join(home, '.credentials.yaml')).catch(() => {})
await copyFile(join(dshHome, '.env'), join(home, '.env')).catch(() => {})

const sessionId = 'session-bridge-test'
let seq = 0
const events = []
const session = {
  id: sessionId,
  header: { id: sessionId, cwd: workspace, version: 4, createdAt: Date.now() },
  append(type, data, options) {
    const event = { type, seq: seq++, time: Date.now(), data }
    events.push({ ...event, options })
    return event
  },
}
const sessions = new Map([[sessionId, session]])
const streamFrames = []
const ctx = {
  sessions: {
    get: id => sessions.get(id),
    flush: async () => true,
  },
  agents: {
    turnBoundaryOf: () => ({
      lastTurn: events.reduce((last, event) => event.type === 'turn/end' ? Math.max(last, event.data.turn) : last, 0),
      openTurnStartSeq: null,
    }),
    get: () => undefined,
  },
  workingDirectory: {
    get: s => s.header.cwd,
    defaultDirectory: workspace,
  },
  get: () => undefined,
  emit: (name, payload) => {
    if (name === 'agent/assistant-stream') streamFrames.push(payload.frame)
  },
}
const logger = {
  info: message => console.log('[info]', message),
  warn: message => console.log('[warn]', message),
  error: message => console.log('[error]', message),
  debug: () => {},
}

const manager = new AcpManager(ctx, { dir: pluginDir, logger })
await manager.load()
await manager.saveConfig([
  {
    id: 'dsh-acp',
    name: 'DSH ACP (local)',
    command: ELECTRON,
    args: [DSH_BIN, 'acp'],
    env: { ELECTRON_RUN_AS_NODE: '1', DSH_HOME: home, HOME: home },
    enabled: true,
  },
])

const fail = message => { throw new Error(message) }
const textOf = event => (event.data.message?.content ?? []).filter(block => block.type === 'text').map(block => block.text).join('')

try {
  const state = await manager.attach(sessionId, 'dsh-acp')
  console.log('attached:', JSON.stringify({ backend: state.backendName, configOptions: state.configOptions.length, model: state.modelLabel }))

  await manager.prompt(sessionId, 'Reply with exactly: ACP HARNESS OK. Do not use any tools.')
  for (let i = 0; i < 240; i += 1) {
    const current = manager.stateView(sessionId)
    if (current.running !== true && current.status === 'idle') break
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  const final = manager.stateView(sessionId)
  console.log('prompt status:', final.status, 'error:', final.lastError)
  if (final.lastError !== null) fail(`prompt failed: ${final.lastError}`)

  console.log('\n--- event sequence (first prompt) ---')
  for (const event of events) console.log(event.seq, event.type, event.type === 'assistant/message' ? JSON.stringify(textOf(event)).slice(0, 80) : '')

  const assistant = events.find(event => event.type === 'assistant/message')
  if (assistant === undefined) fail('no assistant/message event')
  if (!textOf(assistant).includes('ACP HARNESS OK')) fail(`unexpected assistant text: ${textOf(assistant)}`)
  if (!Array.isArray(assistant.data.stream) || assistant.data.stream.length === 0) fail('assistant message has no stream records')
  if (assistant.data.message.source.provider !== 'acp:dsh-acp') fail('assistant provider is not the ACP backend')
  if (assistant.options?.surfaceOp !== 'append') fail('assistant event lacks surfaceOp append')

  const turnStart = events.find(event => event.type === 'turn/start')
  const turnEnd = [...events].reverse().find(event => event.type === 'turn/end')
  if (turnStart === undefined || turnEnd === undefined) fail('missing turn boundaries')
  if (turnEnd.data.reason?.kind !== 'completed') fail(`unexpected turn end: ${JSON.stringify(turnEnd.data.reason)}`)
  if (!events.some(event => event.type === 'step/start') || !events.some(event => event.type === 'step/end')) fail('missing step boundaries')

  console.log('\n--- tool prompt ---')
  const before = events.length
  await manager.prompt(sessionId, 'Create a file named probe.txt in the workspace containing the single line "probe". Then reply with just: done.')
  for (let i = 0; i < 480; i += 1) {
    const current = manager.stateView(sessionId)
    if (current.running !== true) break
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  const toolState = manager.stateView(sessionId)
  console.log('tool prompt status:', toolState.status, 'error:', toolState.lastError)
  const toolEvents = events.slice(before)
  for (const event of toolEvents) {
    if (event.type === 'tool/call') console.log('tool/call', event.data.callId, event.data.name, event.data.arguments.slice(0, 120))
    if (event.type === 'tool/result') console.log('tool/result', event.data.message.toolCallId, JSON.stringify(event.data.meta).slice(0, 160))
  }
  const call = toolEvents.find(event => event.type === 'tool/call')
  const result = toolEvents.find(event => event.type === 'tool/result')
  if (call === undefined || result === undefined) fail('tool prompt did not produce a call/result pair')
  if (result.data.message.toolCallId !== call.data.callId) fail('tool result callId does not match the call')
  if (result.data.meta?.acp === undefined) fail('tool result is missing ACP presentation meta')

  console.log('\n--- live stream frames ---')
  console.log('frames:', streamFrames.length, 'first:', JSON.stringify(streamFrames[0]), 'last:', JSON.stringify(streamFrames.at(-1)))
  if (!streamFrames.some(frame => frame.type === 'start')) fail('no live start frame')
  if (!streamFrames.some(frame => frame.type === 'chunk')) fail('no live chunk frame')
  if (!streamFrames.some(frame => frame.type === 'end')) fail('no live end frame')
  for (let index = 1; index < streamFrames.length; index += 1) {
    if (streamFrames[index].revision !== streamFrames[index - 1].revision + 1) {
      fail(`live revisions are not consecutive: ${streamFrames[index - 1].revision} -> ${streamFrames[index].revision}`)
    }
  }
  console.log('live revisions consecutive:', streamFrames.length)

  console.log('\n--- tool lifecycle ---')
  const advertised = new Map()
  const settled = new Set()
  for (const event of events) {
    if (event.type === 'assistant/message') {
      for (const block of event.data.message.content) {
        if (block.type === 'tool-call') advertised.set(block.id, block)
      }
    }
    if (event.type === 'tool/call') {
      const block = advertised.get(event.data.callId)
      if (block === undefined) fail(`tool/call ${event.data.callId} was not advertised in an assistant message`)
      if (block.name !== event.data.name || block.arguments !== event.data.arguments) {
        fail(`tool/call ${event.data.callId} does not match its advertised block`)
      }
    }
    if (event.type === 'tool/result') {
      settled.add(event.data.message.toolCallId)
    }
    if (event.type === 'step/end') {
      for (const id of advertised.keys()) {
        if (!settled.has(id)) fail(`step/end leaves advertised tool ${id} unresolved`)
      }
    }
  }
  console.log('advertised tool calls:', advertised.size, 'settled:', settled.size)

  console.log('\n--- V4 format validation ---')
  const artifactEvents = events.map(({ options, ...event }) => ({
    ...event,
    ...(options?.surfaceOp === undefined ? {} : { surfaceOp: options.surfaceOp }),
  }))
  fmt.restoreReleasedV4Artifact({
    header: {
      version: 4,
      id: sessionId,
      createdAt: Date.now(),
      isSeeded: false,
      delegationDepth: 0,
      cwd: workspace,
    },
    events: artifactEvents,
    inheritedEventCount: 0,
  }, ses.KNOWN_SESSION_EVENT_TYPES)
  console.log('V4 validation passed:', artifactEvents.length, 'events')

  console.log('\n--- cold-load path ---')
  const cold = await manager.stateView(sessionId)
  console.log('cold state:', cold.status, cold.attached, cold.configOptions.length)
  console.log('\nBRIDGE TEST OK')
} catch (error) {
  console.error('\nBRIDGE TEST FAILED:', error)
  console.error('events:', events.map(event => event.type).join(', '))
  process.exitCode = 1
} finally {
  await manager.dispose().catch(() => {})
  await rm(home, { recursive: true, force: true }).catch(() => {})
  await rm(workspace, { recursive: true, force: true }).catch(() => {})
  await rm(pluginDir, { recursive: true, force: true }).catch(() => {})
}
