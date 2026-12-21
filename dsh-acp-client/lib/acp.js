/**
 * ACP v1 client built on the official `@agentclientprotocol/sdk`.
 *
 * The SDK owns framing, JSON-RPC dispatch, request/response typing, and the
 * client method table; this module owns the subprocess, the long-lived
 * connection, and the small convenience surface the manager consumes.
 */

import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { Readable, Writable } from 'node:stream'
import {
  PROTOCOL_VERSION,
  RequestError,
  client,
  methods,
  ndJsonStream,
} from '@agentclientprotocol/sdk'

/** The stable ACP wire version this client speaks. */
export const ACP_PROTOCOL_VERSION = PROTOCOL_VERSION

/** A local client-side failure that is not a JSON-RPC error. */
export class AcpError extends Error {
  constructor(message, { code, data } = {}) {
    super(message)
    this.name = 'AcpError'
    if (code !== undefined) this.code = code
    if (data !== undefined) this.data = data
  }
}

/**
 * Build the exact ACP permission response. Centralized so the required
 * `{ outcome: { outcome, optionId } }` envelope cannot be flattened by hand.
 * @param {string | null} optionId selected option id, or null to cancel
 * @returns {import('@agentclientprotocol/sdk').RequestPermissionResponse}
 */
export function permissionResponse(optionId) {
  return optionId === null
    ? { outcome: { outcome: 'cancelled' } }
    : { outcome: { outcome: 'selected', optionId } }
}

/** Client request methods this connection can dispatch to registered handlers. */
const CLIENT_REQUEST_METHODS = [
  methods.client.session.requestPermission,
  methods.client.fs.readTextFile,
  methods.client.fs.writeTextFile,
  methods.client.terminal.create,
  methods.client.terminal.output,
  methods.client.terminal.release,
  methods.client.terminal.waitForExit,
  methods.client.terminal.kill,
  methods.client.elicitation.create,
]

/** Map a local AcpError to the JSON-RPC error the SDK must return. */
function rpcErrorOf(method, error) {
  if (error instanceof RequestError) return error
  if (error instanceof AcpError) {
    if (error.code === -32601) return RequestError.methodNotFound(method)
    if (error.code === -32602) return RequestError.invalidParams(error.data, error.message)
    if (error.code === -32800) return RequestError.requestCancelled(error.data, error.message)
    if (error.code === -32002) return RequestError.resourceNotFound(error.data?.uri)
    if (error.code === -32000) return RequestError.authRequired(error.data, error.message)
    return new RequestError(error.code ?? -32603, error.message, error.data)
  }
  return error
}

/**
 * One agent subprocess and its long-lived SDK connection.
 *
 * Events: `notification` ({ method, params }), `stderr` (string),
 * `exit` ({ code, signal, error }).
 */
export class AcpConnection extends EventEmitter {
  #child
  #app
  #connection
  #context
  /** @type {Map<string, (params: unknown) => Promise<unknown>>} */
  #handlers = new Map()
  #closed = false
  #exitReason
  #stderrTail = ''

