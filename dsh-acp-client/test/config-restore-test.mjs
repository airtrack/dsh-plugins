/**
 * Session preference restore test: a fresh ACP process reports its own
 * defaults on resume, so the manager must persist the model/thinking/mode
 * choices and apply them again before the first prompt after a restart.
 *
 * The scripted agent (test/fixtures/fake-config-agent.mjs) deliberately
 * forgets its state across processes and records what the prompt actually
 * saw, which makes the failure deterministic.
 *
 * Run: node test/config-restore-test.mjs
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AcpManager } from '../lib/manager.js'

const fixture = fileURLToPath(new URL('./fixtures/fake-config-agent.mjs', import.meta.url))
const NODE = process.execPath
const sessionId = 'session-config-restore'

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

/** Host stub around one live DSH session; every append is recorded. */
function host(work, events = []) {
  const session = {
    id: sessionId,
    header: { id: sessionId, cwd: work, version: 4, createdAt: Date.now() },
    append(type, data) {
      const event = { type, seq: events.length, time: Date.now(), data }
      events.push(event)
      return event
    },
  }
  const ctx = {
    sessions: { get: id => id === sessionId ? session : undefined, flush: async () => true },
    agents: {
      get: () => undefined,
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
      return undefined
    },
    emit: () => {},
  }
  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }
  return { session, events, ctx, logger }
}

async function configure(manager, logPath) {
  await manager.load()
  await manager.saveConfig([{
    id: 'fake',
    name: 'Fake Config Agent',
    command: NODE,
    args: [fixture],
    env: { FAKE_CONFIG_LOG: logPath },
    enabled: true,
  }])
}

function optionOf(state, id) {
  return (state.configOptions ?? []).find(option => option.id === id)
}

const work = await mkdtemp(join(tmpdir(), 'acp-config-restore-work-'))
const pluginDir = await mkdtemp(join(tmpdir(), 'acp-config-restore-plugin-'))
const logPath = join(work, 'agent.jsonl')

