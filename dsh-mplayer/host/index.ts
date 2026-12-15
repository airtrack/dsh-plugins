/**
 * Host half of the mplayer plugin.
 *
 * mplayer ships an Express app (file browser + Range video streaming) in
 * `vendor/mplayer/server`. Here that same app is mounted on the DSH webServer
 * under `/plugin-mplayer`, so the browser half keeps mplayer's `/api/...`
 * requests without a second process or port.
 *
 * The route is registered with `auth: 'required'`, so WebServer and
 * Connection apply the Host/Origin fence and the browser-authentication check
 * before the handler runs: the API can enumerate and stream local files, so an
 * unauthenticated browser must never reach it.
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

const MAX_MEDIA_CACHE_DAYS = 3650

function isDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory()
  } catch {
    return false
  }
}

function resolveMediaCacheSeconds(value: unknown, fallbackSeconds: number): number {
  if (value === undefined || value === null) return fallbackSeconds
  if (typeof value === 'string' && value.trim() === '') return fallbackSeconds
  if (typeof value !== 'number' && typeof value !== 'string') return fallbackSeconds
  const days = Number(value)
  if (!Number.isFinite(days) || days < 0) return fallbackSeconds
  return Math.round(Math.min(days, MAX_MEDIA_CACHE_DAYS) * 86400)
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
  const mediaCacheSeconds = resolveMediaCacheSeconds(
    config?.mediaCacheDays,
    base.mediaCacheSeconds,
  )

  return {
    host: '127.0.0.1',
    port: 0,
    rootDir: root,
    discoverVolumes,
    extraMounts,
    // DSH's client bundle renders the UI; never serve mplayer's static build.
    staticDir: '',
    mediaCacheSeconds,
  }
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
        // The browser credential is checked by Connection's
        // `webserver/authorize` listener, so only a request carrying a live
        // Peer reaches the handler.
        auth: 'required',
        handler(request: IncomingMessage, response: ServerResponse) {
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
