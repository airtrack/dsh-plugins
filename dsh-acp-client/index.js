/**
 * dsh-acp-client — use external ACP agents as session backends.
 *
 * Host half: configuration, one agent process per backend, the ACP↔DSH event
 * bridge, and a small same-origin JSON API the browser composer polls.
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { AcpManager } from './lib/manager.js'

export const name = 'acp-client'
/**
 * Host services this plugin touches through its own context. `sessions` and
 * `agents` are load-bearing for attach/prompt; without them Cordis rejects the
 * property read with "cannot get property ... without inject". Persistence and
 * the working directory are optional and read through `ctx.get`.
 */
export const inject = ['webServer', 'sessions', 'agents']

/** The route prefix mounted on the harness web server. */
const ROUTE_PREFIX = '/plugin-acp'

/** Hop-by-hop headers are not copied between the web Request and Node response. */
const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailer', 'transfer-encoding', 'upgrade', 'expect',
])

/** Convert the Node request the web server hands us into a web Request. */
function toWebRequest(request) {
  const url = new URL(request.url ?? '/', 'http://localhost')
  const path = url.pathname.slice(ROUTE_PREFIX.length) + url.search
  const headers = new Headers()
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined || HOP_BY_HOP.has(key.toLowerCase())) continue
    if (Array.isArray(value)) for (const item of value) headers.append(key, item)
    else headers.set(key, value)
  }
  const method = request.method ?? 'GET'
  const hasBody = method !== 'GET' && method !== 'HEAD'
  return new Request(`http://localhost${path}`, {
    method,
    headers,
    body: hasBody ? Readable.toWeb(request) : undefined,
    duplex: 'half',
  })
}

/** Write a web Response back onto the Node response. */
async function writeWebResponse(response, res) {
  res.statusCode = response.status
  response.headers.forEach((value, header) => {
    if (header === 'set-cookie' || HOP_BY_HOP.has(header.toLowerCase())) return
    res.setHeader(header, value)
  })
  if (response.body === null) {
    res.end()
    return
  }
  await new Promise((resolve, reject) => {
    const stream = Readable.fromWeb(response.body)
    stream.on('error', reject)
    res.on('finish', resolve)
    res.on('error', reject)
    stream.pipe(res)
  })
}

function isLoopback(request) {
  const address = request.socket?.remoteAddress
  return address === undefined || address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/** Reject a request that did not come through the harness's authenticated peer. */
function denyUntrusted(ctx, request, response) {
  try {
    const connection = ctx.get?.('connection')
    if (connection !== undefined && typeof connection.requestRejection === 'function') {
      const rejection = connection.requestRejection({ headers: request.headers })
      if (rejection !== undefined) {
        response.statusCode = rejection
        response.setHeader('content-type', 'application/json; charset=utf-8')
        response.end(JSON.stringify({ ok: false, error: { message: 'not authorized' } }))
        return true
      }
      return false
    }
  } catch (error) {
    ctx.logger?.warn?.(`acp-client: connection check failed: ${error?.message ?? error}`)
  }
  if (!isLoopback(request)) {
    response.statusCode = 403
    response.setHeader('content-type', 'application/json; charset=utf-8')
    response.end(JSON.stringify({ ok: false, error: { message: 'loopback access only' } }))
    return true
  }
  return false
}

/** Read one JSON body with a bounded size. */
async function readJsonBody(request, limit = 1_000_000) {
  const text = await request.text()
  if (text.length > limit) throw new Error('request body is too large')
  if (text.trim() === '') return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('request body must be JSON')
  }
}

/** Extract the text a native prompt contributes. */
function promptText(content) {
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block !== null && typeof block === 'object' && block.type === 'text')
    .map(block => String(block.text ?? ''))
    .join('\n\n')
    .trim()
}

