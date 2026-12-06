/**
 * Host half of the session write-lock panel.
 *
 * A session's write authority is a kernel flock on `session.lock` inside its
 * session directory; the DSH host that opened the session owns it until that
 * process exits. When the desktop app and the launchd web host are both
 * resident, the end that opened a session holds the lock and the other end is
 * read-only. This plugin exposes the two manual escape hatches from the Web
 * UI — quit the desktop app, or restart the launchd web host — plus the lsof
 * evidence behind them.
 *
 * The browser reaches a single authenticated, same-origin POST route. No
 * action accepts input beyond the fixed operation name, so the route can never
 * be turned into an arbitrary command runner; each action runs `osascript`,
 * `launchctl`, or a signal on PIDs that lsof reported holding `session.lock`.
 *
 * @module @local/dsh-session-locks
 */

import { ACTIONS, createService } from './lib/service.js'
import { createProbe, createRunner, resolveConfig } from './lib/probe.js'

export const name = 'session-locks'
export const inject = ['webServer', 'connection']

/** The one browser-facing endpoint. */
const ROUTE = '/plugin-session-locks/api'
/** Refuse anything larger than one small JSON body. */
const MAX_BODY_BYTES = 8 * 1024

/** One rejected request with the HTTP status the route keeps. */
class ApiError extends Error {
  /**
   * @param {number} status - HTTP status.
   * @param {string} message - readable reason.
   */
  constructor(status, message) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/**
 * Write one JSON response, tolerating a client that already disconnected.
 * @param {import('node:http').ServerResponse} response - response.
 * @param {number} status - HTTP status.
 * @param {unknown} payload - JSON payload.
 */
function sendJson(response, status, payload) {
  if (response.headersSent || response.writableEnded) {
    try {
      response.end()
    } catch {
      // The socket is gone; nothing remains to flush.
    }
    return
  }
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
    'x-content-type-options': 'nosniff',
  })
  response.end(body)
}

/**
 * Read a size-limited JSON object request body.
 * @param {import('node:http').IncomingMessage} request - request.
 * @returns {Promise<Record<string, unknown>>} parsed object.
 */
function readJsonObject(request) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let tooLarge = false
    request.on('data', (chunk) => {
      if (tooLarge) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(chunk)
    })
    request.on('error', (error) => {
      reject(new ApiError(400, `could not read the request body: ${error.message}`))
    })
    request.on('end', () => {
      if (tooLarge) {
        reject(new ApiError(413, `request body must be at most ${MAX_BODY_BYTES} bytes`))
        return
      }
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (text === '') {
        reject(new ApiError(400, 'request body must be a JSON object'))
        return
      }
      let parsed
      try {
        parsed = JSON.parse(text)
      } catch {
        reject(new ApiError(400, 'request body must be valid JSON'))
        return
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        reject(new ApiError(400, 'request body must be a JSON object'))
        return
      }
      resolve(parsed)
    })
  })
}

/**
 * Register the panel's Host service and authenticated route.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context.
 * @param {object} [rawConfig] - row configuration from `cordis.patch.yml`.
 */
export function apply(ctx, rawConfig = {}) {
  const config = resolveConfig(rawConfig)
  const run = createRunner()
  const probe = createProbe({ config, run })
  const service = createService({ config, probe, run, logger: ctx.logger })

  /**
   * Apply Connection's Host/Origin and browser-authentication checks. A
   * failure to evaluate them refuses the request rather than opening the route.
   * @param {import('node:http').IncomingMessage} request - request.
   * @returns {401 | 403 | undefined} rejection status.
   */
  function rejectionFor(request) {
    try {
      return ctx.connection.requestRejection({ headers: request.headers })
    } catch {
      return 403
    }
  }

  /**
   * Answer one state or action request.
   * @param {import('node:http').IncomingMessage} request - request.
   * @param {import('node:http').ServerResponse} response - response.
   * @returns {Promise<void>} resolves after the response is written.
   */
  async function handleRequest(request, response) {
    if (process.platform !== 'darwin') {
      sendJson(response, 501, { ok: false, message: 'this plugin only supports macOS' })
      return
    }
    const rejection = rejectionFor(request)
    if (rejection !== undefined) {
      sendJson(response, rejection, {
        ok: false,
        message: rejection === 401 ? 'authentication is required' : 'this client may not use the session-lock panel',
      })
      return
    }
    if ((request.method ?? 'GET').toUpperCase() !== 'POST') {
      sendJson(response, 405, { ok: false, message: 'only POST is supported' }, { allow: 'POST' })
      return
    }
    let body
    try {
      body = await readJsonObject(request)
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 400
      sendJson(response, status, {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      })
      return
    }
    const op = body.op
    if (op === 'state') {
      try {
        const value = await service.state(body.fresh === true)
        sendJson(response, 200, { ok: true, value })
      } catch (error) {
        ctx.logger?.warn?.('session-locks: state probe failed', error)
        sendJson(response, 500, {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }
    if (typeof op !== 'string' || !ACTIONS.has(op)) {
      sendJson(response, 400, {
        ok: false,
        message: `unknown op ${JSON.stringify(op)}; expected state, ${[...ACTIONS].join(', ')}`,
      })
      return
    }
    const started = service.start(op)
    if (started.kind === 'busy') {
      sendJson(response, 409, {
        ok: false,
        message: 'another host action is still running; wait for it to settle',
        value: { accepted: false, record: started.record },
      })
      return
    }
    if (started.kind !== 'accepted') {
      sendJson(response, 400, { ok: false, message: `unknown op ${JSON.stringify(op)}` })
      return
    }
    // The response must leave the socket before the action can terminate this
    // very Host (restarting the web profile or quitting the desktop app).
    sendJson(response, 202, { ok: true, value: { accepted: true, record: started.record } })
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE,
    handler: (request, response) => {
      handleRequest(request, response).catch((error) => {
        ctx.logger?.warn?.('session-locks: request handler failed', error)
        sendJson(response, 500, {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        })
      })
    },
  }), 'session-locks: panel API')

  ctx.logger?.info?.(
    `session-locks: panel ready at ${ROUTE}; session root ${config.sessionRoot}, launchd ${config.launchdTarget}`,
  )
}
