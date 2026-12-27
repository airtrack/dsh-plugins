/**
 * Host half of the workspace todo plugin.
 *
 * One JSON document under `<DSH_HOME>/todo/todos.json` (or `config.dataDir`)
 * holds every workspace's list. The browser half talks to it through a single
 * authenticated `POST /todo/api`, and the optional `workspace_todo` tool calls
 * the same operation table, so the UI and the model can never drift apart.
 *
 * The file is shared by every DSH profile (`<DSH_HOME>/todo/todos.json`), so
 * the in-memory document is reused only while the file's identity is
 * unchanged: a request always observes a write committed by another profile,
 * and mutations take an exclusive lock file, re-read under it, then write
 * atomically. That read-modify-write order makes concurrent additions from two
 * profiles survive, where a process-lifetime cache would let the later writer
 * overwrite the other's list. Mutations are also serialized through one local
 * promise chain, and the in-memory copy is replaced only after a write commits,
 * so a failed write never leaves memory ahead of the disk.
 *
 * A workspace's snapshot activity deliberately excludes todo edits: `activeAt`
 * comes from the workspace registry and real session timestamps, while todo
 * edits only feed `lastTodoAt`, the last tie-breaker before the title. Adding a
 * todo therefore never reorders the card grid on its own.
 *
 * @module @local/dsh-todo
 */

import crypto from 'node:crypto'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export const name = 'todo'
/**
 * `connection` is injected for its WebServer admission listener: the todo API
 * route is declared `required`, and without a registered `webserver/authorize`
 * listener the WebServer refuses every request with 503. The todo API itself
 * never calls into `connection`.
 */
export const inject = ['webServer', 'connection']

/** The one browser-facing endpoint. */
const API_ROUTE = '/todo/api'
/** Hard cap for one request body. */
const MAX_BODY_BYTES = 64 * 1024
/** Hard cap for one workspace's list. */
const MAX_TODOS_PER_GROUP = 2000
/** Hard cap for one todo's text, counted in Unicode code points. */
const MAX_TEXT_CHARS = 500
/** Hard cap for a workspace title carried by `add`. */
const MAX_TITLE_CHARS = 200
/** Default lifetime of the session-activity aggregation. */
const DEFAULT_ACTIVITY_CACHE_MS = 30_000
/** Upper bound for `config.activityCacheMs`. */
const MAX_ACTIVITY_CACHE_MS = 10 * 60_000
/** Cancellation budget for `sessionQuery.listSessions()`. */
const SESSION_QUERY_TIMEOUT_MS = 10_000
/** How long a mutation waits for another DSH process's write lock. */
const LOCK_WAIT_MS = 6_000
/** How old a write lock may be before a crashed writer is assumed. */
const LOCK_STALE_MS = 10_000
/** Delay between write-lock attempts. */
const LOCK_RETRY_MS = 40
/** Document format written by this version. */
const DOCUMENT_VERSION = 1

/** One malformed request or state conflict with a status the HTTP layer keeps. */
class ApiError extends Error {
  /**
   * @param {number} status - HTTP status to answer with.
   * @param {string} message - readable reason.
   */
  constructor(status, message) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/**
 * Whether a value names an absolute directory in one of the three forms this
 * plugin accepts: POSIX (`/…`), a Windows drive path (`C:\…` / `C:/…`), or a
 * UNC path (`\\\\server\\share` / `//server/share`).
 * @param {unknown} value - candidate directory path.
 * @returns {boolean} true when the value is an absolute path string.
 */
function isAbsolutePath(value) {
  if (typeof value !== 'string' || value === '') return false
  if (value.startsWith('/')) return true
  if (/^[A-Za-z]:[\\/]/.test(value)) return true
  return value.startsWith('\\\\') || value.startsWith('//')
}

/**
 * Remove trailing directory separators from an absolute path, keeping a
 * filesystem root spelled as the platform spells it. The rest of the string is
 * preserved verbatim so it keeps matching session `cwd` values.
 * @param {string} value - absolute path.
 * @returns {string} the normalized path.
 */
function canonicalKey(value) {
  let key = value
  while (key.length > 1 && /[\\/]$/.test(key) && !/^[A-Za-z]:[\\/]$/.test(key) && key !== '//' && key !== '\\\\') {
    key = key.slice(0, -1)
  }
  return key
}

/**
 * Validate one `key`: an absolute directory path in a form this plugin accepts.
 * @param {unknown} value - raw `key` from a request.
 * @returns {string} the normalized key.
 * @throws {ApiError} when the value is not an absolute path.
 */
function requireKey(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiError(400, 'key must be a non-empty absolute directory path')
  }
  if (!isAbsolutePath(value)) {
    throw new ApiError(400, `key must be an absolute directory path, got ${JSON.stringify(value)}`)
  }
  return canonicalKey(value)
}

/**
 * Normalize one todo text: trim the ends and collapse every internal run of
 * whitespace to a single space, then apply the non-empty and length limits.
 * @param {unknown} value - raw `text`.
 * @returns {string} the normalized text.
 * @throws {ApiError} when the text is missing, empty, or too long.
 */
function requireText(value) {
  if (typeof value !== 'string') throw new ApiError(400, 'text must be a string')
  const text = value.replace(/\s+/gu, ' ').trim()
  if (text === '') throw new ApiError(400, 'text must not be empty')
  const length = [...text].length
  if (length > MAX_TEXT_CHARS) {
    throw new ApiError(400, `text must be at most ${MAX_TEXT_CHARS} characters (got ${length})`)
  }
  return text
}

/**
 * Normalize an optional workspace title sent with `add`.
 * @param {unknown} value - raw `title`.
 * @returns {string | undefined} the title, or undefined when it was omitted.
 * @throws {ApiError} when a provided title is not a usable string.
 */
