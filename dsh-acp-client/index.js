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

/** Read one binary body up to `maxBytes` without buffering an unbounded payload. */
async function readBinaryBody(request, maxBytes) {
  if (request.body === null) return new Uint8Array(0)
  const reader = request.body.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        throw guardError('session/attachment-invalid', 'image exceeds the maximum allowed size')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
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

/** Attach a gateway error code when surfacing guard rejections. */
function guardError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

/** Wrap `sessionController.create`/`prompt`/`cancel`/`selectModel` for ACP sessions. */
function installSessionGuards(scope, manager, ready = Promise.resolve()) {
  const holder = scope.ctx ?? scope
  const traced = holder.get?.('sessionController') ?? holder.sessionController
  const raw = traced?.[Symbol.for('cordis.original')] ?? traced
  if (raw === undefined || typeof raw.prompt !== 'function') return

  const guardedKeys = ['prompt', 'cancel', 'selectModel']
  if (typeof raw.create === 'function') guardedKeys.push('create')

  const original = {}
  const saved = {}
  for (const key of guardedKeys) {
    original[key] = raw[key]
    saved[key] = Object.getOwnPropertyDescriptor(raw, key)
  }

  if (typeof original.create === 'function') {
    raw.create = async function (request, ...rest) {
      if (request?.sessionId !== undefined) {
        await ready
        await manager.syncMappings()
        if (manager.has(request.sessionId)) {
          // A blank session already bound to an ACP agent must not be reused
          // as a native session; omitting sessionId forces a freshly minted one.
          const { sessionId: _ignored, ...freshRequest } = request
          return original.create.call(this, freshRequest, ...rest)
        }
      }
      return original.create.call(this, request, ...rest)
    }
  }

  raw.prompt = async function (request, signal) {
    signal?.throwIfAborted?.()
    await ready
    await manager.syncMappings()
    signal?.throwIfAborted?.()
    if (!manager.has(request.sessionId)) return original.prompt.call(this, request, signal)
    if (manager.isArchived(request.sessionId)) {
      throw guardError('session/archived', 'this session is archived and must be unarchived before running')
    }
    if (await manager.hasPromptRequest(request.sessionId, request.requestId)) {
      return { accepted: true }
    }
    const hasNonText = Array.isArray(request.content)
      && request.content.some(block => block !== null && typeof block === 'object' && block.type !== 'text')
    if (hasNonText) {
      const admitted = await manager.admitNativePromptContent(request.sessionId, request.content)
      await manager.prompt(request.sessionId, { content: admitted }, { requestId: request.requestId })
      return { accepted: true }
    }
    const text = promptText(request.content)
    if (text === '') throw guardError('session/attachment-invalid', 'prompt is empty')
    await manager.prompt(request.sessionId, text, { requestId: request.requestId })
    return { accepted: true }
  }
  raw.cancel = function (request) {
    if (!manager.has(request.sessionId)) return original.cancel.call(this, request)
    void manager.cancel(request.sessionId)
    return { accepted: true }
  }
  raw.selectModel = async function (request) {
    await ready
    await manager.syncMappings()
    if (manager.has(request.sessionId)) {
      throw guardError('session/agent-busy', 'select the model through the ACP agent control instead')
    }
    return original.selectModel.call(this, request)
  }

  scope.effect(() => () => {
    for (const key of guardedKeys) {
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

  ctx.effect(() => () => manager.dispose(), 'acp-client: dispose')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    // The browser credential is checked by Connection's `webserver/authorize`
    // listener, so only a request carrying a live Peer reaches the handler.
    auth: 'required',
    async handler(request, response) {
      try {
        await ready
        const webRequest = toWebRequest(request)
        const url = new URL(webRequest.url)
        const route = url.pathname
        const method = webRequest.method
        let result
        if (method === 'POST' && route === '/images') {
          result = await endpoint(async () => {
            const contentType = webRequest.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
            if (contentType !== 'application/octet-stream') {
              throw guardError('session/attachment-invalid', 'content type must be application/octet-stream')
            }
            const sessionId = String(url.searchParams.get('sessionId') ?? '')
            const mediaType = String(url.searchParams.get('mediaType') ?? '')
            const name = url.searchParams.get('name') ?? undefined
            if (sessionId === '') throw guardError('session/attachment-invalid', 'sessionId is required')
            if (mediaType === '') throw guardError('session/attachment-invalid', 'mediaType is required')
            const limits = manager.imageLimits()
            if (limits === null) {
              throw guardError('session/attachment-invalid', 'image attachments are not available on this host')
            }
            const maxBytes = Math.min(limits.maxImageBytes, limits.maxMessageImageBytes)
            const data = await readBinaryBody(webRequest, maxBytes)
            const staged = await manager.stageImage(sessionId, { data, mediaType, name })
            return { ok: true, ...staged }
          })
          await writeWebResponse(result, response)
          return
        }
        const body = method === 'POST' || method === 'PUT' ? await readJsonBody(webRequest) : {}
        switch (`${method} ${route}`) {
          case 'GET /config':
            result = await endpoint(async () => {
              await manager.syncMappings()
              return { ok: true, ...manager.configView() }
            })
            break
          case 'PUT /config':
            result = await endpoint(async () => ({ ok: true, ...await manager.saveConfig(body.agents) }))
            break
          case 'GET /sessions':
            result = await endpoint(async () => {
              await manager.syncMappings()
              return { ok: true, ...manager.sessionsView() }
            })
            break
          case 'GET /state':
            result = await endpoint(async () => {
              await manager.syncMappings()
              return { ok: true, state: manager.stateView(String(url.searchParams.get('sessionId') ?? '')) }
            })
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
          case 'POST /images/delete':
            result = await endpoint(async () => ({
              ok: true,
              deleted: manager.deleteStagedImage(String(body.sessionId ?? ''), String(body.receiptId ?? '')),
            }))
            break
          case 'POST /prompt':
            result = await endpoint(async () => {
              const hasImages = Array.isArray(body.images) && body.images.length > 0
              const input = hasImages
                ? { text: String(body.text ?? ''), images: body.images }
                : String(body.text ?? '')
              return {
                ok: true,
                ...await manager.prompt(String(body.sessionId ?? ''), input, { requestId: body.requestId }),
              }
            })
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
          case 'POST /default-mode':
            result = await endpoint(async () => ({
              ok: true,
              ...await manager.setDefaultMode(
                String(body.backendId ?? ''),
                body.modeId,
              ),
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

  ctx.inject(['sessionController'], scope => installSessionGuards(scope, manager, ready))
}
