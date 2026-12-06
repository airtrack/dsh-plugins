#!/usr/bin/env node
/**
 * Scripted ACP agent for the background-tool and cancel-timeout tests.
 *
 * `FAKE_BG_MODE=complete` starts a background task, emits a text segment while
 * it is still running, then completes the task and the turn. `ignore-cancel`
 * starts the same task but never settles the prompt, simulating an agent held
 * open by a wedged background task.
 */

import { Readable, Writable } from 'node:stream'
import { agent, ndJsonStream } from '@agentclientprotocol/sdk'

const mode = process.env.FAKE_BG_MODE ?? 'complete'
const stream = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))
const app = agent({ name: 'fake-background-agent' })

function send(client, sessionId, update) {
  return client.notify('session/update', { sessionId, update })
}

app.onRequest('initialize', () => ({
  protocolVersion: 1,
  agentCapabilities: { loadSession: false, sessionCapabilities: {} },
}))

app.onRequest('session/new', ({ params }) => ({
  sessionId: `fake-bg-${process.pid}-${mode}`,
  configOptions: [],
  modes: null,
  cwd: params.cwd,
}))

app.onRequest('session/prompt', async ({ params, client }) => {
  const callId = 'call-background-task'
  await send(client, params.sessionId, {
    sessionUpdate: 'tool_call',
    toolCallId: callId,
    title: 'cargo test',
    kind: 'execute',
    status: 'in_progress',
    rawInput: { CommandLine: 'cargo test' },
    content: [{
      type: 'content',
      content: {
        type: 'text',
        text: 'Created At: now\nTool is running as a background task with task id: task-1\nTask Description: cargo test\nTask logs are available at: file:///tmp/task-1.log',
      },
    }],
  })
  await send(client, params.sessionId, {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: 'The task is still running. ' },
  })
  if (mode === 'finish-with-task') {
    // The prompt settles while the tool is still running. The plugin must
    // close the turn and explain the unresolved background task.
    return { stopReason: 'end_turn' }
  }
  if (mode === 'ignore-cancel') {
    // Keep the prompt open forever. The plugin must recover locally after the
    // cancel grace period instead of waiting for this promise.
    return await new Promise(() => {})
  }
  await new Promise(resolve => setTimeout(resolve, 300))
  await send(client, params.sessionId, {
    sessionUpdate: 'tool_call_update',
    toolCallId: callId,
    status: 'completed',
    content: [{ type: 'content', content: { type: 'text', text: 'background task finished' } }],
  })
  await send(client, params.sessionId, {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: 'Finished.' },
  })
  return { stopReason: 'end_turn' }
})

app.onRequest('session/close', () => ({}))
app.onNotification('session/cancel', () => {
  // ignore-cancel deliberately does not settle the prompt or task.
})
app.connect(stream)