try {
  // ------------------------------------------------------- first host process
  console.log('first host process: choose model / thinking / mode')
  const first = host(work)
  const a = new AcpManager(first.ctx, { dir: pluginDir, logger: first.logger })
  await configure(a, logPath)
  const attached = await a.attach(sessionId, 'fake')
  check('attach advertises all three options', attached.configOptions.length === 3, JSON.stringify(attached.configOptions.map(option => option.id)))
  check('attach records the default selections', attached.modelLabel === 'Model B', attached.modelLabel)

  await a.setConfigOption(sessionId, 'model', 'model-a')
  await a.setConfigOption(sessionId, 'thought_level', 'high')
  await a.setMode(sessionId, 'plan')
  const chosen = a.stateView(sessionId)
  check('model updated', optionOf(chosen, 'model')?.currentValue === 'model-a', JSON.stringify(optionOf(chosen, 'model')))
  check('thinking updated', optionOf(chosen, 'thought_level')?.currentValue === 'high', JSON.stringify(optionOf(chosen, 'thought_level')))
  check('mode updated', chosen.currentModeId === 'plan', chosen.currentModeId)
  check('model label updated', chosen.modelLabel === 'Model A', chosen.modelLabel)

  await wait(100)
  const saved = JSON.parse(await readFile(join(pluginDir, 'sessions.json'), 'utf8')).sessions[sessionId]
  check('mapping saves selections', saved.selections?.model?.value === 'model-a'
    && saved.selections?.thought_level?.value === 'high', JSON.stringify(saved.selections))
  check('mapping saves the mode', saved.currentModeId === 'plan' && saved.modes?.currentModeId === 'plan', JSON.stringify({ mode: saved.currentModeId, modes: saved.modes }))
  check('mapping saves the model label', saved.modelLabel === 'Model A', saved.modelLabel)
  check('mapping saves the option snapshot', optionOf(saved, 'model')?.currentValue === 'model-a')

  await a.dispose()

  // Simulate an older mapping file: only the snapshot, no derived fields.
  const store = JSON.parse(await readFile(join(pluginDir, 'sessions.json'), 'utf8'))
  delete store.sessions[sessionId].selections
  delete store.sessions[sessionId].modes
  delete store.sessions[sessionId].currentModeId
  await writeFile(join(pluginDir, 'sessions.json'), `${JSON.stringify(store, null, 2)}\n`)

  // ------------------------------------------------------ second host process
  console.log('second host process: show saved state, then restore before the prompt')
  const second = host(work)
  const b = new AcpManager(second.ctx, { dir: pluginDir, logger: second.logger })
  await configure(b, logPath)

  const beforePrompt = b.stateView(sessionId)
  check('pre-restart state shows the saved model', optionOf(beforePrompt, 'model')?.currentValue === 'model-a', JSON.stringify(optionOf(beforePrompt, 'model')))
  check('pre-restart state shows the saved thinking level', optionOf(beforePrompt, 'thought_level')?.currentValue === 'high', JSON.stringify(optionOf(beforePrompt, 'thought_level')))
  check('pre-restart state shows the saved label', beforePrompt.modelLabel === 'Model A', beforePrompt.modelLabel)
  check('pre-restart state shows the saved mode', beforePrompt.currentModeId === 'plan', beforePrompt.currentModeId)

  await b.prompt(sessionId, 'hello')
  for (let index = 0; index < 200; index += 1) {
    if (second.events.some(event => event.type === 'turn/end')) break
    await wait(50)
  }
  check('turn completed', second.events.some(event => event.type === 'turn/end'))

  const final = b.stateView(sessionId)
  check('state keeps the saved model', optionOf(final, 'model')?.currentValue === 'model-a', JSON.stringify(optionOf(final, 'model')))
  check('state keeps the saved thinking level', optionOf(final, 'thought_level')?.currentValue === 'high', JSON.stringify(optionOf(final, 'thought_level')))
  check('state keeps the saved mode', final.currentModeId === 'plan', final.currentModeId)

  const lines = (await readFile(logPath, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  const resumeIndex = lines.findIndex(entry => entry.event === 'resume')
  const promptIndex = lines.findIndex(entry => entry.event === 'prompt')
  check('the second process resumed the remote session', resumeIndex >= 0)
  check('the second process prompted once', promptIndex > resumeIndex)
  const beforePromptRequests = lines.slice(resumeIndex + 1, promptIndex)
  check('model restored before the prompt', beforePromptRequests.some(entry => entry.event === 'set_config' && entry.configId === 'model' && entry.value === 'model-a'), JSON.stringify(beforePromptRequests))
  check('thinking restored before the prompt', beforePromptRequests.some(entry => entry.event === 'set_config' && entry.configId === 'thought_level' && entry.value === 'high'), JSON.stringify(beforePromptRequests))
  check('mode restored before the prompt', beforePromptRequests.some(entry => entry.event === 'set_mode' && entry.modeId === 'plan'), JSON.stringify(beforePromptRequests))
  const prompt = lines[promptIndex]
  check('the agent prompt used the chosen model', prompt?.model === 'model-a', JSON.stringify(prompt))
  check('the agent prompt used the chosen thinking level', prompt?.thought === 'high', JSON.stringify(prompt))
  check('the agent prompt used the chosen mode', prompt?.mode === 'plan', JSON.stringify(prompt))

  const assistant = second.events.find(event => event.type === 'assistant/message')
  const text = (assistant?.data.message.content ?? []).filter(block => block.type === 'text').map(block => block.text).join('')
  check('the reply reports the restored configuration', text.includes('model=model-a thought=high mode=plan'), text)

  console.log('titles')
  const titles = second.events.filter(event => event.type === 'session/title')
  check('the resume-time title was ignored before any user message', titles.length === 1, JSON.stringify(titles.map(event => event.data)))
  check('the prompt-time title is a provider title', titles[0]?.data.source?.kind === 'provider', JSON.stringify(titles[0]?.data))
  check('the prompt-time title references a logged user message', Array.isArray(titles[0]?.data.messageSeqs)
    && titles[0].data.messageSeqs.length > 0
    && titles[0].data.messageSeqs.every(seq => second.events[seq]?.type === 'user/message'), JSON.stringify(titles[0]?.data.messageSeqs))
  check('the prompt-time title kept its text', titles[0]?.data.title === 'Prompt title', titles[0]?.data.title)

  const savedAgain = JSON.parse(await readFile(join(pluginDir, 'sessions.json'), 'utf8')).sessions[sessionId]
  check('mapping keeps the selections after the restart', savedAgain.selections?.model?.value === 'model-a'
    && savedAgain.selections?.thought_level?.value === 'high', JSON.stringify(savedAgain.selections))

  await b.dispose()
} catch (error) {
  failures += 1
  console.error('CONFIG RESTORE TEST FAILED:', error)
} finally {
  await rm(work, { recursive: true, force: true }).catch(() => {})
  await rm(pluginDir, { recursive: true, force: true }).catch(() => {})
}

console.log(failures === 0 ? 'CONFIG RESTORE OK' : `CONFIG RESTORE FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
