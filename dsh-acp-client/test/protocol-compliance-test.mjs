/**
 * ACP protocol compliance regression tests.
 *
 * Verifies:
 *   1. `initialize` advertises `session.configOptions.boolean` and rejects
 *      unsupported agent `protocolVersion` values.
 *   2. `tool_call` / `tool_call_update` preserves `rawInput`, `locations`, and
 *      `rawOutput` across incremental updates, and unseen `tool_call_update`
 *      events materialize `assistant/message` + `tool/call` before `tool/result`.
 *   3. Permission requests arriving after `session/cancel` (`cancelRequested`)
 *      are immediately answered as `cancelled` without invoking UI/approval.
 *   4. Inbound `$/cancel_request` cancels pending inline and native permissions.
 *   5. Agents exposing mode exclusively through `configOptions` use
 *      `session/set_config_option` directly without calling deprecated
 *      `session/set_mode`, and boolean config options round-trip.
 *   6. `fs/read_text_file` missing files return `-32002` and `..env` inside the
 *      workspace is permitted while `../outside.txt` is rejected (`-32602`).
 *   7. `session/load` replay suppresses transcript chunks while preserving
 *      `available_commands_update` and `usage_update`.
 *
 * Run: node test/protocol-compliance-test.mjs
 */

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AcpManager } from '../lib/manager.js'

