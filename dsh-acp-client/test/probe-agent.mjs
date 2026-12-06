/**
 * Diagnostic probe for a real ACP agent (used for Antigravity `agy acp`).
 * Logs every agent→client request and every session/update, so a failing tool
 * shows whether it needed fs, terminal, or something else.
 *
 * Run:
 *   ELECTRON_RUN_AS_NODE=1 "<Electron>" test/probe-agent.mjs agy acp
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AcpConnection, AcpError, readTextFileWithin, writeTextFileWithin } from '../lib/acp.js'

const [command = 'agy', ...args] = process.argv.slice(2)
const workspace = await mkdtemp(join(tmpdir(), 'acp-agent-probe-'))
console.log('workspace:', workspace)
console.log('command:', command, args.join(' '))

const client = new AcpConnection({
  command,
  args,
  env: {
    http_proxy: 'http://127.0.0.1:58080',
    https_proxy: 'http://127.0.0.1:58080',
    HTTP_PROXY: 'http://127.0.0.1:58080',
    HTTPS_PROXY: 'http://127.0.0.1:58080',
  },
  cwd: workspace,
  name: 'acp-agent-probe',
})
client.on('stderr', chunk => process.stderr.write(`[stderr] ${chunk}`))

let sessionId
client.onRequest('session/request_permission', async (params) => {
  console.log('\n[permission]', JSON.stringify({
    toolCall: params.toolCall,
    options: params.options,
  }, null, 2))
  const allow = (params.options ?? []).find(option => String(option.kind ?? '').startsWith('allow'))
    ?? (params.options ?? [])[0]
  console.log('[permission] answer ->', allow?.optionId)
  return { outcome: allow === undefined ? { outcome: 'cancelled' } : { outcome: 'selected', optionId: allow.optionId } }
})
client.onRequest('fs/read_text_file', async (params) => {
  console.log('[fs/read_text_file]', JSON.stringify(params))
  return readTextFileWithin(workspace, params.path, params.line, params.limit)
})
client.onRequest('fs/write_text_file', async (params) => {
  console.log('[fs/write_text_file]', JSON.stringify({ path: params.path, bytes: String(params.content ?? '').length }))
  return writeTextFileWithin(workspace, params.path, params.content)
})
for (const method of ['terminal/create', 'terminal/output', 'terminal/release', 'terminal/wait_for_exit', 'terminal/kill']) {
  client.onRequest(method, (params) => {
    console.log(`[${method}] BLOCKED`, JSON.stringify(params).slice(0, 500))
    throw new AcpError('terminal client capability is not supported', { code: -32601 })
  })
}
client.onRequest('elicitation/create', (params) => {
  console.log('[elicitation/create] BLOCKED', JSON.stringify(params).slice(0, 500))
  throw new AcpError('elicitation is not supported', { code: -32601 })
})

client.on('notification', ({ method, params }) => {
  if (method !== 'session/update') return
  const update = params.update
  switch (update?.sessionUpdate) {
    case 'agent_message_chunk':
      process.stdout.write(update.content?.text ?? '')
      break
    case 'agent_thought_chunk':
      break
    case 'tool_call':
      console.log('\n[tool_call]', JSON.stringify({ toolCallId: update.toolCallId, title: update.title, kind: update.kind, status: update.status, rawInput: update.rawInput }).slice(0, 1200))
      break
    case 'tool_call_update':
      console.log('[tool_call_update]', JSON.stringify({ toolCallId: update.toolCallId, status: update.status, content: update.content, rawOutput: update.rawOutput }).slice(0, 1600))
      break
    case 'config_option_update':
      console.log('\n[config_option_update]', JSON.stringify(update.configOptions).slice(0, 1200))
      break
    default:
      console.log(`\n[${update?.sessionUpdate}]`, JSON.stringify(update).slice(0, 600))
  }
})

const timer = setTimeout(async () => {
  console.error('\nprobe timed out')
  await client.shutdown()
  await rm(workspace, { recursive: true, force: true })
  process.exit(2)
}, 180_000)

try {
  await client.start()
  await client.initialize({ fs: { readTextFile: true, writeTextFile: true } })
  console.log('initialized', JSON.stringify({
    protocolVersion: client.protocolVersion,
    agentInfo: client.agentInfo,
    authMethods: client.authMethods,
    capabilities: client.agentCapabilities,
  }, null, 2))
  const created = await client.newSession({ cwd: workspace, mcpServers: [] })
  sessionId = created.sessionId
  console.log('session:', sessionId)
  console.log('configOptions:', JSON.stringify(created.configOptions ?? [], null, 2).slice(0, 2500))
  const model = (created.configOptions ?? []).find(option => option.category === 'model')
  console.log('current model:', model?.currentValue)

  console.log('\n--- prompt ---')
  const response = await client.prompt({
    sessionId,
    content: process.env.PROBE_PROMPT ?? 'Create a file named hello.txt in the current workspace containing exactly: hello. Then reply with just: done.',
  })
  console.log('\n--- stop reason ---', JSON.stringify(response))
} catch (error) {
  console.error('\nprobe failed:', error)
  console.error('stderr tail:', client.stderrTail)
  process.exitCode = 1
} finally {
  clearTimeout(timer)
  await client.shutdown().catch(() => {})
  await rm(workspace, { recursive: true, force: true }).catch(() => {})
}