function optionalTitle(value) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new ApiError(400, 'title must be a string')
  const title = value.replace(/\s+/gu, ' ').trim()
  if (title === '') return undefined
  const length = [...title].length
  if (length > MAX_TITLE_CHARS) {
    throw new ApiError(400, `title must be at most ${MAX_TITLE_CHARS} characters (got ${length})`)
  }
  return title
}

/**
 * Require a todo id.
 * @param {unknown} value - raw `id`.
 * @returns {string} the id.
 * @throws {ApiError} when it is not a non-empty string.
 */
function requireId(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiError(400, 'id must be a non-empty todo id')
  }
  return value
}

/**
 * Read an optional timestamp as epoch milliseconds.
 * @param {unknown} value - number or ISO-8601 string.
 * @returns {number | undefined} the epoch milliseconds, or undefined.
 */
function toMillis(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value !== '') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

/**
 * Whether a value is a plain (non-array, non-null) object.
 * @param {unknown} value - candidate.
 * @returns {boolean} true for plain objects.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Sleep one bounded moment between lock attempts. */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** An empty on-disk document. */
function emptyDocument() {
  return { version: DOCUMENT_VERSION, groups: {} }
}

/**
 * Build the last path segment used when a workspace has no title anywhere.
 * @param {string} key - absolute workspace directory.
 * @returns {string} a display title.
 */
function baseName(key) {
  const trimmed = key.replace(/[\\/]+$/, '')
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  const name = index >= 0 ? trimmed.slice(index + 1) : trimmed
  return name === '' ? key : name
}

/**
 * Mint one todo id in the documented `t-<ts36>-<rand>` form.
 * @param {number} now - creation instant.
 * @returns {string} a new id.
 */
function createTodoId(now) {
  return `t-${now.toString(36)}-${crypto.randomBytes(4).toString('hex')}`
}

/**
 * Keep a stored todo only when its fields are coherent; this is a defensive
 * read of a document this plugin wrote, never a reinterpretation of another
 * format (a version mismatch backs the file up instead).
 * @param {unknown} raw - stored todo.
 * @returns {object | undefined} the normalized todo.
 */
function normalizeStoredTodo(raw) {
  if (!isPlainObject(raw)) return undefined
  if (typeof raw.id !== 'string' || raw.id === '') return undefined
  if (typeof raw.title !== 'string' || raw.title === '') return undefined
  const createdAt = toMillis(raw.createdAt) ?? 0
  const updatedAt = toMillis(raw.updatedAt) ?? createdAt
  const done = raw.done === true
  const doneAt = done ? (toMillis(raw.doneAt) ?? updatedAt) : null
  return { id: raw.id, title: raw.title, done, createdAt, updatedAt, doneAt }
}

/**
 * Normalize one stored group, dropping entries that do not carry their own
 * identity. The group key itself is taken from the map key.
 * @param {unknown} raw - stored group.
 * @param {string} key - its absolute directory key.
 * @returns {object | undefined} the normalized group.
 */
function normalizeStoredGroup(raw, key) {
  if (!isPlainObject(raw)) return undefined
  if (raw.path !== undefined && raw.path !== key) return undefined
  const todos = []
  if (Array.isArray(raw.todos)) {
    for (const candidate of raw.todos) {
      const todo = normalizeStoredTodo(candidate)
      if (todo !== undefined) todos.push(todo)
    }
  }
  return {
    path: key,
    title: typeof raw.title === 'string' && raw.title.trim() !== '' ? raw.title : baseName(key),
    updatedAt: toMillis(raw.updatedAt) ?? 0,
    todos,
  }
}

/**
 * Normalize a parsed document into the in-memory shape.
 * @param {object} parsed - version-validated parsed JSON.
 * @returns {{version: number, groups: Record<string, object>}} the document.
 */
function normalizeDocument(parsed) {
  const groups = Object.create(null)
  for (const [key, raw] of Object.entries(parsed.groups)) {
    if (!isAbsolutePath(key)) continue
    const group = normalizeStoredGroup(raw, key)
    if (group !== undefined) groups[key] = group
  }
  return { version: DOCUMENT_VERSION, groups }
}

/**
 * Sort one list for display: unfinished first, then most recently touched
 * first inside each bucket.
 * @param {readonly object[]} todos - one workspace's todos.
 * @returns {object[]} a new, sorted array.
 */
function sortTodos(todos) {
  return [...todos].sort((left, right) => {
    if (left.done !== right.done) return left.done ? 1 : -1
    const leftTime = left.updatedAt ?? left.createdAt ?? 0
    const rightTime = right.updatedAt ?? right.createdAt ?? 0
    if (leftTime !== rightTime) return rightTime - leftTime
    return (right.createdAt ?? 0) - (left.createdAt ?? 0)
  })
}

/**
 * The documented display order: live sessions first, then registered
 * workspaces, then recent activity, pending count, todo edits, and title.
 * @param {object} left - one public group.
 * @param {object} right - another public group.
 * @returns {number} comparator result.
 */
function compareGroups(left, right) {
  if (left.live !== right.live) return left.live ? -1 : 1
  if (left.registered !== right.registered) return left.registered ? -1 : 1
  if (left.activeAt !== right.activeAt) return right.activeAt - left.activeAt
  if (left.pending !== right.pending) return right.pending - left.pending
  if (left.lastTodoAt !== right.lastTodoAt) return right.lastTodoAt - left.lastTodoAt
  if (left.title === right.title) return left.key < right.key ? -1 : left.key > right.key ? 1 : 0
  return left.title < right.title ? -1 : 1
}

/**
 * Resolve the storage directory: `config.dataDir` when supplied, otherwise
 * `<DSH_HOME>/todo` (`~/.dsh/todo` without DSH_HOME).
 * @param {unknown} configured - raw `config.dataDir`.
 * @returns {string} the absolute data directory.
 */
