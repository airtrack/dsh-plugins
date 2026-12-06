/**
 * Native approval tests: when the host composes DSH's approval service, an
 * ACP permission request must arrive there (not in the plugin's own panel),
 * map back to the one-shot ACP option, and leave its audit pair inside the
 * turn. A scripted ACP agent (test/fixtures/fake-permission-agent.mjs) makes
 * the exchange deterministic.
 *
 * Run: node test/native-approval-test.mjs
 */

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AcpManager, permissionOptionFor } from '../lib/manager.js'

const fixture = fileURLToPath(new URL('./fixtures/fake-permission-agent.mjs', import.meta.url))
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

async function harness(options = {}) {
  const { approval = undefined, variant = 'once', cold = false, liveAgent = true } = options
  const work = await mkdtemp(join(tmpdir(), 'acp-native-work-'))
  const pluginDir = await mkdtemp(join(tmpdir(), 'acp-native-plugin-'))
  const logPath = join(work, 'permission.jsonl')
  const sessionId = `session-native-${Math.random().toString(36).slice(2, 8)}`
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
  const agent = { id: sessionId, session, ctx: { on: () => () => {} } }
  let live = cold !== true
  let resumes = 0
  const ctx = {
    sessions: { get: id => id === sessionId && live ? session : undefined, flush: async () => true },
    agents: {
      get: () => liveAgent ? agent : undefined,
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
      if (name === 'sessionController') {
        return {
          resolveAgent: async () => {
            resumes += 1
            live = true
            return { agent }
          },
        }
      }
      return undefined
    },
    emit: () => {},
  }
  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }
  const manager = new AcpManager(ctx, { dir: pluginDir, logger })
  await manager.load()
  await manager.saveConfig([{
    id: 'fake',
    name: 'Fake Agent',
    command: NODE,
    args: [fixture],
    env: { FAKE_PERMISSION_LOG: logPath, FAKE_PERMISSION_OPTIONS: variant },
    enabled: true,
  }])
  return {
    manager,
    sessionId,
    events,
    logPath,
    resumes: () => resumes,
    async run() {
      await manager.attach(sessionId, 'fake')
      await manager.prompt(sessionId, 'Run git status')
    },
    async settle(timeoutMs = 20_000) {
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        const state = manager.stateView(sessionId)
        if (state.running !== true && events.some(event => event.type === 'turn/end')) return state
        await wait(50)
      }
      throw new Error('the scripted turn did not finish')
    },
    async response() {
      const lines = (await readFile(logPath, 'utf8')).trim().split('\n').filter(Boolean)
      const permission = lines.map(line => JSON.parse(line)).find(entry => entry.event === 'permission-response')
      return permission?.response
    },
    async close() {
      await manager.dispose().catch(() => {})
      await rm(work, { recursive: true, force: true }).catch(() => {})
      await rm(pluginDir, { recursive: true, force: true }).catch(() => {})
    },
  }
}

/** Approval stub: mimics the service's policy-free waterfall + audit pair. */
function approvalService(decide) {
  const calls = []
  return {
    calls,
    async request(req) {
      calls.push(req)
      const id = `ask-${calls.length}`
      req.agent.session.append('approval/asked', {
        id,
        toolName: req.toolName,
        ...(req.callId === undefined ? {} : { callId: req.callId }),
        ...(req.reason === undefined ? {} : { reason: req.reason }),
      })
      const outcome = await new Promise((resolve) => {
        if (req.signal !== undefined) {
          if (req.signal.aborted) resolve('cancelled')
          req.signal.addEventListener('abort', () => resolve('cancelled'), { once: true })
        }
        void Promise.resolve(decide(req)).then(resolve, () => resolve('unavailable'))
      })
      req.agent.session.append('approval/decided', { id, outcome })
      return outcome
    },
  }
}

function orderOf(events, type) {
  return events.map((event, index) => event.type === type ? index : -1).filter(index => index >= 0)
}

// ---------------------------------------------------------------- mapping helper
console.log('permissionOptionFor')
{
  const options = [
    { optionId: 'allow_once', kind: 'allow_once' },
    { optionId: 'allow_always', kind: 'allow_always' },
    { optionId: 'reject_once', kind: 'reject_once' },
  ]
  check('allowed-once selects allow_once', permissionOptionFor(options, 'allowed-once') === 'allow_once')
  check('rejected selects reject_once', permissionOptionFor(options, 'rejected') === 'reject_once')
  check('cancelled selects none', permissionOptionFor(options, 'cancelled') === undefined)
  check('unavailable selects none', permissionOptionFor(options, 'unavailable') === undefined)
  check('missing one-shot kind selects none', permissionOptionFor([{ optionId: 'a', kind: 'allow_always' }], 'allowed-once') === undefined)
}

// ---------------------------------------------------------------- allow once
console.log('native approval: allow once')
{
  const approval = approvalService(() => 'allowed-once')
  const h = await harness({ approval })
  try {
    await h.run()
    const state = await h.settle()
    const response = await h.response()
    const call = approval.calls[0]
    check('one approval request', approval.calls.length === 1)
    check('toolName is acp', call?.toolName === 'acp', call?.toolName)
    check('callId is the ACP tool call', call?.callId === 'call-1', call?.callId)
    check('reason names the agent', typeof call?.reason === 'string' && call.reason.includes('Fake Agent'), call?.reason)
    check('reason carries the command', typeof call?.reason === 'string' && call.reason.includes('git status'), call?.reason)
    check('displayReason has en+zh', call?.displayReason?.en !== undefined && call?.displayReason?.zh !== undefined)
    check('signal was passed', call?.signal instanceof AbortSignal)
    check('ACP response selected allow_once', response?.outcome?.outcome === 'selected' && response?.outcome?.optionId === 'allow_once', JSON.stringify(response))
    const asked = orderOf(h.events, 'approval/asked')[0]
    const decided = orderOf(h.events, 'approval/decided')[0]
    const ended = orderOf(h.events, 'turn/end')[0]
    check('audit pair exists', asked !== undefined && decided !== undefined)
    check('audit pair inside the turn', asked < decided && decided < ended, `${asked}/${decided}/${ended}`)
    check('turn completed', state.status === 'idle')
  } finally {
    await h.close()
  }
}

