#!/usr/bin/env node
/**
 * Scripted ACP agent for protocol compliance tests.
 *
 * Driven by prompt text and env flags, logging inbound requests and callback
 * outcomes as JSONL to `$FAKE_PROTO_LOG`.
 */

import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { RequestError, agent, ndJsonStream } from '@agentclientprotocol/sdk'

const logPath = process.env.FAKE_PROTO_LOG
const forcedVersion = process.env.FAKE_PROTO_VERSION === undefined
  ? 1
  : Number(process.env.FAKE_PROTO_VERSION)
const advertiseLoad = process.env.FAKE_PROTO_LOAD === '1'

function log(entry) {
  if (typeof logPath === 'string' && logPath !== '') {
    appendFileSync(logPath, `${JSON.stringify(entry)}\n`)
  }
}

const state = {
  mode: 'ask',
  fast: false,
  cwd: process.cwd(),
}
let sessionCounter = 0
let cancelWaiters = []

function configOptions() {
  return [
    {
      id: 'mode',
      name: 'Mode',
      category: 'mode',
      type: 'select',
      currentValue: state.mode,
      options: [
        { value: 'ask', name: 'Ask' },
        { value: 'code', name: 'Code' },
      ],
    },
    {
      id: 'fast',
      name: 'Fast mode',
      type: 'boolean',
      currentValue: state.fast,
    },
  ]
}

const stream = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))
const app = agent({ name: 'fake-protocol-agent' })

app.onRequest('initialize', ({ params }) => {
  log({ event: 'initialize', clientCapabilities: params.clientCapabilities, protocolVersion: params.protocolVersion })
  return {
    protocolVersion: forcedVersion,
    agentCapabilities: {
      loadSession: advertiseLoad,
      sessionCapabilities: {},
    },
  }
})

app.onRequest('session/new', ({ params }) => {
  sessionCounter += 1
  state.cwd = params.cwd
  const sessionId = `fake-proto-${process.pid}-${sessionCounter}`
  log({ event: 'new', sessionId, cwd: params.cwd })
  // Deliberately omit `modes` so mode is advertised solely via configOptions.
  return { sessionId, configOptions: configOptions() }
})

app.onRequest('session/load', async ({ params, client }) => {
  state.cwd = params.cwd
  log({ event: 'load', sessionId: params.sessionId })
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'replayed-old-turn' },
    },
  })
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: {
      sessionUpdate: 'available_commands_update',
      availableCommands: [{ name: 'check', description: 'Run check' }],
    },
  })
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: {
      sessionUpdate: 'usage_update',
      used: 1200,
      size: 8000,
    },
  })
  return { configOptions: configOptions() }
})

app.onRequest('session/set_mode', ({ params }) => {
  log({ event: 'set_mode', modeId: params.modeId })
  throw RequestError.methodNotFound('session/set_mode')
})

app.onRequest('session/set_config_option', async ({ params, client }) => {
  if (params.configId === 'mode') state.mode = String(params.value)
  else if (params.configId === 'fast') state.fast = Boolean(params.value)
  log({ event: 'set_config', configId: params.configId, value: params.value, type: params.type })
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: { sessionUpdate: 'config_option_update', configOptions: configOptions() },
  })
  return { configOptions: configOptions() }
})

app.onRequest('session/prompt', async ({ params, client }) => {
  const promptText = (params.prompt ?? [])
    .filter(block => block?.type === 'text')
    .map(block => block.text)
    .join('\n')
  log({ event: 'prompt', text: promptText, mode: state.mode, fast: state.fast })

  if (promptText === 'incremental-tools') {
    await client.notify('session/update', {
      sessionId: params.sessionId,
      update: {
        sessionUpdate: 'tool_call',
        toolCallId: 'read-1',
        title: 'Read file',
        kind: 'read',
        status: 'in_progress',
        rawInput: { file_path: 'src/a.ts' },
        locations: [{ path: 'src/a.ts', line: 10 }],
      },
    })
    await client.notify('session/update', {
      sessionId: params.sessionId,
      update: {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'read-1',
        status: 'completed',
        content: [{ type: 'content', content: { type: 'text', text: 'line1\nline2' } }],
      },
    })
    await client.notify('session/update', {
      sessionId: params.sessionId,
      update: {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'direct-1',
        title: 'pwd',
        kind: 'execute',
        status: 'completed',
        rawInput: { command: 'pwd' },
        rawOutput: { exitCode: 0 },
        content: [{ type: 'content', content: { type: 'text', text: '/work' } }],
      },
    })
    await client.notify('session/update', {
      sessionId: params.sessionId,
      update: {
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'resource_link', name: 'report.md', uri: 'file:///tmp/report.md' },
      },
    })
    return { stopReason: 'end_turn' }
  }

  if (promptText === 'late-cancel-permission') {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 2000)
      cancelWaiters.push(() => { clearTimeout(timer); resolve() })
    })
    const response = await client.request('session/request_permission', {
      sessionId: params.sessionId,
      toolCall: {
        toolCallId: 'late-perm-call',
        title: 'Run command',
        kind: 'execute',
        rawInput: { command: 'ls' },
      },
      options: [
        { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
        { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
      ],
    })
    log({ event: 'late-permission-response', response })
    return { stopReason: 'cancelled' }
  }

  if (promptText === 'peer-cancel-permission') {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 60)
    try {
      const response = await client.request('session/request_permission', {
        sessionId: params.sessionId,
        toolCall: {
          toolCallId: 'peer-perm-call',
          title: 'Run command',
          kind: 'execute',
          rawInput: { command: 'whoami' },
        },
        options: [
          { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
          { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
        ],
      }, { cancellationSignal: controller.signal })
      log({ event: 'peer-cancel-result', ok: true, response })
    } catch (error) {
      log({ event: 'peer-cancel-result', ok: false, code: error?.code, message: error?.message })
    } finally {
      clearTimeout(timer)
    }
    return { stopReason: 'end_turn' }
  }

  if (promptText === 'fs-checks') {
    try {
      await client.request('fs/read_text_file', {
        sessionId: params.sessionId,
        path: join(state.cwd, 'does-not-exist.txt'),
      })
      log({ event: 'read-missing', ok: true })
    } catch (error) {
      log({ event: 'read-missing', ok: false, code: error?.code, message: error?.message })
    }
    try {
      await client.request('fs/write_text_file', {
        sessionId: params.sessionId,
        path: join(state.cwd, '..env'),
        content: 'KEY=1\n',
      })
      log({ event: 'write-dotdotenv', ok: true })
    } catch (error) {
      log({ event: 'write-dotdotenv', ok: false, code: error?.code, message: error?.message })
    }
    try {
      await client.request('fs/write_text_file', {
        sessionId: params.sessionId,
        path: join(state.cwd, '../outside.txt'),
        content: 'nope',
      })
      log({ event: 'write-outside', ok: true })
    } catch (error) {
      log({ event: 'write-outside', ok: false, code: error?.code, message: error?.message })
    }
    return { stopReason: 'end_turn' }
  }

  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: `mode=${state.mode} fast=${String(state.fast)}` },
    },
  })
  return { stopReason: 'end_turn' }
})

app.onNotification('session/cancel', () => {
  log({ event: 'cancel' })
  for (const wake of cancelWaiters.splice(0)) wake()
})

app.connect(stream)
