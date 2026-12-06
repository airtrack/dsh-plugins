/**
 * Permission-path test: drives a real ACP agent (default `agy acp`) through
 * the manager with a stub session, answers the first permission via the same
 * `answerPermission` path the HTTP endpoint uses, and prints the resulting
 * tool call. This separates a host/response bug from a browser-button bug.
 *
 * Run:
 *   ELECTRON_RUN_AS_NODE=1 "<Electron>" test/permission-test.mjs agy acp
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AcpManager } from '../lib/manager.js'

const [command = 'agy', ...args] = process.argv.slice(2)
const workspace = await mkdtemp(join(tmpdir(), 'acp-permission-work-'))
const pluginDir = await mkdtemp(join(tmpdir(), 'acp-permission-plugin-'))
const sessionId = 'session-permission-test'
const events = []
let seq = 0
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
const ctx = {
  sessions: { get: id => sessions.get(id), flush: async () => true },
  agents: { turnBoundaryOf: () => ({ lastTurn: 0, openTurnStartSeq: null }), get: () => undefined },
  get: (name) => name === 'workingDirectory' ? { get: s => s.header.cwd, defaultDirectory: workspace } : undefined,
  emit: () => {},
}
const logger = { info: () => {}, warn: console.log, error: console.log, debug: () => {} }
const manager = new AcpManager(ctx, { dir: pluginDir, logger })
await manager.load()
await manager.saveConfig([{ id: 'probe', name: 'Probe', command, args, env: {}, enabled: true }])

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
try {
  const state = await manager.attach(sessionId, 'probe')
  console.log('attached, models:', state.configOptions.length)
  await manager.prompt(sessionId, 'Run the shell command `git status` in the current workspace and report its output. Then reply with just: done.')

  let answered = false
  for (let i = 0; i < 400; i += 1) {
    const current = manager.stateView(sessionId)
    if (!answered && Array.isArray(current.permissions) && current.permissions.length > 0) {
      const permission = current.permissions[0]
      console.log('permission options:', JSON.stringify(permission.options))
      const allow = permission.options.find(option => String(option.kind ?? '').startsWith('allow'))
        ?? permission.options[0]
      console.log('answering with:', allow?.optionId)
      await manager.answerPermission(sessionId, permission.id, allow?.optionId)
      answered = true
    }
    if (current.running !== true && current.status !== 'running') break
    await wait(250)
  }
  const final = manager.stateView(sessionId)
  console.log('final status:', final.status, 'error:', final.lastError)
  console.log('debug log:')
  for (const entry of final.debug) console.log(' ', entry.message)
  for (const event of events) {
    if (event.type === 'tool/call') console.log('tool/call', event.data.arguments.slice(0, 160))
    if (event.type === 'tool/result') {
      console.log('tool/result isError=', event.data.message.isError)
      console.log('  content:', JSON.stringify(event.data.message.content).slice(0, 500))
    }
  }
} finally {
  await manager.dispose().catch(() => {})
  await rm(workspace, { recursive: true, force: true }).catch(() => {})
  await rm(pluginDir, { recursive: true, force: true }).catch(() => {})
}