// ---------------------------------------------------------------- reject
console.log('native approval: reject')
{
  const approval = approvalService(() => 'rejected')
  const h = await harness({ approval })
  try {
    await h.run()
    await h.settle()
    const response = await h.response()
    check('ACP response selected reject_once', response?.outcome?.outcome === 'selected' && response?.outcome?.optionId === 'reject_once', JSON.stringify(response))
  } finally {
    await h.close()
  }
}

// ------------------------------------------------- native unavailable -> inline
console.log('native approval: unavailable falls back to the inline panel')
{
  const approval = approvalService(() => 'unavailable')
  const h = await harness({ approval })
  try {
    await h.run()
    let pending
    for (let index = 0; index < 200 && pending === undefined; index += 1) {
      pending = h.manager.stateView(h.sessionId).permissions[0]
      if (pending === undefined) await wait(25)
    }
    check('native approval was attempted', approval.calls.length === 1)
    check('inline panel holds the request', pending !== undefined)
    await h.manager.answerPermission(h.sessionId, pending.id, 'allow_once')
    await h.settle()
    const response = await h.response()
    check('ACP response selected allow_once', response?.outcome?.optionId === 'allow_once', JSON.stringify(response))
  } finally {
    await h.close()
  }
}

// ---------------------------------------------------------------- cancel aborts
console.log('native approval: cancel withdraws the prompt')
{
  const approval = approvalService(() => new Promise(() => {}))
  const h = await harness({ approval })
  try {
    await h.run()
    for (let index = 0; index < 200 && approval.calls.length === 0; index += 1) await wait(25)
    check('approval is pending', approval.calls.length === 1)
    await h.manager.cancel(h.sessionId)
    await h.settle()
    const response = await h.response()
    check('signal aborted', approval.calls[0]?.signal?.aborted === true)
    check('ACP response is cancelled', response?.outcome?.outcome === 'cancelled', JSON.stringify(response))
    check('turn closed after the audit pair', orderOf(h.events, 'approval/decided')[0] < orderOf(h.events, 'turn/end')[0])
  } finally {
    await h.close()
  }
}

// ---------------------------------------------------------------- inline fallback
console.log('inline fallback: options without allow_once')
{
  const approval = approvalService(() => 'allowed-once')
  const h = await harness({ approval, variant: 'always-only' })
  try {
    await h.run()
    // The inline panel is the only surface for an always-only option set.
    let pending
    for (let index = 0; index < 200 && pending === undefined; index += 1) {
      pending = h.manager.stateView(h.sessionId).permissions[0]
      if (pending === undefined) await wait(25)
    }
    check('inline panel holds the request', pending !== undefined)
    check('no native approval was requested', approval.calls.length === 0)
    await h.manager.answerPermission(h.sessionId, pending.id, 'allow_always')
    await h.settle()
    const response = await h.response()
    check('ACP response selected allow_always', response?.outcome?.optionId === 'allow_always', JSON.stringify(response))
  } finally {
    await h.close()
  }
}

console.log('inline fallback: no approval service composed')
{
  const h = await harness({ approval: undefined })
  try {
    await h.run()
    let pending
    for (let index = 0; index < 200 && pending === undefined; index += 1) {
      pending = h.manager.stateView(h.sessionId).permissions[0]
      if (pending === undefined) await wait(25)
    }
    check('inline panel holds the request', pending !== undefined)
    await h.manager.answerPermission(h.sessionId, pending.id, 'allow_once')
    await h.settle()
    const response = await h.response()
    check('ACP response selected allow_once', response?.outcome?.optionId === 'allow_once', JSON.stringify(response))
  } finally {
    await h.close()
  }
}

// ---------------------------------------------------------- cold session resume
console.log('cold session: resume through the Session controller')
{
  const approval = approvalService(() => 'allowed-once')
  const h = await harness({ approval, cold: true })
  try {
    await h.run()
    await h.settle()
    check('the controller resumed the session', h.resumes() === 1)
    check('native approval served the request', approval.calls.length === 1)
    const response = await h.response()
    check('ACP response selected allow_once', response?.outcome?.optionId === 'allow_once', JSON.stringify(response))
  } finally {
    await h.close()
  }
}

// ---------------------------------------------------------- no live agent
console.log('live session without an agent falls back to the inline panel')
{
  const approval = approvalService(() => 'allowed-once')
  const h = await harness({ approval, liveAgent: false })
  try {
    await h.run()
    let pending
    for (let index = 0; index < 200 && pending === undefined; index += 1) {
      pending = h.manager.stateView(h.sessionId).permissions[0]
      if (pending === undefined) await wait(25)
    }
    check('native approval was not requested', approval.calls.length === 0)
    check('inline panel holds the request', pending !== undefined)
    await h.manager.answerPermission(h.sessionId, pending.id, 'allow_once')
    await h.settle()
  } finally {
    await h.close()
  }
}

console.log(failures === 0 ? 'NATIVE APPROVAL OK' : `NATIVE APPROVAL FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
