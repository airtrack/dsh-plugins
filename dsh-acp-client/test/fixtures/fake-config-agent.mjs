#!/usr/bin/env node
/**
 * Scripted ACP agent for the session-preference restore tests.
 *
 * It advertises a model, a thinking level, and a mode. A fresh process starts
 * from defaults and `session/resume` deliberately reports those defaults, so
 * the client must put the saved selections back before the prompt. Every
 * request is appended as JSONL to `$FAKE_CONFIG_LOG`.
 */

import { appendFileSync } from 'node:fs'
import { Readable, Writable } from 'node:stream'
import { agent, ndJsonStream } from '@agentclientprotocol/sdk'

const logPath = process.env.FAKE_CONFIG_LOG

if (typeof logPath === 'string' && logPath !== '') appendFileSync(logPath, `${JSON.stringify({ event: 'process-start', pid: process.pid })}\n`)

function log(entry) {
  if (typeof logPath === 'string' && logPath !== '') appendFileSync(logPath, `${JSON.stringify(entry)}\n`)
}

const defaults = { model: 'model-b', thought: 'medium', mode: 'default' }
const state = { ...defaults }
let sessionCounter = 0

function configOptions() {
  return [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: state.model,
      options: [
        { value: 'model-a', name: 'Model A' },
        { value: 'model-b', name: 'Model B' },
      ],
    },
    {
      id: 'thought_level',
      name: 'Thinking level',
      category: 'thought_level',
      type: 'select',
      currentValue: state.thought,
      options: [
        { value: 'low', name: 'Low' },
        { value: 'medium', name: 'Medium' },
        { value: 'high', name: 'High' },
      ],
    },
    {
      id: 'mode',
      name: 'Mode',
      category: 'mode',
      type: 'select',
      currentValue: state.mode,
      options: [
        { value: 'default', name: 'Default' },
        { value: 'plan', name: 'Plan' },
      ],
    },
  ]
}

function modes() {
  return {
    currentModeId: state.mode,
    availableModes: [
      { id: 'default', name: 'Default' },
      { id: 'plan', name: 'Plan' },
    ],
  }
}

const stream = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))
const app = agent({ name: 'fake-config-agent' })

app.onRequest('initialize', () => ({
  protocolVersion: 1,
  agentCapabilities: {
    loadSession: false,
    sessionCapabilities: { resume: {} },
  },
}))

app.onRequest('session/new', ({ params }) => {
  sessionCounter += 1
  const sessionId = `fake-config-session-${process.pid}-${sessionCounter}`
  log({ event: 'new', sessionId, cwd: params.cwd, configOptions: configOptions(), modes: modes() })
  return { sessionId, configOptions: configOptions(), modes: modes() }
})

app.onRequest('session/resume', async ({ params, client }) => {
  // Simulate an agent that does not remember the previous process's choices.
  Object.assign(state, defaults)
  log({ event: 'resume', sessionId: params.sessionId, configOptions: configOptions(), modes: modes() })
  // An agent may announce a title before this process has written a prompt.
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: { sessionUpdate: 'session_info_update', title: 'Resumed title' },
  })
  return { configOptions: configOptions(), modes: modes() }
})

app.onRequest('session/set_config_option', async ({ params, client }) => {
  if (params.configId === 'model') state.model = String(params.value)
  else if (params.configId === 'thought_level') state.thought = String(params.value)
  else if (params.configId === 'mode') state.mode = String(params.value)
  log({ event: 'set_config', configId: params.configId, value: params.value, type: params.type })
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: { sessionUpdate: 'config_option_update', configOptions: configOptions() },
  })
  return { configOptions: configOptions() }
})

app.onRequest('session/set_mode', async ({ params, client }) => {
  state.mode = String(params.modeId)
  log({ event: 'set_mode', modeId: params.modeId })
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: { sessionUpdate: 'current_mode_update', currentModeId: state.mode },
  })
  return {}
})

app.onRequest('session/prompt', async ({ params, client }) => {
  log({ event: 'prompt', model: state.model, thought: state.thought, mode: state.mode })
  // A title update after the prompt's user message has a valid reference.
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: { sessionUpdate: 'session_info_update', title: 'Prompt title' },
  })
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: `session=${params.sessionId} model=${state.model} thought=${state.thought} mode=${state.mode}` },
    },
  })
  return { stopReason: 'end_turn' }
})

app.onNotification('session/cancel', () => {
  log({ event: 'cancel' })
})

app.connect(stream)