  /**
   * @param {object} options
   * @param {string} options.command absolute executable or PATH name
   * @param {string[]} [options.args]
   * @param {Record<string, string>} [options.env] extra environment entries
   * @param {string} [options.cwd] process working directory
   * @param {string} [options.name] clientInfo name
   * @param {string} [options.version] clientInfo version
   */
  constructor({ command, args = [], env = {}, cwd, name = 'dsh-acp-client', version = '0.1.0' }) {
    super()
    this.command = command
    this.args = args
    this.env = env
    this.cwd = cwd
    this.clientName = name
    this.clientVersion = version
    this.initialized = false
    this.agentInfo = undefined
    this.agentCapabilities = undefined
    this.authMethods = undefined
    this.protocolVersion = undefined

    // The app is built once; method dispatchers look up handlers at call time,
    // so callers may register before or after construction.
    this.#app = client({ name })
      .onNotification(methods.client.session.update, (notification) => {
        this.emit('notification', {
          method: methods.client.session.update,
          params: notification.params,
        })
      })
    for (const method of CLIENT_REQUEST_METHODS) {
      this.#app.onRequest(method, request => this.#dispatch(method, request.params, {
        signal: request.signal,
        requestId: request.requestId,
      }))
    }
  }

  /** Whether the process is alive and the connection open. */
  get alive() {
    return this.#child !== undefined
      && !this.#closed
      && this.#child.exitCode === null
      && this.#connection !== undefined
      && !this.#connection.signal.aborted
  }

  /** Recent stderr tail, for diagnostics. */
  get stderrTail() {
    return this.#stderrTail
  }

  /**
   * Start the subprocess and open the SDK connection.
   * @returns resolves once the process exists and the connection is usable.
   */
  async start() {
    if (this.#child !== undefined) return
    const child = spawn(this.command, this.args, {
      cwd: this.cwd,
      env: { ...process.env, ...this.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.#child = child
    // Avoid unhandled stream 'error' events (e.g. EPIPE when closing stdin as the child exits).
    child.stdin.on('error', () => {})
    // stdout stays binary: the SDK's ndJsonStream reads bytes from the web
    // stream. Setting an encoding here would hand it strings and stall.
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      this.#stderrTail = (this.#stderrTail + chunk).slice(-8192)
      this.emit('stderr', chunk)
    })
    child.on('error', (error) => this.#finish(error))
    child.on('exit', (code, signal) => {
      this.#finish(new AcpError(
        `ACP agent exited (${signal !== null ? `signal ${signal}` : `code ${String(code)}`})`
        + (this.#stderrTail.trim() === '' ? '' : `: ${this.#stderrTail.trim().split('\n').slice(-3).join(' | ')}`),
      ))
    })
    await new Promise((resolve, reject) => {
      const onSpawn = () => { cleanup(); resolve() }
      const onError = (error) => { cleanup(); reject(error) }
      const cleanup = () => {
        child.off('spawn', onSpawn)
        child.off('error', onError)
      }
      child.once('spawn', onSpawn)
      child.once('error', onError)
    })
    const stream = ndJsonStream(
      Writable.toWeb(child.stdin),
      Readable.toWeb(child.stdout),
    )
    this.#connection = this.#app.connect(stream)
    this.#context = this.#connection.agent
    void this.#connection.closed.catch(() => {})
  }

  /**
   * Register the handler for one agent→client request.
   * @param {string} method wire method name
   * @param {(params: any, context?: { signal?: AbortSignal, requestId?: string | number | null }) => Promise<unknown>} handler result payload or throw AcpError
   * @returns unregister function
   */
  onRequest(method, handler) {
    this.#handlers.set(method, handler)
    return () => { this.#handlers.delete(method) }
  }

  /**
   * Send one request and await its result.
   * @param {string} method
   * @param {unknown} params
   * @param {{ timeoutMs?: number }} [options] `0` disables the timeout
   */
  request(method, params, { timeoutMs = 120_000 } = {}) {
    if (!this.alive || this.#context === undefined) {
      return Promise.reject(this.#exitReason ?? new AcpError('ACP agent is not running'))
    }
    const controller = new AbortController()
    let call
    try {
      call = this.#context.request(method, params, { cancellationSignal: controller.signal })
    } catch (error) {
      return Promise.reject(error)
    }
    if (timeoutMs <= 0) return call
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        controller.abort()
        reject(new AcpError(`ACP request "${method}" timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      timer.unref?.()
      call.then(
        (value) => { clearTimeout(timer); resolve(value) },
        (error) => { clearTimeout(timer); reject(error) },
      )
    })
  }

  /** Send one notification. */
  notify(method, params) {
    if (!this.alive || this.#context === undefined) return Promise.resolve()
    return this.#context.notify(method, params)
  }

  /**
   * Perform the ACP handshake.
   * @param {object} [capabilities] client capabilities to advertise
   */
  async initialize(capabilities = {}) {
    if (this.initialized) return this
    const response = await this.request(methods.agent.initialize, {
      protocolVersion: ACP_PROTOCOL_VERSION,
      clientCapabilities: capabilities,
      clientInfo: { name: this.clientName, version: this.clientVersion },
    })
    const negotiated = response?.protocolVersion
    if (negotiated !== ACP_PROTOCOL_VERSION) {
      const detail = negotiated === undefined ? 'missing' : String(negotiated)
      await this.shutdown().catch(() => {})
      throw new AcpError(`unsupported ACP protocol version "${detail}" (expected ${ACP_PROTOCOL_VERSION})`)
    }
    this.initialized = true
    this.protocolVersion = negotiated
    this.agentInfo = response?.agentInfo
    this.agentCapabilities = response?.agentCapabilities ?? {}
    this.authMethods = Array.isArray(response?.authMethods) ? response.authMethods : []
    return this
  }

  /** Execute one advertised authentication method. */
  authenticate(methodId) {
    return this.request(methods.agent.authenticate, { methodId })
  }

  /** Create a session in the agent's workspace. */
  newSession({ cwd, mcpServers = [] }) {
    return this.request(methods.agent.session.new, { cwd, mcpServers })
  }

  /** Load a persisted session (replays history as session/update). */
  loadSession({ sessionId, cwd, mcpServers = [] }) {
    return this.request(methods.agent.session.load, { sessionId, cwd, mcpServers })
  }

  /** Reattach a persisted session without replay. */
  resumeSession({ sessionId, cwd, mcpServers = [] }) {
    return this.request(methods.agent.session.resume, { sessionId, cwd, mcpServers })
  }

  /**
   * Submit one prompt; resolves when the turn settles.
   * Accepts either a string `content` or an ordered array of ACP `ContentBlock`s
   * (`blocks`, or an array passed as `content`).
   */
  prompt({ sessionId, content, blocks }) {
    const prompt = Array.isArray(blocks)
      ? blocks
      : Array.isArray(content)
        ? content
        : [{ type: 'text', text: String(content ?? '') }]
    return this.request(methods.agent.session.prompt, {
      sessionId,
      prompt,
    }, { timeoutMs: 0 })
  }

  /** Ask the agent to cancel the in-flight turn. */
  cancel(sessionId) {
    void this.notify(methods.agent.session.cancel, { sessionId }).catch(() => {})
  }

  /** Set one configuration option (model, mode, thought level, ...). */
  setConfigOption({ sessionId, configId, value, type }) {
    return this.request(methods.agent.session.setConfigOption, {
      sessionId,
      configId,
      ...(type === undefined ? {} : { type }),
      value,
    })
  }

  /** Set a session mode (deprecated in favor of config options). */
  setMode({ sessionId, modeId }) {
    return this.request(methods.agent.session.setMode, { sessionId, modeId })
  }

  /** Close one session on the agent side, when supported. */
  closeSession(sessionId) {
    return this.request(methods.agent.session.close, { sessionId }, { timeoutMs: 10_000 })
  }

  /** Close the connection and then the process. */
  async shutdown() {
    if (this.#child === undefined) return
    const child = this.#child
    this.#closed = true
    try { this.#connection?.close() } catch { /* already closed */ }
    try { child.stdin.end() } catch { /* already closed */ }
    const exited = new Promise(resolve => child.once('exit', resolve))
    const timer = setTimeout(() => { try { child.kill('SIGTERM') } catch { /* gone */ } }, 300)
    timer.unref?.()
    await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 1500))])
    clearTimeout(timer)
    if (child.exitCode === null) {
      try { child.kill('SIGKILL') } catch { /* gone */ }
    }
    this.#child = undefined
  }

  async #dispatch(method, params, context) {
    const handler = this.#handlers.get(method)
    if (handler === undefined) {
      if (method === methods.client.session.requestPermission) return permissionResponse(null)
      throw RequestError.methodNotFound(method)
    }
    try {
      return await handler(params, context)
    } catch (error) {
      if (context?.signal?.aborted) {
        if (error instanceof RequestError && error.code === -32800) throw error
        if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') {
          throw RequestError.requestCancelled(context.signal.reason)
        }
      }
      throw rpcErrorOf(method, error)
    }
  }

  #finish(error) {
    if (this.#closed) return
    this.#closed = true
    this.#exitReason = error
    try { this.#connection?.close(error) } catch { /* already closed */ }
    this.emit('exit', { code: this.#child?.exitCode ?? null, signal: this.#child?.signalCode ?? null, error })
  }
}

/** Read a text-file request from an ACP agent relative to one workspace root. */
export async function readTextFileWithin(root, path, line, limit) {
  const { readFile } = await import('node:fs/promises')
  const { resolve, isAbsolute } = await import('node:path')
  const target = isAbsolute(path) ? path : resolve(root, path)
  let text
  try {
    text = await readFile(target, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new AcpError(`file not found: ${path}`, { code: -32002, data: { uri: path } })
    }
    throw error
  }
  const lines = text.split('\n')
  const start = Math.max(1, line ?? 1) - 1
  const end = limit === undefined || limit === null ? lines.length : start + limit
  return { content: lines.slice(start, end).join('\n') }
}

/**
 * Write a text-file request from an ACP agent inside one workspace root.
 *
 * Containment is checked on real paths, because macOS workspace roots are
 * commonly reached through a symlinked prefix (`/var` vs `/private/var`) and a
 * lexical `relative()` check would reject a legitimate absolute path.
 */
export async function writeTextFileWithin(root, path, content) {
  const { mkdir, realpath, writeFile } = await import('node:fs/promises')
  const { basename, dirname, isAbsolute, join, relative, resolve } = await import('node:path')
  const rootReal = await realpath(root).catch(() => resolve(root))
  const target = isAbsolute(path) ? path : resolve(rootReal, path)
  let parentReal
  try {
    parentReal = await realpath(dirname(target))
  } catch {
    await mkdir(dirname(target), { recursive: true })
    parentReal = await realpath(dirname(target))
  }
  const realTarget = join(parentReal, basename(target))
  const rel = relative(rootReal, realTarget)
  if (rel === '' || rel === '..' || rel.startsWith('../') || rel.startsWith('..\\') || isAbsolute(rel)) {
    throw new AcpError(`refused to write outside the session workspace: ${path}`, { code: -32602 })
  }
  await mkdir(dirname(realTarget), { recursive: true })
  await writeFile(realTarget, content, 'utf8')
  return {}
}
