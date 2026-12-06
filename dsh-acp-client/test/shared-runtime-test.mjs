/**
 * Shared-runtime test: two sessions on the same ACP backend must multiplex
 * over ONE agent process and ONE connection, even when both attach at the
 * same time. Each ACP session keeps its own id and its own update stream.
 *
 * Run: node test/shared-runtime-test.mjs
 */

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AcpManager } from '../lib/manager.js'

const fixture = fileURLToPath(new URL('./fixtures/fake-config-agent.mjs', import.meta.url))
const NODE = process.execPath
const sessionA = 'session-shared-a'
const sessionB = 'session-shared-b'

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

const work = await mkdtemp(join(tmpdir(), 'acp-shared-runtime-work-'))
const pluginDir = await mkdtemp(join(tmpdir(), 'acp-shared-runtime-plugin-'))
const logPath = join(work, 'agent.jsonl')

const events = { [sessionA]: [], [sessionB]: [] }
const sessions = new Map()
for (const id of [sessionA, sessionB]) {
  sessions.set(id, {
    id,
    header: { id, cwd: work, version: 4, createdAt: Date.now() },
    append(type, data) {
      const event = { type, seq: events[id].length, time: Date.now(), data }
      events[id].push(event)
      return event
    },
  })
}

const ctx = {
  sessions: { get: id => sessions.get(id), flush: async () => true },
  agents: {
    get: () => undefined,
    turnBoundaryOf: (session) => {
      const list = events[session.id]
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
  get: (name) => name === 'workingDirectory' ? { get: () => work, defaultDirectory: work } : undefined,
  emit: () => {},
}
const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }
const manager = new AcpManager(ctx, { dir: pluginDir, logger })

try {
  await manager.load()
  await manager.saveConfig([{
    id: 'fake',
    name: 'Fake Shared Agent',
    command: NODE,
    args: [fixture],
    env: { FAKE_CONFIG_LOG: logPath },
    enabled: true,
  }])

  console.log('concurrent attach on one backend')
  const attached = await Promise.all([
    manager.attach(sessionA, 'fake'),
    manager.attach(sessionB, 'fake'),
  ])
  check('both sessions attached', attached.every(state => state.attached === true))
  check('each session has its own ACP session id', attached[0].acpSessionId !== attached[1].acpSessionId,
    attached.map(state => state.acpSessionId).join(' vs '))

  // The second attach waits for the first process start and reuses it; neither
  // caller may retire the other's process.
  let lines = (await readFile(logPath, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  check('one agent process for the backend', lines.filter(entry => entry.event === 'process-start').length === 1,
    JSON.stringify(lines.filter(entry => entry.event === 'process-start')))
  check('two ACP sessions created on it', lines.filter(entry => entry.event === 'new').length === 2,
    JSON.stringify(lines.filter(entry => entry.event === 'new')))

  console.log('concurrent prompts on the shared process')
  await Promise.all([
    manager.prompt(sessionA, 'hello from A'),
    manager.prompt(sessionB, 'hello from B'),
  ])
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    if ([sessionA, sessionB].every(id => events[id].some(event => event.type === 'turn/end'))) break
    await wait(50)
  }

  for (const state of attached) {
    const list = events[state.sessionId]
    const assistant = list.find(event => event.type === 'assistant/message')
    const text = (assistant?.data.message.content ?? [])
      .filter(block => block.type === 'text')
      .map(block => block.text)
      .join('')
    check(`session ${state.sessionId} completed its own turn`, list.some(event => event.type === 'turn/end'))
    check(`session ${state.sessionId} received only its own ACP updates`,
      text.includes(`session=${state.acpSessionId}`) && !text.includes(state.sessionId === sessionA ? attached[1].acpSessionId : attached[0].acpSessionId),
      text)
  }

  lines = (await readFile(logPath, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  check('still exactly one process after both prompts', lines.filter(entry => entry.event === 'process-start').length === 1)
} catch (error) {
  failures += 1
  console.error('SHARED RUNTIME TEST FAILED:', error)
} finally {
  await manager.dispose().catch(() => {})
  await rm(work, { recursive: true, force: true }).catch(() => {})
  await rm(pluginDir, { recursive: true, force: true }).catch(() => {})
}

console.log(failures === 0 ? 'SHARED RUNTIME OK' : `SHARED RUNTIME FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