const fixture = fileURLToPath(new URL('./fixtures/fake-protocol-agent.mjs', import.meta.url))
const NODE = process.execPath

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ok   ${label}`)
    return
  }
  failures += 1
  console.log(`  FAIL ${label}${detail === undefined ? '' : ` — ${detail}`}`)
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

async function readLog(logPath) {
  const raw = await readFile(logPath, 'utf8').catch(() => '')
  return raw.trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
}

function makeHost({ work, sessionId, approval } = {}) {
  const events = []
  const session = {
    id: sessionId,
    header: { id: sessionId, cwd: work, version: 4, createdAt: Date.now() },
    append(type, data) {
      const event = { type, seq: events.length, time: Date.now(), data }
      events.push(event)
      return event
    },
  }
  const agentObj = { id: sessionId, session, ctx: { on: () => () => {} } }
  const ctx = {
    sessions: { get: id => id === sessionId ? session : undefined, flush: async () => true },
    agents: {
      get: () => approval === undefined ? undefined : agentObj,
      turnBoundaryOf: () => {
        let lastTurn = 0
        let openTurnStartSeq = null
        for (const [index, event] of events.entries()) {
          if (event.type === 'turn/start') openTurnStartSeq = index
          if (event.type === 'turn/end') {
            lastTurn = Math.max(lastTurn, Number(event.data.turn) || 0)
            openTurnStartSeq = null
          }
        }
        return { lastTurn, openTurnStartSeq }
      },
    },
    get: (name) => {
      if (name === 'workingDirectory') return { get: () => work, defaultDirectory: work }
      if (name === 'approval') return approval
      return undefined
    },
    emit: () => {},
  }
  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }
  return { session, events, ctx, logger }
}

async function waitTurnEnd(events, afterIndex = 0, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (events.slice(afterIndex).some(event => event.type === 'turn/end')) return
    await wait(25)
  }
  throw new Error('turn/end did not arrive in time')
}

function approvalStub(decide) {
  const calls = []
  return {
    calls,
    async request(req) {
      calls.push(req)
      const id = `ask-${calls.length}`
      req.agent.session.append('approval/asked', { id, toolName: req.toolName, callId: req.callId })
      const outcome = await new Promise((resolve) => {
        if (req.signal?.aborted) resolve('cancelled')
        req.signal?.addEventListener('abort', () => resolve('cancelled'), { once: true })
        void Promise.resolve(decide(req)).then(resolve, () => resolve('unavailable'))
      })
      req.agent.session.append('approval/decided', { id, outcome })
      return outcome
    },
  }
}

const work = await mkdtemp(join(tmpdir(), 'acp-proto-work-'))
const pluginDir = await mkdtemp(join(tmpdir(), 'acp-proto-plugin-'))
const logPath = join(work, 'proto.jsonl')
const sessionId = 'session-proto-main'

try {
  // ------------------------------------------------------------------ 1. protocolVersion check
  console.log('1. initialize capabilities & protocolVersion mismatch')
  {
    const host = makeHost({ work, sessionId })
    const manager = new AcpManager(host.ctx, { dir: pluginDir, logger: host.logger })
    await manager.load()
    let rejected = false
    try {
      await manager.testAgentDraft({
        id: 'bad-ver',
        name: 'Bad Version',
        command: NODE,
        args: [fixture],
        env: { FAKE_PROTO_LOG: logPath, FAKE_PROTO_VERSION: '2' },
      })
    } catch (error) {
      rejected = /unsupported ACP protocol version/i.test(error?.message ?? '')
    } finally {
      await manager.dispose()
    }
    check('unsupported protocolVersion is rejected', rejected)
  }

  // ------------------------------------------------------------------ 2-6. main lifecycle
  console.log('2. capabilities, incremental tools, mode via configOptions, boolean, fs')
  {
    const host = makeHost({ work, sessionId })
    const manager = new AcpManager(host.ctx, { dir: pluginDir, logger: host.logger })
    await manager.load()
    await manager.saveConfig([{
      id: 'proto',
      name: 'Fake Proto',
      command: NODE,
      args: [fixture],
      env: { FAKE_PROTO_LOG: logPath },
      enabled: true,
    }])

    const attached = await manager.attach(sessionId, 'proto')
    check('attached successfully', attached.attached === true)

    let entries = await readLog(logPath)
    const initEntry = entries.findLast(entry => entry.event === 'initialize')
    check('boolean config capability advertised', initEntry?.clientCapabilities?.session?.configOptions?.boolean !== undefined,
      JSON.stringify(initEntry?.clientCapabilities))

    // Mode switch & boolean option
    await manager.setMode(sessionId, 'code')
    await manager.setConfigOption(sessionId, 'fast', true, 'boolean')
    const afterConfig = manager.stateView(sessionId)
    check('mode updated to code', afterConfig.currentModeId === 'code')
    check('boolean option updated to true', afterConfig.configOptions.find(o => o.id === 'fast')?.currentValue === true)
    entries = await readLog(logPath)
    check('deprecated session/set_mode was NOT called when modes came from configOptions',
      !entries.some(entry => entry.event === 'set_mode'), JSON.stringify(entries.filter(e => e.event === 'set_mode')))
    check('boolean option sent with type=boolean',
      entries.some(entry => entry.event === 'set_config' && entry.configId === 'fast' && entry.value === true && entry.type === 'boolean'))

    // Incremental tool_call_update + unseen tool_call_update + resource_link chunk
    let startIdx = host.events.length
    await manager.prompt(sessionId, 'incremental-tools')
    await waitTurnEnd(host.events, startIdx)
    const turnEvents = host.events.slice(startIdx)

    const readResult = turnEvents.find(e => e.type === 'tool/result' && e.data.message.toolCallId === 'read-1')
    check('incremental read result preserved rawInput/locations path',
      readResult?.data.meta?.path === join(work, 'src/a.ts'), JSON.stringify(readResult?.data.meta))
    check('incremental read meta.acp kept rawInput',
      readResult?.data.meta?.acp?.rawInput?.file_path === 'src/a.ts', JSON.stringify(readResult?.data.meta?.acp))
    check('incremental read meta.acp kept locations',
      readResult?.data.meta?.acp?.locations?.[0]?.path === 'src/a.ts', JSON.stringify(readResult?.data.meta?.acp))

    const directCallIdx = turnEvents.findIndex(e => e.type === 'tool/call' && e.data.callId === 'direct-1')
    const directResultIdx = turnEvents.findIndex(e => e.type === 'tool/result' && e.data.message.toolCallId === 'direct-1')
    const directAdIdx = turnEvents.findIndex(e =>
      e.type === 'assistant/message'
      && (e.data.message.content ?? []).some(block => block.type === 'tool-call' && block.id === 'direct-1'))
    check('unseen tool_call_update materialized tool-call advertisement + tool/call before tool/result',
      directAdIdx >= 0 && directCallIdx > directAdIdx && directResultIdx > directCallIdx,
      `${directAdIdx}/${directCallIdx}/${directResultIdx}`)
    check('unseen execute tool_call_update classified as bash with exit marker',
      turnEvents[directCallIdx]?.data.name === 'bash'
      && turnEvents[directResultIdx]?.data.message.content?.[0]?.text?.includes('[exit code: 0]'))

    const resourceText = turnEvents
      .filter(e => e.type === 'assistant/message')
      .flatMap(e => e.data.message.content ?? [])
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('')
    check('non-text agent_message_chunk rendered as placeholder',
      resourceText.includes('[resource: report.md]'), resourceText)

    // fs checks
    startIdx = host.events.length
    await manager.prompt(sessionId, 'fs-checks')
    await waitTurnEnd(host.events, startIdx)
    entries = await readLog(logPath)
    const readMissing = entries.findLast(e => e.event === 'read-missing')
    const writeDotDotEnv = entries.findLast(e => e.event === 'write-dotdotenv')
    const writeOutside = entries.findLast(e => e.event === 'write-outside')
    check('missing file maps to ACP -32002', readMissing?.ok === false && readMissing?.code === -32002, JSON.stringify(readMissing))
    check('..env inside workspace is writable', writeDotDotEnv?.ok === true, JSON.stringify(writeDotDotEnv))
    check('../outside.txt is rejected (-32602)', writeOutside?.ok === false && writeOutside?.code === -32602, JSON.stringify(writeOutside))

    // $/cancel_request on inline permission
    startIdx = host.events.length
    await manager.prompt(sessionId, 'peer-cancel-permission')
    await waitTurnEnd(host.events, startIdx)
    entries = await readLog(logPath)
    const peerInline = entries.findLast(e => e.event === 'peer-cancel-result')
    check('$/cancel_request settles inline permission as -32800', peerInline?.ok === false && peerInline?.code === -32800, JSON.stringify(peerInline))
    check('$/cancel_request clears pending inline permission', manager.stateView(sessionId).permissions.length === 0)

    await manager.dispose()
  }

  // ------------------------------------------------------------------ 3. cancelRequested + $/cancel_request on native approval
  console.log('3. cancelRequested permission guard & $/cancel_request on native approval')
  {
    const approval = approvalStub(() => new Promise(() => {}))
    const host = makeHost({ work, sessionId, approval })
    const manager = new AcpManager(host.ctx, { dir: pluginDir, logger: host.logger })
    await manager.load()
    await manager.saveConfig([{
      id: 'proto',
      name: 'Fake Proto',
      command: NODE,
      args: [fixture],
      env: { FAKE_PROTO_LOG: logPath },
      enabled: true,
    }])

    let startIdx = host.events.length
    await manager.prompt(sessionId, 'late-cancel-permission')
    for (let i = 0; i < 100; i += 1) {
      const seen = await readLog(logPath)
      if (seen.some(e => e.event === 'prompt' && e.text === 'late-cancel-permission')) break
      await wait(20)
    }
    await manager.cancel(sessionId)
    await waitTurnEnd(host.events, startIdx)
    const entries = await readLog(logPath)
    const lateResp = entries.findLast(e => e.event === 'late-permission-response')
    check('permission arriving after cancel does not invoke native approval', approval.calls.length === 0)
    check('permission arriving after cancel returns cancelled outcome',
      lateResp?.response?.outcome?.outcome === 'cancelled', JSON.stringify(lateResp))
    check('no inline permission leaked after cancel', manager.stateView(sessionId).permissions.length === 0)

    // $/cancel_request while native approval is pending
    startIdx = host.events.length
    await manager.prompt(sessionId, 'peer-cancel-permission')
    await waitTurnEnd(host.events, startIdx)
    const entries2 = await readLog(logPath)
    const peerNative = entries2.findLast(e => e.event === 'peer-cancel-result')
    check('$/cancel_request aborts native approval signal', approval.calls.length === 1 && approval.calls[0].signal.aborted === true)
    check('$/cancel_request settles native permission as -32800', peerNative?.ok === false && peerNative?.code === -32800, JSON.stringify(peerNative))

    await manager.dispose()
  }

  // ------------------------------------------------------------------ 4. session/load replay preservation + preference restore via configOptions
  console.log('4. session/load keeps commands/usage & restores mode via set_config_option')
  {
    const logLoadPath = join(work, 'proto-load.jsonl')
    const host = makeHost({ work, sessionId })
    const manager = new AcpManager(host.ctx, { dir: pluginDir, logger: host.logger })
    await manager.load()
    await manager.saveConfig([{
      id: 'proto',
      name: 'Fake Proto',
      command: NODE,
      args: [fixture],
      env: { FAKE_PROTO_LOG: logLoadPath, FAKE_PROTO_LOAD: '1' },
      enabled: true,
    }])

    await manager.prompt(sessionId, 'after-load')
    await waitTurnEnd(host.events, 0)
    const state = manager.stateView(sessionId)
    const texts = host.events
      .filter(e => e.type === 'assistant/message')
      .flatMap(e => e.data.message.content ?? [])
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('')
    check('session/load suppressed replayed transcript chunk', !texts.includes('replayed-old-turn'), texts)
    check('session/load preserved available_commands_update', state.commands?.[0]?.name === 'check', JSON.stringify(state.commands))
    check('session/load preserved usage_update', state.usage?.used === 1200 && state.usage?.size === 8000, JSON.stringify(state.usage))
    check('session/load restored mode & boolean preferences', texts.includes('mode=code fast=true'), texts)
    const entries = await readLog(logLoadPath)
    check('restore used set_config_option instead of deprecated set_mode',
      !entries.some(e => e.event === 'set_mode')
      && entries.some(e => e.event === 'set_config' && e.configId === 'mode' && e.value === 'code')
      && entries.some(e => e.event === 'set_config' && e.configId === 'fast' && e.value === true && e.type === 'boolean'),
      JSON.stringify(entries))

    await manager.dispose()
  }
} catch (error) {
  failures += 1
  console.error('PROTOCOL COMPLIANCE TEST FAILED:', error)
} finally {
  await rm(work, { recursive: true, force: true }).catch(() => {})
  await rm(pluginDir, { recursive: true, force: true }).catch(() => {})
}

console.log(failures === 0 ? 'PROTOCOL COMPLIANCE OK' : `PROTOCOL COMPLIANCE FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