function resolveDataDir(configured) {
  if (typeof configured === 'string' && configured.trim() !== '') return path.resolve(configured)
  const home = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== ''
    ? process.env.DSH_HOME
    : path.join(os.homedir(), '.dsh')
  return path.resolve(home, 'todo')
}

/**
 * Resolve the activity cache lifetime.
 * @param {unknown} configured - raw `config.activityCacheMs`.
 * @returns {number} milliseconds, clamped to a sane range.
 */
function resolveCacheMs(configured) {
  if (typeof configured !== 'number' || !Number.isFinite(configured)) return DEFAULT_ACTIVITY_CACHE_MS
  return Math.min(Math.max(Math.round(configured), 0), MAX_ACTIVITY_CACHE_MS)
}

/**
 * Answer one request with JSON, tolerating a client that already hung up.
 * @param {import('node:http').ServerResponse} response - the response.
 * @param {number} status - HTTP status.
 * @param {unknown} payload - lossless JSON payload.
 * @param {Record<string, string>} [headers] - extra response headers.
 */
function sendJson(response, status, payload, headers = {}) {
  if (response.headersSent || response.writableEnded) {
    try {
      response.end()
    } catch {
      // The socket is already gone; nothing to flush.
    }
    return
  }
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
    ...headers,
  })
  response.end(body)
}

/**
 * Read, size-limit, and parse a JSON object request body.
 * @param {import('node:http').IncomingMessage} request - the request.
 * @returns {Promise<Record<string, unknown>>} the parsed object.
 * @throws {ApiError} for oversize, malformed, or non-object bodies.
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
      const text = Buffer.concat(chunks).toString('utf8')
      if (text.trim() === '') {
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
      if (!isPlainObject(parsed)) {
        reject(new ApiError(400, 'request body must be a JSON object'))
        return
      }
      resolve(parsed)
    })
  })
}

/**
 * Register the workspace todo Host half.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context carrying `webServer` and `connection`.
 * @param {object} [rawConfig] - row configuration.
 * @param {string} [rawConfig.dataDir] - storage directory; defaults to `<DSH_HOME>/todo`.
 * @param {number} [rawConfig.activityCacheMs] - session-activity cache lifetime.
 */
