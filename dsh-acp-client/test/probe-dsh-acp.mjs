/**
 * Local protocol probe: drives DeepSeek Harness's own ACP server
 * (`dsh acp`) with the plugin's ACP client, in an isolated DSH_HOME.
 *
 * Run:
 *   ELECTRON_RUN_AS_NODE=1 "<Electron>" test/probe-dsh-acp.mjs
 */

import { copyFile, mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { AcpConnection } from '../lib/acp.js'

const ELECTRON = '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'
const DSH_BIN = '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js'

const home = await mkdtemp(join(tmpdir(), 'dsh-acp-home-'))
const workspace = await mkdtemp(join(tmpdir(), 'dsh-acp-work-'))
await mkdir(join(home, 'profiles'), { recursive: true })
// Reuse the real local credential store so the probe can run one real model turn.
const dshHome = join(homedir(), '.dsh')
await copyFile(join(dshHome, '.credentials.yaml'), join(home, '.credentials.yaml')).catch(() => {})
await copyFile(join(dshHome, '.env'), join(home, '.env')).catch(() => {})
console.log('home:', home)
console.log('workspace:', workspace)

const child = new AcpConnection({
  command: ELECTRON,
  args: [DSH_BIN, 'acp'],
  env: {
    ELECTRON_RUN_AS_NODE: '1',
    DSH_HOME: home,
    HOME: home,
  },
  cwd: workspace,
  name: 'dsh-acp-probe',
})

child.on('stderr', (chunk) => process.stderr.write(`[agent] ${chunk}`))
child.on('notification', ({ method, params }) => {
  const update = params?.update
  if (update?.sessionUpdate === 'agent_message_chunk') {
    process.stdout.write(update.content?.text ?? '')
    return
  }
  if (update?.sessionUpdate === 'agent_thought_chunk') {
    process.stdout.write(`[thinking] ${update.content?.text ?? ''}`)
    return
  }
  if (update?.sessionUpdate === 'tool_call') {
    console.log(`\n[tool_call] ${update.toolCallId} ${update.title} ${update.kind ?? ''}`)
    return
  }
  if (update?.sessionUpdate === 'tool_call_update') {
    console.log(`[tool_update] ${update.toolCallId} ${update.status ?? ''}`)
    return
  }
  console.log(`\n[update] ${update?.sessionUpdate} ${JSON.stringify(update).slice(0, 300)}`)
})
child.on('exit', ({ code, signal, error }) => {
  console.log(`\n[exit] code=${code} signal=${signal} error=${error?.message ?? ''}`)
})
child.onRequest('session/request_permission', async (params) => {
  const allow = params.options?.find(option => option.kind === 'allow_once' || option.kind === 'allow_always')
  console.log(`\n[permission] ${params.toolCall?.toolCallId} options=${params.options?.map(o => `${o.optionId}:${o.kind}`).join(',')} -> ${allow?.optionId}`)
  return { outcome: allow === undefined ? { outcome: 'cancelled' } : { outcome: 'selected', optionId: allow.optionId } }
})
child.onRequest('fs/read_text_file', async (params) => {
  console.log(`[fs read] ${params.path}`)
  return { content: await readFile(params.path, 'utf8') }
})
child.onRequest('fs/write_text_file', async (params) => {
  console.log(`[fs write] ${params.path}`)
  return {}
})

const timer = setTimeout(async () => {
  console.error('\nprobe timed out')
  await child.shutdown()
  await rm(home, { recursive: true, force: true })
  await rm(workspace, { recursive: true, force: true })
  process.exit(2)
}, 180_000)

try {
  await child.start()
  console.log('spawned')
  await child.initialize({ fs: { readTextFile: true, writeTextFile: true } })
  console.log('initialized', {
    protocolVersion: child.protocolVersion,
    agentInfo: child.agentInfo,
    capabilities: child.agentCapabilities,
    authMethods: child.authMethods,
  })

  const created = await child.newSession({ cwd: workspace, mcpServers: [] })
  console.log('session:', created.sessionId)
  console.log('configOptions:', JSON.stringify(created.configOptions, null, 2).slice(0, 2500))

  const model = created.configOptions?.find(option => option.category === 'model')
  if (model !== undefined) {
    console.log('current model:', model.currentValue)
    const first = model.options?.find?.(entry => Array.isArray(entry.options) === false)
    console.log('model values sample:', JSON.stringify(model.options).slice(0, 500))
    if (first !== undefined) {
      const updated = await child.setConfigOption({ sessionId: created.sessionId, configId: model.id, value: first.value })
      console.log('set model ->', updated.configOptions?.find(o => o.id === model.id)?.currentValue)
    }
  }

  console.log('\n--- prompt ---')
  const result = await child.prompt({
    sessionId: created.sessionId,
    content: 'Reply with exactly: ACP PROBE OK. Do not use any tools.',
  })
  console.log('\n--- prompt result ---', JSON.stringify(result))

  console.log('\n--- tool prompt ---')
  const result2 = await child.prompt({
    sessionId: created.sessionId,
    content: `Create a file named probe.txt in the workspace containing the single line "probe". Then reply with just: done.`,
  })
  console.log('\n--- tool prompt result ---', JSON.stringify(result2))

  clearTimeout(timer)
  await child.shutdown()
} catch (error) {
  console.error('\nprobe failed:', error)
  console.error('stderr tail:', child.stderrTail)
  clearTimeout(timer)
  await child.shutdown()
  process.exitCode = 1
} finally {
  await rm(home, { recursive: true, force: true }).catch(() => {})
  await rm(workspace, { recursive: true, force: true }).catch(() => {})
}