/** Build the JSON response used by every endpoint. */
function json(value, status = 200) {
  return new Response(`${JSON.stringify(value)}\n`, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** Wrap one endpoint so throws become `{ ok: false, error }`. */
async function endpoint(handler) {
  try {
    return json(await handler())
  } catch (error) {
    return json({
      ok: false,
      error: { message: String(error?.message ?? error), code: error?.code },
    }, 400)
  }
}

/** Wrap `sessionController.prompt`/`cancel`/`selectModel` for ACP sessions. */
function installSessionGuards(scope, manager) {
  const holder = scope.ctx ?? scope
  const traced = holder.get?.('sessionController') ?? holder.sessionController
  const raw = traced?.[Symbol.for('cordis.original')] ?? traced
  if (raw === undefined || typeof raw.prompt !== 'function') return

  const original = {
    prompt: raw.prompt,
    cancel: raw.cancel,
    selectModel: raw.selectModel,
  }
  const saved = {
    prompt: Object.getOwnPropertyDescriptor(raw, 'prompt'),
    cancel: Object.getOwnPropertyDescriptor(raw, 'cancel'),
    selectModel: Object.getOwnPropertyDescriptor(raw, 'selectModel'),
  }

  raw.prompt = async function (request, signal) {
    if (!manager.has(request.sessionId)) return original.prompt.call(this, request, signal)
    const text = promptText(request.content)
    if (text === '') throw new Error('this ACP agent accepts text prompts only')
    await manager.prompt(request.sessionId, text, { requestId: request.requestId })
    return { accepted: true }
  }
  raw.cancel = function (request) {
    if (!manager.has(request.sessionId)) return original.cancel.call(this, request)
    void manager.cancel(request.sessionId)
    return { accepted: true }
  }
  raw.selectModel = async function (request) {
    if (manager.has(request.sessionId)) {
      throw new Error('select the model through the ACP agent control instead')
    }
    return original.selectModel.call(this, request)
  }

  scope.effect(() => () => {
    for (const key of ['prompt', 'cancel', 'selectModel']) {
      const descriptor = saved[key]
      if (descriptor === undefined) delete raw[key]
      else Object.defineProperty(raw, key, descriptor)
    }
  }, 'acp-client: session controller guards')
  scope.logger?.debug?.('acp-client: session controller guards installed')
}

/**
 * Mount the plugin.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ agents?: unknown[] }} [config]
 */
export function apply(ctx, config = {}) {
  const logger = ctx.logger
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  logger?.debug?.(`acp-client: ${ctx.sessions.list().length} live sessions, ${ctx.agents.list().length} live agents`)
  const manager = new AcpManager(ctx, { dir: join(home, 'acp-client'), logger })
  const ready = manager.load().then(async () => {
    if (Array.isArray(config.agents) && config.agents.length > 0) {
      try { await manager.saveConfig(config.agents) } catch (error) {
        logger?.warn?.(`acp-client: row config was ignored: ${error?.message ?? error}`)
      }
    }
  }).catch((error) => {
    logger?.warn?.(`acp-client: configuration failed to load: ${error?.message ?? error}`)
  })

  ctx.effect(() => () => { void manager.dispose() }, 'acp-client: dispose')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    async handler(request, response) {
      try {
        if (denyUntrusted(ctx, request, response)) return
        await ready
        const webRequest = toWebRequest(request)
        const url = new URL(webRequest.url)
        const route = url.pathname
        const method = webRequest.method
        const body = method === 'POST' || method === 'PUT' ? await readJsonBody(webRequest) : {}
        let result
        switch (`${method} ${route}`) {
          case 'GET /config':
            result = await endpoint(async () => ({ ok: true, ...manager.configView() }))
            break
          case 'PUT /config':
            result = await endpoint(async () => ({ ok: true, ...await manager.saveConfig(body.agents) }))
            break
          case 'GET /sessions':
            result = await endpoint(async () => ({ ok: true, ...manager.sessionsView() }))
            break
          case 'GET /state':
            result = await endpoint(async () => ({ ok: true, state: manager.stateView(String(url.searchParams.get('sessionId') ?? '')) }))
            break
          case 'POST /attach':
            result = await endpoint(async () => ({
              ok: true,
              state: await manager.attach(String(body.sessionId ?? ''), String(body.backendId ?? '')),
            }))
            break
          case 'POST /detach':
            result = await endpoint(async () => ({ ok: true, state: await manager.detach(String(body.sessionId ?? '')) }))
            break
          case 'POST /prompt':
            result = await endpoint(async () => ({
              ok: true,
              ...await manager.prompt(String(body.sessionId ?? ''), String(body.text ?? ''), { requestId: body.requestId }),
            }))
            break
          case 'POST /cancel':
            result = await endpoint(async () => {
              await manager.cancel(String(body.sessionId ?? ''))
              return { ok: true }
            })
            break
          case 'POST /config-option':
            result = await endpoint(async () => ({
              ok: true,
              ...await manager.setConfigOption(
                String(body.sessionId ?? ''),
                String(body.configId ?? ''),
                body.value,
                body.type,
              ),
            }))
            break
          case 'POST /mode':
            result = await endpoint(async () => ({
              ok: true,
              ...await manager.setMode(String(body.sessionId ?? ''), String(body.modeId ?? '')),
            }))
            break
          case 'POST /permission':
            result = await endpoint(async () => ({
              ok: true,
              ...await manager.answerPermission(
                String(body.sessionId ?? ''),
                String(body.permissionId ?? ''),
                body.optionId === null ? null : String(body.optionId ?? ''),
              ),
            }))
            break
          case 'POST /authenticate':
            result = await endpoint(async () => ({
              ok: true,
              ...await manager.authenticate(String(body.backendId ?? ''), String(body.methodId ?? '')),
            }))
            break
          case 'POST /test':
            result = await endpoint(async () => ({
              ok: true,
              ...(body.agent !== null && typeof body.agent === 'object'
                ? await manager.testAgentDraft(body.agent)
                : await manager.testAgent(String(body.backendId ?? ''))),
            }))
            break
          case 'GET /health':
            result = json({ ok: true, name: 'dsh-acp-client', sessions: Object.keys(manager.sessionsView().sessions).length })
            break
          default:
            result = json({ ok: false, error: { message: `unknown endpoint: ${method} ${route}` } }, 404)
        }
        await writeWebResponse(result, response)
      } catch (error) {
        ctx.logger?.error?.(`acp-client: request failed: ${error?.stack ?? error}`)
        if (!response.headersSent) {
          response.statusCode = 500
          response.setHeader('content-type', 'application/json; charset=utf-8')
          response.end(JSON.stringify({ ok: false, error: { message: 'internal error' } }))
        } else {
          response.end()
        }
      }
    },
  }), 'acp-client: routes')

  ctx.inject(['sessionController'], scope => installSessionGuards(scope, manager))
}