export function apply(ctx, rawConfig = {}) {
  const config = isPlainObject(rawConfig) ? rawConfig : {}
  const dataDir = resolveDataDir(config.dataDir)
  const filePath = path.join(dataDir, 'todos.json')
  const activityCacheMs = resolveCacheMs(config.activityCacheMs)

  /** The published in-memory document, refreshed whenever the file changed. */
  let document = null
  /** Fingerprint of the file generation `document` was read from; null when absent. */
  let baseline = null
  /** Tail of the in-process mutation queue; each task settles before the next starts. */
  let mutationTail = Promise.resolve()
  /** Cached session aggregation. */
  let activityCache = null
  /** In-flight aggregation rebuild. */
  let activityInFlight = null
  /** Monotonic part of atomic temporary file names. */
  let writeSequence = 0

  /**
   * Move an unusable document aside so the plugin starts empty without
   * destroying what was on disk.
   * @param {'.unreadable' | '.incompatible'} suffix - why the file is set aside.
   */
  async function backupUnusable(suffix) {
    const target = `${filePath}${suffix}-${Date.now()}`
    try {
      await fsp.rename(filePath, target)
      ctx.logger?.warn?.(`todo: moved unusable store to ${target}`)
    } catch (error) {
      ctx.logger?.warn?.(`todo: could not move an unusable store aside (${suffix})`, error)
    }
  }

  /**
   * Stat the store file, distinguishing absence from a failed stat so a
   * transient error never discards a usable in-memory document.
   * @returns {Promise<import('node:fs').Stats | undefined | null>} stats, undefined when absent, null on error.
   */
  async function statStore() {
    try {
      return await fsp.stat(filePath)
    } catch (error) {
      return error?.code === 'ENOENT' ? undefined : null
    }
  }

  /**
   * One cheap identity for the on-disk generation. Writers replace the file by
   * rename, so the inode changes even when mtime and size do not.
   * @param {import('node:fs').Stats} stat - file stats.
   * @returns {{mtimeMs: number, size: number, ino: number}} the fingerprint.
   */
  function fingerprintOf(stat) {
    return { mtimeMs: stat.mtimeMs, size: stat.size, ino: stat.ino }
  }

  /**
   * @param {{mtimeMs: number, size: number, ino: number} | null} left - fingerprint.
   * @param {{mtimeMs: number, size: number, ino: number} | null} right - fingerprint.
   * @returns {boolean} whether both describe the same file generation.
   */
  function sameFingerprint(left, right) {
    return left !== null && right !== null
      && left.mtimeMs === right.mtimeMs && left.size === right.size && left.ino === right.ino
  }

  /**
   * Parse and validate one generation's text, backing up a file this version
   * cannot use instead of half interpreting it.
   * @param {string} text - file contents.
   * @returns {Promise<object | null>} the document, or null when the file was set aside.
   */
  async function parseDocument(text) {
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch {
      await backupUnusable('.incompatible')
      return null
    }
    if (!isPlainObject(parsed) || parsed.version !== DOCUMENT_VERSION || !isPlainObject(parsed.groups)) {
      await backupUnusable('.incompatible')
      return null
    }
    return normalizeDocument(parsed)
  }

  /**
   * Read one stable generation of the document. Writers rename a complete file
   * into place, so a read that starts and ends on the same fingerprint saw a
   * whole generation; a generation that changed mid-read is retried.
   * @returns {Promise<{document: object, baseline: object | null}>} the loaded state.
   */
  async function readStableDocument() {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const before = await statStore()
      if (before === undefined) return { document: emptyDocument(), baseline: null }
      if (before === null) {
        await backupUnusable('.unreadable')
        return { document: emptyDocument(), baseline: null }
      }
      let text
      try {
        text = await fsp.readFile(filePath, 'utf8')
      } catch (error) {
        if (error?.code === 'ENOENT') {
          await delay(15)
          continue
        }
        await backupUnusable('.unreadable')
        return { document: emptyDocument(), baseline: null }
      }
      const after = await statStore()
      if (after === undefined) {
        await delay(15)
        continue
      }
      if (after === null) {
        await backupUnusable('.unreadable')
        return { document: emptyDocument(), baseline: null }
      }
      if (!sameFingerprint(fingerprintOf(before), fingerprintOf(after))) {
        await delay(15)
        continue
      }
      const parsed = await parseDocument(text)
      if (parsed === null) return { document: emptyDocument(), baseline: null }
      return { document: parsed, baseline: fingerprintOf(after) }
    }
    // A writer kept replacing the file through every attempt: use one last
    // complete read and let the next request revalidate again.
    let text
    try {
      text = await fsp.readFile(filePath, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return { document: emptyDocument(), baseline: null }
      await backupUnusable('.unreadable')
      return { document: emptyDocument(), baseline: null }
    }
    const parsed = await parseDocument(text)
    return parsed === null
      ? { document: emptyDocument(), baseline: null }
      : { document: parsed, baseline: null }
  }

  /**
   * The current document. Memory is reused only while the file's identity is
   * unchanged, so a write by another DSH profile becomes visible on the next
   * request instead of hiding behind a process-lifetime cache.
   * @param {{force?: boolean}} [options] - force a disk read even when memory matches.
   * @returns {Promise<object>} the document.
   */
  async function currentDocument(options = {}) {
    if (document !== null && options.force !== true) {
      const stat = await statStore()
      if (stat === undefined) {
        // Another profile removed the store: converge on the empty document.
        document = emptyDocument()
        baseline = null
        return document
      }
      if (stat === null) return document
      if (sameFingerprint(fingerprintOf(stat), baseline)) return document
    }
    const loaded = await readStableDocument()
    document = loaded.document
    baseline = loaded.baseline
    return document
  }

  /**
   * Write one document atomically: a sibling temporary file, then a rename
   * over the target.
   * @param {object} next - the document to persist.
   * @returns {Promise<void>} resolves after the rename.
   */
  async function persist(next) {
    await fsp.mkdir(dataDir, { recursive: true })
    writeSequence += 1
    const temporary = `${filePath}.tmp-${process.pid}-${writeSequence}`
    try {
      await fsp.writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
      await fsp.rename(temporary, filePath)
    } catch (error) {
      await fsp.rm(temporary, { force: true }).catch(() => {})
      throw error
    }
  }

  /**
   * Run one task after every earlier local mutation settled. A failed task
   * never blocks the queue.
   * @template T
   * @param {() => Promise<T>} task - the mutation task.
   * @returns {Promise<T>} the task's result.
   */
  function serialize(task) {
    const run = mutationTail.then(task, task)
    mutationTail = run.then(() => {}, () => {})
    return run
  }

  /**
   * Take the cross-process write lock. Every DSH profile's plugin writes the
   * same document, so a mutation re-reads under this lock and cannot overwrite
   * a sibling instance's committed change.
   * @returns {Promise<() => Promise<void>>} the release function.
   */
  async function acquireLock() {
    const lockPath = `${filePath}.lock`
    const deadline = Date.now() + LOCK_WAIT_MS
    for (;;) {
      const token = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`
      try {
        const handle = await fsp.open(lockPath, 'wx', 0o600)
        try {
          await handle.writeFile(JSON.stringify({ pid: process.pid, time: Date.now(), token }))
        } finally {
          await handle.close()
        }
        return async () => {
          try {
            const current = JSON.parse(await fsp.readFile(lockPath, 'utf8'))
            if (current?.token !== token) return
            await fsp.rm(lockPath, { force: true })
          } catch {
            // The lock is already gone or was replaced; nothing to release.
          }
        }
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error
      }
      let lockStat
      try {
        lockStat = await fsp.stat(lockPath)
      } catch (error) {
        if (error?.code === 'ENOENT') continue
        lockStat = undefined
      }
      if (lockStat !== undefined && Date.now() - lockStat.mtimeMs > LOCK_STALE_MS) {
        // A crashed writer left the lock behind; remove it and try again.
        await fsp.rm(lockPath, { force: true }).catch(() => {})
        continue
      }
      if (Date.now() >= deadline) {
        throw new ApiError(503, 'another DSH instance is updating the todo store; try again shortly')
      }
      await delay(LOCK_RETRY_MS)
    }
  }

  /**
   * Run one mutation against the shared store under the cross-process lock.
   * @template T
   * @param {() => Promise<T>} task - locked work.
   * @returns {Promise<T>} the task's result.
   */
  async function withStoreLock(task) {
    await fsp.mkdir(dataDir, { recursive: true })
    const release = await acquireLock()
    try {
      return await task()
    } finally {
      await release()
    }
  }

  /**
   * Clone, edit, atomically persist, then publish. A mutator returning `false`
   * asks to skip the write when it made no change. The read happens under the
   * cross-process lock, so two profiles adding at once both survive.
   * @param {(draft: object) => unknown} mutator - edits the cloned document.
   * @returns {Promise<unknown>} the mutator's return value.
   */
  function mutate(mutator) {
    return serialize(() => withStoreLock(async () => {
      const current = await currentDocument({ force: true })
      const draft = structuredClone(current)
      const outcome = mutator(draft)
      if (outcome === false) return undefined
      await persist(draft)
      document = draft
      const stat = await statStore()
      baseline = stat === undefined || stat === null ? null : fingerprintOf(stat)
      return outcome
    }))
  }

  /**
   * Live sessions from the in-memory store; absent service or a throwing list
   * degrades to no live sessions.
   * @returns {object[]} live sessions.
   */
  function listLiveSessions() {
    const sessions = ctx.get('sessions')
    if (sessions === undefined || typeof sessions.list !== 'function') return []
    try {
      const list = sessions.list()
      return Array.isArray(list) ? list : []
    } catch (error) {
      ctx.logger?.debug?.('todo: sessions.list failed; live activity is unavailable', error)
      return []
    }
  }

  /**
   * Persisted + live session records, with a bounded cancellation budget so a
   * slow corpus never holds the snapshot open.
   * @returns {Promise<object[]>} session records.
   */
  async function listSessionRecords() {
    const query = ctx.get('sessionQuery')
    if (query === undefined || typeof query.listSessions !== 'function') return []
    try {
      const signal = AbortSignal.timeout(SESSION_QUERY_TIMEOUT_MS)
      const records = await query.listSessions(signal)
      return Array.isArray(records) ? records : []
    } catch (error) {
      ctx.logger?.debug?.('todo: sessionQuery.listSessions failed; activity falls back to live sessions', error)
      return []
    }
  }

  /**
   * Build the session aggregation: every live or persisted session by id,
   * per-canonical-cwd session lists, and the raw cwd seen for each session id
   * (used to map session cwd spellings onto the canonical workspace path).
   * @returns {Promise<{byId: Map<string, object>, byKey: Map<string, Array<{id: string, info: object}>>, sessionCwd: Map<string, string>}>} the aggregation.
   */
  async function readActivity() {
    const sessionsById = new Map()
    for (const session of listLiveSessions()) {
      const id = session?.id
      if (typeof id !== 'string' || id === '') continue
      sessionsById.set(id, {
        cwd: session.header?.cwd,
        createdAt: toMillis(session.header?.createdAt),
        live: true,
      })
    }
    for (const record of await listSessionRecords()) {
      const id = record?.header?.id
      if (typeof id !== 'string' || id === '') continue
      const existing = sessionsById.get(id)
      sessionsById.set(id, {
        cwd: typeof record.header?.cwd === 'string' ? record.header.cwd : existing?.cwd,
        createdAt: toMillis(record.header?.createdAt) ?? existing?.createdAt,
        live: existing?.live === true || record.live === true,
      })
    }
    const byKey = new Map()
    const sessionCwd = new Map()
    for (const [id, info] of sessionsById) {
      if (typeof info.cwd !== 'string' || info.cwd === '') continue
      sessionCwd.set(id, info.cwd)
      const key = isAbsolutePath(info.cwd) ? canonicalKey(info.cwd) : info.cwd
      let entries = byKey.get(key)
      if (entries === undefined) {
        entries = []
        byKey.set(key, entries)
      }
      entries.push({ id, info })
    }
    return { byId: sessionsById, byKey, sessionCwd }
  }

  /**
   * The aggregation, rebuilt at most once per `activityCacheMs`.
   * @returns {Promise<{byId: Map<string, object>, byKey: Map<string, Array<{id: string, info: object}>>, sessionCwd: Map<string, string>}>} the aggregation.
   */
  function collectActivity() {
    if (activityCache !== null && Date.now() < activityCache.expiresAt) {
      return Promise.resolve(activityCache.value)
    }
    if (activityInFlight !== null) return activityInFlight
    activityInFlight = readActivity().then((value) => {
      activityCache = { value, expiresAt: Date.now() + activityCacheMs }
      activityInFlight = null
      return value
    }, (error) => {
      activityInFlight = null
      throw error
    })
    return activityInFlight
  }

  /**
   * Resolve one workspace entry's main directory and environment update time.
   * DSH 0.4 moved directories off `Workspace.path` into the owned environment
   * (`workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`);
   * fall back to `entry.path` for older hosts and test doubles.
   * @param {object} registry - `workspaceRegistry` service.
   * @param {unknown} entry - one item from `workspaceRegistry.list()`.
   * @returns {{workspace: object, path: string, envUpdatedAt?: number} | null} resolved entry.
   */
  function resolveWorkspaceEntry(registry, entry) {
    if (!isPlainObject(entry)) return null
    let directory
    let envUpdatedAt
    const envId = entry.defaultEnvironmentId
    const environments = registry.environments
    if (typeof envId === 'string' && envId !== '' && environments !== undefined) {
      if (typeof environments.mainDirectory === 'function') {
        try {
          directory = environments.mainDirectory(envId)
        } catch (error) {
          ctx.logger?.debug?.(`todo: could not read mainDirectory for workspace ${entry.id ?? ''}`, error)
        }
      }
      if (typeof environments.get === 'function') {
        try {
          const environment = environments.get(envId)
          envUpdatedAt = toMillis(environment?.updatedAt)
          if ((typeof directory !== 'string' || directory === '')
            && Array.isArray(environment?.resources)
            && typeof environment.resources[0]?.path === 'string') {
            directory = environment.resources[0].path
          }
        } catch (error) {
          ctx.logger?.debug?.(`todo: could not read environment for workspace ${entry.id ?? ''}`, error)
        }
      }
    }
    if ((typeof directory !== 'string' || directory === '') && typeof entry.path === 'string') {
      directory = entry.path
    }
    if (typeof directory !== 'string' || !isAbsolutePath(directory)) return null
    return { workspace: entry, path: directory, envUpdatedAt }
  }

  /**
   * Registered workspaces with resolved main directories; an absent registry yields none.
   * @returns {Array<{workspace: object, path: string, envUpdatedAt?: number}>} resolved workspace records.
   */
  function readWorkspaces() {
    const registry = ctx.get('workspaceRegistry')
    if (registry === undefined || typeof registry.list !== 'function') return []
    try {
      const list = registry.list()
      if (!Array.isArray(list)) return []
      const resolved = []
      for (const entry of list) {
        const item = resolveWorkspaceEntry(registry, entry)
        if (item !== null) resolved.push(item)
      }
      return resolved
    } catch (error) {
      ctx.logger?.debug?.('todo: workspaceRegistry.list failed; only stored workspaces are listed', error)
      return []
    }
  }

  /**
   * Summarize session activity for one group by combining the workspace's
   * accounted sessions with any unaccounted sessions whose cwd matches `key`.
   * @param {object} activity - result of `readActivity()`.
   * @param {string} key - canonical workspace directory path.
   * @param {readonly string[]} sessionIds - sessions accounted by this workspace.
   * @param {ReadonlySet<string>} accounted - sessions accounted by any registered workspace.
   * @returns {{count: number, latest: number, live: boolean}} aggregated bucket.
   */
  function summarizeBucket(activity, key, sessionIds, accounted) {
    const seen = new Set()
    let latest = 0
    let live = false
    for (const sessionId of sessionIds) {
      if (typeof sessionId !== 'string' || sessionId === '' || seen.has(sessionId)) continue
      const info = activity.byId.get(sessionId)
      if (info === undefined) continue
      seen.add(sessionId)
      latest = Math.max(latest, info.createdAt ?? 0)
      live = live || info.live === true
    }
    for (const { id, info } of activity.byKey.get(key) ?? []) {
      if (seen.has(id) || accounted.has(id)) continue
      seen.add(id)
      latest = Math.max(latest, info.createdAt ?? 0)
      live = live || info.live === true
    }
    return { count: seen.size, latest, live }
  }

  /**
   * One public group for a registered or stored workspace.
   * @param {object} input - group sources.
   * @returns {object} the public group.
   */
  function buildGroup(input) {
    const { key, stored, workspace, envUpdatedAt, extraUpdatedAt, sessionIds: mergedSessionIds, bucket } = input
    const registered = workspace !== undefined
    const workspaceCreatedAt = toMillis(workspace?.createdAt)
    const workspaceUpdatedAt = Math.max(
      toMillis(workspace?.updatedAt) ?? 0,
      envUpdatedAt ?? 0,
      extraUpdatedAt ?? 0,
    )
    const sessionIds = mergedSessionIds ?? (Array.isArray(workspace?.sessionIds) ? workspace.sessionIds : [])
    const pending = stored === undefined ? 0 : stored.todos.reduce((total, todo) => total + (todo.done ? 0 : 1), 0)
    const total = stored === undefined ? 0 : stored.todos.length
    const lastTodoAt = stored === undefined ? 0 : stored.updatedAt
    const sessionCount = Math.max(bucket?.count ?? 0, sessionIds.length)
    const earliestTodo = stored === undefined
      ? 0
      : stored.todos.reduce((earliest, todo) => (earliest === 0 || todo.createdAt < earliest ? todo.createdAt : earliest), 0)
    return {
      key,
      workspaceId: workspace?.id ?? null,
      title: registered
        ? (typeof workspace.title === 'string' && workspace.title.trim() !== '' ? workspace.title : (stored?.title ?? baseName(key)))
        : (stored?.title ?? baseName(key)),
      path: key,
      registered,
      pending,
      done: total - pending,
      total,
      createdAt: registered ? (workspaceCreatedAt ?? earliestTodo) : earliestTodo,
      lastTodoAt,
      sessionCount,
      live: bucket?.live === true,
      // Todo edits never move `activeAt`; they only feed `lastTodoAt`.
      activeAt: registered
        ? Math.max(workspaceUpdatedAt, bucket?.latest ?? 0)
        : lastTodoAt,
      todos: stored === undefined ? [] : sortTodos(stored.todos),
    }
  }

  /**
   * Build the complete snapshot the browser and the tool consume.
   * @returns {Promise<object>} the snapshot.
   */
  async function buildSnapshot() {
    const now = Date.now()
    const [activity, current] = await Promise.all([collectActivity(), currentDocument()])
    const groupsByKey = new Map()
    const aliases = Object.create(null)
    const workspacesByKey = new Map()
    const accounted = new Set()

    for (const entry of readWorkspaces()) {
      const key = canonicalKey(entry.path)
      const sessionIds = Array.isArray(entry.workspace.sessionIds)
        ? entry.workspace.sessionIds.filter(id => typeof id === 'string' && id !== '')
        : []
      for (const sessionId of sessionIds) accounted.add(sessionId)
      const existing = workspacesByKey.get(key)
      if (existing === undefined) {
        workspacesByKey.set(key, {
          workspace: entry.workspace,
          envUpdatedAt: entry.envUpdatedAt,
          extraUpdatedAt: 0,
          sessionIds: new Set(sessionIds),
        })
      } else {
        // Several workspaces may share a main directory in DSH 0.4; keep the
        // first in registry order (matching `resolveByPath`) and fold in any
        // extra session activity/aliases for the shared directory key.
        existing.envUpdatedAt = Math.max(existing.envUpdatedAt ?? 0, entry.envUpdatedAt ?? 0)
        existing.extraUpdatedAt = Math.max(existing.extraUpdatedAt, toMillis(entry.workspace.updatedAt) ?? 0)
        for (const sessionId of sessionIds) existing.sessionIds.add(sessionId)
      }
    }

    for (const [key, entry] of workspacesByKey) {
      const sessionIds = [...entry.sessionIds]
      const stored = current.groups[key]
      const bucket = summarizeBucket(activity, key, sessionIds, accounted)
      groupsByKey.set(key, buildGroup({
        key,
        stored,
        workspace: entry.workspace,
        envUpdatedAt: entry.envUpdatedAt,
        extraUpdatedAt: entry.extraUpdatedAt,
        sessionIds,
        bucket,
      }))
      for (const sessionId of sessionIds) {
        const cwd = activity.sessionCwd.get(sessionId)
        if (typeof cwd === 'string' && cwd !== '' && cwd !== key) aliases[cwd] = key
      }
    }

    for (const [key, stored] of Object.entries(current.groups)) {
      if (groupsByKey.has(key)) continue
      const bucket = summarizeBucket(activity, key, [], accounted)
      groupsByKey.set(key, buildGroup({ key, stored, workspace: undefined, bucket }))
    }

    const ordered = [...groupsByKey.values()].sort(compareGroups)
    const groups = Object.create(null)
    let pendingTotal = 0
    for (const group of ordered) {
      groups[group.key] = group
      pendingTotal += group.pending
    }
    return {
      now,
      pendingTotal,
      order: ordered.map(group => group.key),
      groups,
      aliases,
    }
  }

  /** The shared operation table: the HTTP route and the agent tool both call it. */
  const operations = {
    /**
     * Return the complete snapshot.
     * @returns {Promise<object>} the snapshot.
     */
    async state() {
      return buildSnapshot()
    },

    /**
     * Add one todo to a workspace, creating the group on first use.
     * @param {object} params - `key`, `text`, optional `title`.
     * @returns {Promise<object>} the new snapshot.
     */
    async add(params) {
      const key = requireKey(params.key)
      const text = requireText(params.text)
      const title = optionalTitle(params.title)
      await mutate((draft) => {
        let group = draft.groups[key]
        if (group === undefined) {
          group = { path: key, title: title ?? baseName(key), updatedAt: 0, todos: [] }
          draft.groups[key] = group
        } else if (title !== undefined) {
          group.title = title
        }
        if (group.todos.length >= MAX_TODOS_PER_GROUP) {
          throw new ApiError(400, `a workspace may hold at most ${MAX_TODOS_PER_GROUP} todos`)
        }
        const now = Date.now()
        group.todos.push({
          id: createTodoId(now),
          title: text,
          done: false,
          createdAt: now,
          updatedAt: now,
          doneAt: null,
        })
        group.updatedAt = now
      })
      return buildSnapshot()
    },

    /**
     * Replace one todo's text.
     * @param {object} params - `key`, `id`, `text`.
     * @returns {Promise<object>} the new snapshot.
     */
    async update(params) {
      const key = requireKey(params.key)
      const id = requireId(params.id)
      const text = requireText(params.text)
      await mutate((draft) => {
        const group = draft.groups[key]
        if (group === undefined) throw new ApiError(404, `no todo list is stored for ${key}`)
        const todo = group.todos.find(entry => entry.id === id)
        if (todo === undefined) throw new ApiError(404, 'the todo no longer exists')
        const now = Date.now()
        todo.title = text
        todo.updatedAt = now
        group.updatedAt = now
      })
      return buildSnapshot()
    },

    /**
     * Set one todo's completion state.
     * @param {object} params - `key`, `id`, `done`.
     * @returns {Promise<object>} the new snapshot.
     */
    async toggle(params) {
      const key = requireKey(params.key)
      const id = requireId(params.id)
      if (typeof params.done !== 'boolean') throw new ApiError(400, 'done must be a boolean')
      const done = params.done
      await mutate((draft) => {
        const group = draft.groups[key]
        if (group === undefined) throw new ApiError(404, `no todo list is stored for ${key}`)
        const todo = group.todos.find(entry => entry.id === id)
        if (todo === undefined) throw new ApiError(404, 'the todo no longer exists')
        const now = Date.now()
        todo.done = done
        todo.doneAt = done ? now : null
        todo.updatedAt = now
        group.updatedAt = now
      })
      return buildSnapshot()
    },

    /**
     * Delete one todo.
     * @param {object} params - `key`, `id`.
     * @returns {Promise<object>} the new snapshot.
     */
    async remove(params) {
      const key = requireKey(params.key)
      const id = requireId(params.id)
      await mutate((draft) => {
        const group = draft.groups[key]
        if (group === undefined) throw new ApiError(404, `no todo list is stored for ${key}`)
        const index = group.todos.findIndex(entry => entry.id === id)
        if (index < 0) throw new ApiError(404, 'the todo no longer exists')
        group.todos.splice(index, 1)
        group.updatedAt = Date.now()
      })
      return buildSnapshot()
    },

    /**
     * Drop every completed todo of one workspace.
     * @param {object} params - `key`.
     * @returns {Promise<object>} the new snapshot.
     */
    async clearDone(params) {
      const key = requireKey(params.key)
      await mutate((draft) => {
        const group = draft.groups[key]
        if (group === undefined) throw new ApiError(404, `no todo list is stored for ${key}`)
        const kept = group.todos.filter(todo => !todo.done)
        if (kept.length === group.todos.length) return false
        group.todos = kept
        group.updatedAt = Date.now()
        return true
      })
      return buildSnapshot()
    },
  }

  /**
   * Dispatch one `{ op, … }` config through the shared operation table.
   * @param {Record<string, unknown>} body - request body or tool arguments.
   * @returns {Promise<object>} the operation's snapshot.
   * @throws {ApiError} for unknown ops and invalid input.
   */
  async function dispatch(body) {
    const op = body.op
    if (typeof op !== 'string' || !Object.hasOwn(operations, op)) {
      throw new ApiError(400, `unknown op ${JSON.stringify(op)}; expected one of ${Object.keys(operations).join(', ')}`)
    }
    return operations[op](body)
  }

  /**
   * Answer one admitted API request: enforce POST, parse, dispatch.
   *
   * WebServer's route admission already ran: the route is registered with
   * `auth: 'required'`, so Connection applied its Host/Origin fence and
   * verified the browser credential before this handler was called, and a
   * refused request never reaches it.
   * @param {import('node:http').IncomingMessage} request - the request.
   * @param {import('node:http').ServerResponse} response - the response.
   */
  async function handleRequest(request, response) {
    if ((request.method ?? 'GET').toUpperCase() !== 'POST') {
      sendJson(response, 405, { ok: false, message: 'only POST is supported' }, { allow: 'POST' })
      return
    }
    let body
    try {
      body = await readJsonObject(request)
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 400
      sendJson(response, status, { ok: false, message: error instanceof Error ? error.message : String(error) })
      return
    }
    try {
      const value = await dispatch(body)
      sendJson(response, 200, { ok: true, value })
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 500
      if (!(error instanceof ApiError)) ctx.logger?.warn?.('todo: request failed', error)
      sendJson(response, status, {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: API_ROUTE,
    // The browser credential is checked by Connection's `webserver/authorize`
    // listener, so only a request carrying a live Peer reaches the handler.
    auth: 'required',
    handler: (request, response) => {
      handleRequest(request, response).catch((error) => {
        ctx.logger?.warn?.('todo: request handler failed', error)
        sendJson(response, 500, {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        })
      })
    },
  }), 'todo: workspace todo API')

  /**
   * Compact one public group for the model-facing tool result.
   * @param {object} group - public group.
   * @returns {object} a compact group.
   */
  function compactGroup(group) {
    return {
      key: group.key,
      title: group.title,
      path: group.path,
      pending: group.pending,
      done: group.done,
      total: group.total,
      todos: group.todos.map(todo => ({ id: todo.id, title: todo.title, done: todo.done })),
    }
  }

  /**
   * Run one `workspace_todo` action.
   * @param {Record<string, unknown>} args - validated tool arguments.
   * @param {{ agent?: { session?: { header?: { cwd?: string } } } }} exec - execution context.
   * @returns {Promise<object>} the canonical tool value.
   */
  async function runTool(args, exec) {
    const action = args.action
    const defaultCwd = exec?.agent?.session?.header?.cwd
    const rawPath = typeof args.path === 'string' && args.path.trim() !== '' ? args.path : defaultCwd
    if (action === 'list') {
      const snapshot = await buildSnapshot()
      const keys = rawPath === undefined ? snapshot.order : [requireKey(rawPath)]
      return {
        pendingTotal: snapshot.pendingTotal,
        workspaces: keys
          .filter(key => snapshot.groups[key] !== undefined)
          .map(key => compactGroup(snapshot.groups[key])),
      }
    }
    if (action === 'add') {
      if (rawPath === undefined) throw new ApiError(400, 'path is required when the calling session has no cwd')
      const key = requireKey(rawPath)
      const text = requireText(args.text)
      const snapshot = await operations.add({ key, text, title: args.title })
      const group = snapshot.groups[key]
      const added = group === undefined
        ? undefined
        : group.todos
          .filter(todo => todo.title === text)
          .sort((left, right) => right.createdAt - left.createdAt)[0]?.id
      return {
        pendingTotal: snapshot.pendingTotal,
        workspace: group === undefined ? undefined : compactGroup(group),
        added,
      }
    }
    throw new ApiError(400, `unknown action ${JSON.stringify(action)}; expected list or add`)
  }

  ctx.inject(['tools'], (scope) => {
    try {
      scope.effect(() => scope.tools.register({
        name: 'workspace_todo',
        description: 'List or add items on the DSH workspace todo lists. Use it to answer what is left in a workspace or to record a follow-up task the user should see in the Todo panel. `path` is an absolute workspace directory; when omitted, the calling session workspace is used.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {
            action: {
              type: 'string',
              enum: ['list', 'add'],
              description: 'list reads the workspace lists (or one workspace); add appends one todo.',
            },
            path: {
              type: 'string',
              description: 'Absolute workspace directory. Defaults to the calling session workspace.',
            },
            text: {
              type: 'string',
              description: 'Todo text for action=add. Leading/trailing whitespace is trimmed.',
            },
            title: {
              type: 'string',
              description: 'Optional workspace title recorded on first add.',
            },
          },
          required: ['action'],
        },
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: (_args, value) => [{ type: 'text', text: renderToolText(value) }],
        },
        async execute(args, exec) {
          if (!isPlainObject(args)) throw new ApiError(400, 'arguments must be an object')
          if (args.action !== 'list' && args.action !== 'add') {
            throw new ApiError(400, 'action must be "list" or "add"')
          }
          return runTool(args, exec)
        },
      }), 'todo: workspace_todo tool')
    } catch (error) {
      ctx.logger?.warn?.('todo: could not register workspace_todo; the panel still works', error)
    }
  })

  ctx.logger?.debug?.(`todo: workspace lists persist at ${filePath}; activity cache ${activityCacheMs}ms`)
}

/**
 * Render the model-facing text for one `workspace_todo` result.
 * @param {unknown} value - the canonical tool value.
 * @returns {string} a short readable summary.
 */
function renderToolText(value) {
  if (!isPlainObject(value)) return JSON.stringify(value)
  if (Array.isArray(value.workspaces)) {
    const pending = typeof value.pendingTotal === 'number' ? value.pendingTotal : 0
    if (value.workspaces.length === 0) return `No workspace todo list matched. ${pending} pending across all workspaces.`
    const lines = value.workspaces.map((workspace) => {
      const open = Array.isArray(workspace.todos) ? workspace.todos.filter(todo => todo.done !== true) : []
      const body = open.length === 0 ? '(nothing pending)' : open.map(todo => `- ${todo.title}`).join('\n')
      return `${workspace.title} (${workspace.path}) — ${workspace.pending} pending, ${workspace.done} done\n${body}`
    })
    return `${pending} pending across ${value.workspaces.length} workspace(s).\n\n${lines.join('\n\n')}`
  }
  if (isPlainObject(value.workspace)) {
    return `Added a todo to ${value.workspace.title} (${value.workspace.path}); ${value.workspace.pending} pending there now.`
  }
  return JSON.stringify(value)
}

