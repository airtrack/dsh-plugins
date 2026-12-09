/**
 * Host half of the mplayer plugin.
 *
 * mplayer ships an Express app (file browser + Range video streaming) in
 * `vendor/mplayer/server`. Here that same app is mounted on the DSH webServer
 * under `/plugin-mplayer`, so the browser half keeps mplayer's `/api/...`
 * requests without a second process or port.
 *
 * Every request goes through DSH's own Connection check first: the API can
 * enumerate and stream local files, so an unauthenticated browser must never
 * reach it. Without the Connection service the route falls back to loopback
 * clients only.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createApp } from '../vendor/mplayer/server/app.ts'
import { parseConfig, type CustomMountConfig, type ServerConfig } from '../vendor/mplayer/server/config.ts'

export const name = 'mplayer'
export const inject = ['webServer']

const ROUTE_PREFIX = '/plugin-mplayer'

/** Message local clients see when DSH's Connection service rejects them. */
const UNAUTHORIZED_MESSAGE = '请先登录 DSH 后再访问 mplayer。'
const FORBIDDEN_MESSAGE = 'mplayer 接口仅允许本机访问。'

/** Accepts the `mounts` plugin-config forms and resolves each path. */
function normalizeMounts(value: unknown): CustomMountConfig[] | undefined {
  if (!Array.isArray(value)) return undefined
  const mounts: CustomMountConfig[] = []
  for (const item of value) {
    if (typeof item === 'string' && item.trim() !== '') {
      mounts.push({ path: path.resolve(item.trim()) })
      continue
    }
    if (item !== null && typeof item === 'object') {
      const entry = item as { name?: unknown; path?: unknown }
      if (typeof entry.path !== 'string' || entry.path.trim() === '') continue
      const mount: CustomMountConfig = { path: path.resolve(entry.path.trim()) }
      if (typeof entry.name === 'string' && entry.name.trim() !== '') {
        mount.name = entry.name.trim()
      }
      mounts.push(mount)
    }
  }
  return mounts
}

function isDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory()
  } catch {
    return false
  }
}

/** Builds the mplayer server config from env plus the plugin's row config. */
function resolveConfig(config: any): ServerConfig {
  const base = parseConfig([], process.env)
  const requestedRoot =
    typeof config?.root === 'string' && config.root.trim() !== ''
      ? path.resolve(config.root.trim())
      : base.rootDir
  // A stale configured path (ejected disk, renamed folder) must not leave the
  // panel with no library at all; fall back to the default root, then $HOME.
  const root = isDirectory(requestedRoot)
    ? requestedRoot
    : isDirectory(base.rootDir)
      ? base.rootDir
      : os.homedir()
  const extraMounts = normalizeMounts(config?.mounts) ?? base.extraMounts
  const discoverVolumes =
    typeof config?.discoverVolumes === 'boolean' ? config.discoverVolumes : base.discoverVolumes

  return {
    host: '127.0.0.1',
    port: 0,
    rootDir: root,
    discoverVolumes,
    extraMounts,
    // DSH's client bundle renders the UI; never serve mplayer's static build.
    staticDir: '',
  }
}

function isLoopback(request: IncomingMessage): boolean {
  const address = request.socket?.remoteAddress
  return (
    address === undefined ||
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1'
  )
}

/** Answers an unauthenticated request; returns true when it already did. */
function denyUntrusted(ctx: any, request: IncomingMessage, response: ServerResponse): boolean {
  try {
    const connection = ctx.get?.('connection')
    if (connection !== undefined && typeof connection.requestRejection === 'function') {
      const rejection = connection.requestRejection({ headers: request.headers })
      if (rejection !== undefined) {
        response.statusCode = rejection
        response.setHeader('content-type', 'application/json; charset=utf-8')
        response.end(
          JSON.stringify({
            code: rejection === 403 ? 'forbidden' : 'unauthorized',
            message: UNAUTHORIZED_MESSAGE,
          }),
        )
        return true
      }
      return false
    }
  } catch (error) {
    ctx.logger?.warn?.('mplayer: connection authentication failed', error)
  }

  if (!isLoopback(request)) {
    response.statusCode = 403
    response.setHeader('content-type', 'application/json; charset=utf-8')
    response.end(JSON.stringify({ code: 'forbidden', message: FORBIDDEN_MESSAGE }))
    return true
  }
  return false
}

function sendJsonError(response: ServerResponse, status: number, message: string): void {
  if (response.headersSent) {
    response.end()
    return
  }
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.end(JSON.stringify({ code: status === 404 ? 'not_found' : 'internal_error', message }))
}

/**
 * Removes the mount prefix from `request.url` so Express sees mplayer's own
 * `/api/...` paths. Returns the path Express will route.
 */
function stripRoutePrefix(request: IncomingMessage): string {
  const url = request.url ?? '/'
  if (url === ROUTE_PREFIX) {
    request.url = '/'
    return '/'
  }
  if (url.startsWith(`${ROUTE_PREFIX}/`)) {
    const rest = url.slice(ROUTE_PREFIX.length)
    request.url = rest
    return rest
  }
  request.url = url
  return url
}

export function apply(ctx: any, config: any = {}): void {
  const serverConfig = resolveConfig(config)
  const { app } = createApp(serverConfig)

  ctx.logger?.info?.(`mplayer: serving ${serverConfig.rootDir} at ${ROUTE_PREFIX}`)

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: ROUTE_PREFIX,
        handler(request: IncomingMessage, response: ServerResponse) {
          if (denyUntrusted(ctx, request, response)) return

          const relativePath = stripRoutePrefix(request)
          if (!relativePath.startsWith('/api/')) {
            sendJsonError(response, 404, 'Not found')
            return
          }

          try {
            // Express 5's own `Request` type is the enriched router request;
            // over DSH's raw carrier the plain Node request is what Express
            // accepts at runtime, so the call is narrowed here instead.
            const handle = app as unknown as (
              req: IncomingMessage,
              res: ServerResponse,
              next: (error?: unknown) => void,
            ) => void
            handle(request, response, (error?: unknown) => {
              ctx.logger?.error?.('mplayer: request failed', error)
              sendJsonError(response, 500, 'mplayer 内部错误')
            })
          } catch (error) {
            ctx.logger?.error?.('mplayer: request failed', error)
            sendJsonError(response, 500, 'mplayer 内部错误')
          }
        },
      }),
    'mplayer: API routes',
  )
}
