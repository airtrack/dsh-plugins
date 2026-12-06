/**
 * Host half of the Grid plugin.
 *
 * Grid ships a thin BFF (Hono) in front of AutoProxy, Gatewaysocks and STunnel.
 * Here that same fetch handler is mounted on the DSH webServer under
 * `/plugin-grid`, so the browser half can keep Grid's relative `/api/...`
 * requests without a second process or port.
 *
 * Inventory data lives in `$DSH_HOME/dsh-grid/db.json` (or `GRID_DATA_DIR`).
 */

import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { app } from '../vendor/grid/server/index.ts'
import { getDataFile } from '../vendor/grid/server/store.ts'

export const name = 'grid'
export const inject = ['webServer']

const ROUTE_PREFIX = '/plugin-grid'

/** Hop-by-hop headers must not be copied between the two HTTP carriers. */
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'expect',
])

/** Converts the Node request DSH hands a handler route into a web Request. */
function toWebRequest(request: IncomingMessage): Request {
  const url = new URL(request.url ?? '/', 'http://localhost')
  const path = url.pathname.slice(ROUTE_PREFIX.length) + url.search

  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || HOP_BY_HOP.has(name.toLowerCase())) continue
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item)
    } else {
      headers.set(name, value)
    }
  }

  const method = request.method ?? 'GET'
  const hasBody = method !== 'GET' && method !== 'HEAD'
  return new Request(`http://localhost${path}`, {
    method,
    headers,
    body: hasBody ? (Readable.toWeb(request) as unknown as ReadableStream) : undefined,
    // Required by Node's Request when a stream body is supplied.
    duplex: 'half',
  } as RequestInit)
}

/** Writes a web Response back onto the Node response. */
async function writeWebResponse(response: Response, res: ServerResponse): Promise<void> {
  res.statusCode = response.status
  response.headers.forEach((value, name) => {
    if (name === 'set-cookie' || HOP_BY_HOP.has(name.toLowerCase())) return
    res.setHeader(name, value)
  })
  if (response.body === null) {
    res.end()
    return
  }
  await new Promise<void>((resolve, reject) => {
    const stream = Readable.fromWeb(response.body as never)
    stream.on('error', reject)
    res.on('finish', resolve)
    res.on('error', reject)
    stream.pipe(res)
  })
}

function isLoopback(request: IncomingMessage): boolean {
  const address = request.socket?.remoteAddress
  return address === undefined || address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function denyUntrusted(ctx: any, request: IncomingMessage, response: ServerResponse): boolean {
  try {
    const connection = ctx.get?.('connection')
    if (connection !== undefined && typeof connection.requestRejection === 'function') {
      const rejection = connection.requestRejection({ headers: request.headers })
      if (rejection !== undefined) {
        response.statusCode = rejection
        response.setHeader('content-type', 'application/json; charset=utf-8')
        response.end(JSON.stringify({
          code: rejection === 403 ? 'forbidden' : 'unauthorized',
          message: '请先登录 DSH 后再访问 Grid。',
        }))
        return true
      }
      return false
    }
  } catch (error) {
    ctx.logger?.warn?.('grid: connection authentication failed', error)
  }

  // Without the Connection service, only loopback clients may use the BFF.
  if (!isLoopback(request)) {
    response.statusCode = 403
    response.setHeader('content-type', 'application/json; charset=utf-8')
    response.end(JSON.stringify({ code: 'forbidden', message: 'Grid 接口仅允许本机访问。' }))
    return true
  }
  return false
}

export function apply(ctx: any): void {
  ctx.logger?.debug?.(`grid: inventory at ${getDataFile()}`)

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: ROUTE_PREFIX,
        async handler(request: IncomingMessage, response: ServerResponse) {
          try {
            if (denyUntrusted(ctx, request, response)) return
            const url = new URL(request.url ?? '/', 'http://localhost')
            const path = url.pathname.slice(ROUTE_PREFIX.length)
            if (!path.startsWith('/api/')) {
              response.statusCode = 404
              response.setHeader('content-type', 'application/json; charset=utf-8')
              response.end(JSON.stringify({ code: 'not_found', message: 'Not found' }))
              return
            }
            const webRequest = toWebRequest(request)
            const webResponse = await app.fetch(webRequest)
            await writeWebResponse(webResponse, response)
          } catch (error) {
            ctx.logger?.error?.('grid: request failed', error)
            if (!response.headersSent) {
              response.statusCode = 500
              response.setHeader('content-type', 'application/json; charset=utf-8')
              response.end(JSON.stringify({ code: 'internal_error', message: '控制台内部错误' }))
            } else {
              response.end()
            }
          }
        },
      }),
    'grid: Grid BFF routes',
  )
}
