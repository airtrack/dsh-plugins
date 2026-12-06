#!/usr/bin/env node
/**
 * Scripted ACP agent for the approval tests.
 *
 * It announces one tool call, asks for permission with the standard option
 * set, records the client's exact response to `$FAKE_PERMISSION_LOG` (JSONL),
 * then settles the tool and the turn. `$FAKE_PERMISSION_OPTIONS` is
 * `once` (default), `always-only`, or `no-permission`.
 */

import { appendFileSync } from 'node:fs'
import { Readable, Writable } from 'node:stream'
import { agent, ndJsonStream } from '@agentclientprotocol/sdk'

const logPath = process.env.FAKE_PERMISSION_LOG
const variant = process.env.FAKE_PERMISSION_OPTIONS ?? 'once'

function log(entry) {
  if (typeof logPath === 'string' && logPath !== '') appendFileSync(logPath, `${JSON.stringify(entry)}\n`)
}

const stream = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))
const app = agent({ name: 'fake-acp-agent' })

const toolCall = {
  toolCallId: 'call-1',
  title: 'Run command',
  kind: 'execute',
  status: 'pending',
  rawInput: { command: 'git status' },
}

function options() {
  if (variant === 'always-only') {
    return [
      { optionId: 'allow_always', name: 'Always allow', kind: 'allow_always' },
      { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
    ]
  }
  return [
    { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
    { optionId: 'allow_always', name: 'Always allow', kind: 'allow_always' },
    { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
  ]
}

app.onRequest('initialize', () => ({
  protocolVersion: 1,
  agentCapabilities: {},
}))

app.onRequest('session/new', () => ({
  sessionId: 'fake-session',
  configOptions: [],
}))

app.onRequest('session/prompt', async ({ params, client }) => {
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: { sessionUpdate: 'tool_call', ...toolCall },
  })
  if (variant !== 'no-permission') {
    const response = await client.request('session/request_permission', {
      sessionId: params.sessionId,
      toolCall,
      options: options(),
    })
    log({ event: 'permission-response', response })
  }
  await client.notify('session/update', {
    sessionId: params.sessionId,
    update: {
      sessionUpdate: 'tool_call_update',
      toolCallId: 'call-1',
      status: 'completed',
      content: [{ type: 'content', content: { type: 'text', text: 'clean' } }],
    },
  })
  return { stopReason: 'end_turn' }
})

app.onNotification('session/cancel', () => {
  log({ event: 'cancel-notification' })
})

app.connect(stream)
