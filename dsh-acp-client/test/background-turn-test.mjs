/**
 * Host-bridge regression test for ACP background tasks.
 *
 * Covers two failures that used to leave a DSH turn open forever:
 *   1. a background tool call stayed open while the agent emitted another
 *      segment; the plugin must not synthesize a failed result at that point,
 *      and must accept the later terminal update;
 *   2. a cancelled prompt that never settles must be force-closed locally so
 *      the composer can recover.
 *
 * Run: node test/background-turn-test.mjs
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AcpManager } from '../lib/manager.js'

const dsRoot = 'file:///Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/'
const formatLib = await import(`${dsRoot}dsh-session-format-v3-to-v4/lib/index.js`).catch(() => undefined)
const sessionLib = await import(`${dsRoot}dsh-session/lib/index.js`).catch(() => undefined)

const fixture = new URL('./fixtures/fake-background-agent.mjs', import.meta.url).pathname
const pluginDir = await mkdtemp(join(tmpdir(), 'dsh-acp-bg-plugin-'))
const workspace = await mkdtemp(join(tmpdir(), 'dsh-acp-bg-work-'))

let failures = 0
function ok(condition, label) {
  if (condition) console.log('  ok  ', label)
  else { failures += 1; console.error('  FAIL', label) }
}
function textOf(event) {
  return (event.data.message?.content ?? []).filter(block => block.type === 'text').map(block => block.text).join('')
}
function validateLog(sessionId) {
  if (formatLib === undefined || sessionLib === undefined) return
  const events = eventsOf(sessionId).map(({ options, ...event }) => ({
    ...event,
    ...(options?.surfaceOp === undefined ? {} : { surfaceOp: options.surfaceOp }),
  }))
  formatLib.restoreReleasedV4Artifact({
    header: {
      version: 4,
      id: sessionId,
      createdAt: Date.now(),
      isSeeded: false,
      delegationDepth: 0,
      cwd: workspace,
    },
    events,
    inheritedEventCount: 0,
  }, sessionLib.KNOWN_SESSION_EVENT_TYPES)
}
async function waitFor(check, label, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (check()) return true
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  console.error('  timed out waiting for:', label)
  return false
}

const sessions = new Map()
const eventsById = new Map()
function eventsOf(sessionId) {
  let events = eventsById.get(sessionId)
  if (events === undefined) {
    events = []
    eventsById.set(sessionId, events)
  }
  return events
}
function stubSession(sessionId) {
  const events = eventsOf(sessionId)
  return {
    id: sessionId,
    header: { id: sessionId, cwd: workspace, version: 4, createdAt: Date.now() },
    append(type, data, options) {
      const event = { type, seq: events.length, time: Date.now(), data }
      events.push({ ...event, options })
      return event
    },
  }
}
function turnBoundaryOf(session) {
  let lastTurn = 0
  let openTurnStartSeq = null
  for (const event of eventsOf(session.id)) {
    if (event.type === 'turn/start') {
      lastTurn = event.data.turn
      openTurnStartSeq = event.seq
    } else if (event.type === 'turn/end') {
      openTurnStartSeq = null
    }
  }
  return { lastTurn, openTurnStartSeq }
}
const ctx = {
  sessions: {
    get: sessionId => sessions.get(sessionId),
    flush: async () => true,
  },
  agents: {
    get: () => undefined,
    turnBoundaryOf,
  },
  workingDirectory: {
    get: session => session.header.cwd,
    defaultDirectory: workspace,
  },
  get: () => undefined,
  emit: () => {},
}
const logger = {
  info: () => {},
  warn: message => console.log('[warn]', message),
  error: message => console.log('[error]', message),
  debug: () => {},
}

const manager = new AcpManager(ctx, {
  dir: pluginDir,
  logger,
  cancelSettleTimeoutMs: 120,
})
await manager.load()
await manager.saveConfig([
  {
    id: 'fake-bg',
    name: 'Fake background agent',
    command: process.execPath,
    args: [fixture],
    env: { FAKE_BG_MODE: 'complete' },
    enabled: true,
  },
  {
    id: 'fake-cancel',
    name: 'Fake cancel-stuck agent',
    command: process.execPath,
    args: [fixture],
    env: { FAKE_BG_MODE: 'ignore-cancel' },
    enabled: true,
  },
  {
    id: 'fake-finish',
    name: 'Fake finish-with-task agent',
    command: process.execPath,
    args: [fixture],
    env: { FAKE_BG_MODE: 'finish-with-task' },
    enabled: true,
  },
])

try {
  console.log('background tool stays open across a text segment')
  const bgId = 'session-background'
  sessions.set(bgId, stubSession(bgId))
  await manager.attach(bgId, 'fake-bg')
  await manager.prompt(bgId, 'run a background command')
  const sawTask = await waitFor(() => manager.stateView(bgId).backgroundTasks.length === 1, 'background task state')
  const during = manager.stateView(bgId)
  ok(sawTask, 'background task is reported by /state')
  ok(during.running === true, 'turn is still running while the background task runs')
  ok(manager.sessionsView().sessions[bgId]?.running === true, 'session roster reports running for the sidebar')
  ok(during.backgroundTasks[0]?.taskId === 'task-1', 'task id is parsed from the ACP tool content')
  ok(during.backgroundTasks[0]?.title === 'cargo test', 'task title is parsed from the ACP tool content')

  const finished = await waitFor(() => manager.stateView(bgId).running === false, 'turn completion')
  ok(finished, 'turn ends after the prompt response')
  const bgEvents = eventsOf(bgId)
  const bgResult = bgEvents.find(event => event.type === 'tool/result')
  ok(bgResult !== undefined, 'the background tool produced one durable result')
  ok(bgResult !== undefined && textOf(bgResult).includes('background task finished'), 'late ACP completion is preserved')
  const falseFailure = bgEvents.some(event => event.type === 'tool/result' && /ACP turn ended|turn ended/i.test(textOf(event)))
  ok(falseFailure === false, 'no false failure is synthesized at a segment boundary')
  ok(bgEvents.some(event => event.type === 'turn/end' && event.data.reason?.kind === 'completed'), 'turn/end is completed')
  ok(manager.stateView(bgId).backgroundTasks.length === 0, 'background task state is cleared after settlement')
  ok(manager.sessionsView().sessions[bgId]?.running === false, 'session roster clears running after settlement')
  ok(manager.sessionsView().sessions[bgId]?.lastTurn?.reason === 'completed', 'session roster reports a completed turn for the green dot')
  validateLog(bgId)

  console.log('\nnormal turn close explains a still-running background task')
  const finishId = 'session-finish-with-task'
  sessions.set(finishId, stubSession(finishId))
  await manager.attach(finishId, 'fake-finish')
  await manager.prompt(finishId, 'finish while the background task is still running')
  await waitFor(() => manager.stateView(finishId).running === false, 'finish-with-task completion')
  const finishEvents = eventsOf(finishId)
  const finishResult = finishEvents.find(event => event.type === 'tool/result')
  ok(finishResult !== undefined, 'the unresolved background tool received a final result')
  ok(finishResult !== undefined && /background task/i.test(textOf(finishResult)) && /task-1/.test(textOf(finishResult)), 'the final result names the still-running task')
  ok(finishEvents.some(event => event.type === 'turn/end' && event.data.reason?.kind === 'completed'), 'the turn closes as completed')
  validateLog(finishId)

  console.log('\ncancel timeout closes a prompt the agent never settles')
  const cancelId = 'session-cancel'
  sessions.set(cancelId, stubSession(cancelId))
  await manager.attach(cancelId, 'fake-cancel')
  await manager.prompt(cancelId, 'run a background command that never returns')
  const cancelStarted = await waitFor(() => manager.stateView(cancelId).running === true, 'cancel test prompt')
  ok(cancelStarted, 'turn is running before cancel')
  // Wait until the agent's tool call and step are actually open; cancelling
  // while the cold connection is still being prepared closes a different path.
  const toolStarted = await waitFor(
    () => eventsOf(cancelId).some(event => event.type === 'tool/call') && manager.stateView(cancelId).backgroundTasks.length > 0,
    'cancel test background tool',
  )
  ok(toolStarted, 'background tool is open before cancel')
  await manager.cancel(cancelId)
  const cancelClosed = await waitFor(() => manager.stateView(cancelId).running === false, 'local cancel close', 3000)
  ok(cancelClosed, 'cancel timeout clears running')
  const cancelState = manager.stateView(cancelId)
  ok(cancelState.lastError?.includes('did not finish') === true, 'cancel timeout records the agent failure')
  const cancelEvents = eventsOf(cancelId)
  ok(cancelEvents.some(event => event.type === 'turn/end' && event.data.reason?.kind === 'aborted'), 'turn/end is aborted')
  ok(cancelEvents.some(event => event.type === 'step/end'), 'the open step was closed')
  const cancelResult = cancelEvents.find(event => event.type === 'tool/result')
  ok(cancelResult !== undefined, 'the open background tool received a final result')
  ok(cancelResult !== undefined && /background task/i.test(textOf(cancelResult)) && /task-1/.test(textOf(cancelResult)), 'the final result names the background task')
  ok(cancelState.backgroundTasks.length === 0, 'background task state is cleared after cancel recovery')
  ok(manager.sessionsView().sessions[cancelId]?.lastTurn?.reason === 'aborted', 'session roster does not mark an aborted turn as completed')
  validateLog(cancelId)

  if (failures > 0) {
    console.error(`\nBACKGROUND TURN TEST FAILED (${failures} checks)`)
    process.exitCode = 1
  } else {
    console.log('\nBACKGROUND TURN TEST OK')
  }
} catch (error) {
  console.error('\nBACKGROUND TURN TEST FAILED:', error)
  process.exitCode = 1
} finally {
  await manager.dispose().catch(() => {})
  await rm(pluginDir, { recursive: true, force: true }).catch(() => {})
  await rm(workspace, { recursive: true, force: true }).catch(() => {})
}
