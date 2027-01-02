/**
 * ACP backend and DSH-session bridge.
 *
 * One `AcpManager` owns:
 *   - the configured external agents (`agents.json`),
 *   - one agent process per backend, multiplexing that backend's sessions,
 *   - the DSH session ↔ ACP session mapping (`sessions.json`),
 *   - translation of ACP `session/update` notifications into the durable
 *     Session events the built-in chat renders,
 *   - the polling state the browser composer reads.
 *
 * ACP sessions stay ordinary DSH sessions: their log, sidebar row, title,
 * search and persistence are the harness's own. The plugin never drives the
 * harness agent loop for them; it appends the same event sequence the loop
 * would have appended, and answers the small operation surface the composer
 * needs through its own HTTP endpoints.
 */

import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AcpConnection, AcpError, permissionResponse, readTextFileWithin, writeTextFileWithin } from './acp.js'
import { applyEditsToChunks, normalizeMarkdownFileLinksWithEdits } from './markdown-links.js'
import { presentToolCall, presentToolResult, stripToolContentImageData } from './tool-presentation.js'

const PLUGIN_ID = 'acp-client'
const TOOL_NAME = 'acp'

/** Request projection target when encoding images for external ACP agents over NDJSON. */
const ACP_PROMPT_IMAGE_TARGET = {
  width: 2048,
  height: 2048,
  maxImageBytes: 4 * 1024 * 1024,
  imageTargetBytes: 1.5 * 1024 * 1024,
}

/** Capabilities advertised during ACP `initialize`. */
const CLIENT_CAPABILITIES = {
  fs: { readTextFile: true, writeTextFile: true },
  session: { configOptions: { boolean: {} } },
}

/**
 * Proxy every external agent receives by default. Local agents that must talk
 * to the network (model APIs, package installs) go through the user's
 * AutoProxy listener; an agent's own `env` entry overrides this.
 */
const DEFAULT_AGENT_PROXY = 'http://127.0.0.1:58080'

/**
 * How long a cancelled ACP prompt may keep the turn open before the plugin
 * closes it locally. ACP has no cancel acknowledgement, and an agent that is
 * waiting on a background task (or is otherwise stuck) may never settle the
 * prompt after `session/cancel`; the user still needs an escape hatch.
 */
const CANCEL_SETTLE_TIMEOUT_MS = 10_000
const SESSION_LOCK_TIMEOUT_MS = 3_000
const SESSION_LOCK_STALE_MS = 10_000
const DETACHED_TOMBSTONE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const TITLE_OSC_SEQUENCE = /(?:\u001B\]|\u009D)(?:(?!\u0007|\u001B\\)[\s\S])*(?:\u0007|\u001B\\|$)/gu
const TITLE_CSI_SEQUENCE = /(?:\u001B\[|\u009B)[0-?]*[ -/]*[@-~]/gu
const TITLE_ESC_SEQUENCE = /\u001B[@-_]/gu
const TITLE_CONTROL_CHARACTER = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu
const TITLE_DIRECTIONAL_CONTROL = /[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/gu

/**
 * Strip terminal/bidirectional controls and collapse whitespace, then truncate
 * within `maxBytes` UTF-8 bytes without splitting a Unicode code point.
 */
function normalizeTitleText(input, maxBytes = 200) {
  const cleaned = String(input ?? '')
    .replace(TITLE_OSC_SEQUENCE, '')
    .replace(TITLE_CSI_SEQUENCE, '')
    .replace(TITLE_ESC_SEQUENCE, '')
    .replace(TITLE_CONTROL_CHARACTER, '')
    .replace(TITLE_DIRECTIONAL_CONTROL, '')
    .replace(/\s+/gu, ' ')
    .trim()
  if (cleaned === '' || Buffer.byteLength(cleaned, 'utf8') <= maxBytes) return cleaned
  let used = 0
  let out = ''
  for (const ch of cleaned) {
    const bytes = Buffer.byteLength(ch, 'utf8')
    if (used + bytes > maxBytes) break
    out += ch
    used += bytes
  }
  return out.trimEnd()
}

let scopeTargetResolver
let scopeTargetLoaded = false

/**
 * Build a routing carrier for `agent/turn-stopping` that reaches root-level
 * observers (such as `workspace-changes`) without waking `agent.ctx`-scoped
 * listeners belonging to the dormant native loop.
 */
async function turnStoppingCarrier(session) {
  if (!scopeTargetLoaded) {
    scopeTargetLoaded = true
    try {
      const mod = await import('@deepseek-ai/dsh-scope')
      if (typeof mod?.scopeTarget === 'function') scopeTargetResolver = mod.scopeTarget
    } catch {
      // Standalone unit tests may omit `@deepseek-ai/dsh-scope`.
    }
  }
  const stub = { session }
  return scopeTargetResolver !== undefined ? scopeTargetResolver(stub, undefined) : stub
}

/** Compose the child environment: proxy defaults first, then the agent's own entries. */
export function agentEnvironment(env = {}) {
  const proxy = DEFAULT_AGENT_PROXY
  return {
    http_proxy: proxy,
    https_proxy: proxy,
    HTTP_PROXY: proxy,
    HTTPS_PROXY: proxy,
    ...env,
  }
}

/** Built-in launch templates offered in the settings page. */
export const EXAMPLE_AGENTS = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    command: 'npx',
    args: ['-y', '@agentclientprotocol/claude-agent-acp'],
    env: {},
    enabled: true,
  },
  {
    id: 'codex',
    name: 'Codex',
    command: 'npx',
    args: ['-y', '@agentclientprotocol/codex-acp'],
    env: {},
    enabled: true,
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    command: 'gemini',
    args: ['--acp'],
    env: {},
    enabled: true,
  },
  {
    id: 'opencode',
    name: 'opencode',
    command: 'opencode',
    args: ['acp'],
    env: {},
    enabled: true,
  },
]

/** The one-line text a prompt's content blocks reduce to. */
function textOfContent(content) {
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block !== null && typeof block === 'object' && block.type === 'text')
    .map(block => block.text)
    .join('\n\n')
    .trim()
}

/** Convert ACP select options (flat or grouped) into one flat list. */
function flattenSelectOptions(options) {
  const out = []
  for (const entry of Array.isArray(options) ? options : []) {
    if (entry !== null && typeof entry === 'object' && Array.isArray(entry.options)) {
      for (const child of entry.options) {
        if (child !== null && typeof child === 'object') {
          out.push({ value: String(child.value), name: String(child.name ?? child.value), group: String(entry.group ?? entry.name ?? '') })
        }
      }
    } else if (entry !== null && typeof entry === 'object') {
      out.push({ value: String(entry.value), name: String(entry.name ?? entry.value), group: '' })
    }
  }
  return out
}

/** Build one compact `text-chunks`/`reasoning-chunks` stream record. */
function streamRecord(type, chunks, index) {
  const texts = chunks.map(chunk => chunk.text)
  const dt = []
  for (let position = 1; position < chunks.length; position += 1) {
    dt.push(Math.max(0, chunks[position].time - chunks[position - 1].time))
  }
  return { type, time0: chunks[0].time, index, dt, texts }
}

/** Live reasoning keeps block 0 and text block 1, so the two streams cannot overwrite each other. */
const LIVE_REASONING_BLOCK = 0
const LIVE_TEXT_BLOCK = 1

/** Text (or placeholder) extracted from one ACP content block. */
function chunkTextOf(content) {
  if (content === null || typeof content !== 'object') return ''
  if (content.type === 'text') return String(content.text ?? '')
  if (content.type === 'image') return `[image: ${content.mimeType ?? 'unknown'}]`
  if (content.type === 'audio') return `[audio: ${content.mimeType ?? 'unknown'}]`
  if (content.type === 'resource_link') return `[resource: ${content.name ?? content.uri ?? 'link'}]`
  if (content.type === 'resource') {
    const resource = content.resource
    if (typeof resource?.text === 'string' && resource.text !== '') return resource.text
    return `[resource: ${resource?.uri ?? 'embedded'}]`
  }
  return ''
}

/** Merge an incremental ACP update onto a stored tool call without clobbering fields with `undefined`. */
function mergeToolCall(base, update) {
  const merged = { ...(base ?? {}) }
  if (update !== null && typeof update === 'object') {
    for (const [key, value] of Object.entries(update)) {
      if (value !== undefined) merged[key] = value
    }
  }
  return merged
}

/** Normalize an image MIME type string (accepting the common `image/jpg` alias). */
function normalizeImageMediaType(mediaType) {
  const lower = String(mediaType ?? '').split(';', 1)[0].trim().toLowerCase()
  return lower === 'image/jpg' ? 'image/jpeg' : lower
}

/** Decode a base64 image payload from an ACP message/tool block, returning undefined if malformed. */
function decodeBase64Payload(data) {
  if (typeof data !== 'string') return undefined
  const compact = data.replace(/\s+/gu, '')
  if (compact.length === 0 || compact.length % 4 !== 0) return undefined
  if (!/^[A-Za-z0-9+/]*={0,2}$/u.test(compact)) return undefined
  const buffer = Buffer.from(compact, 'base64')
  return buffer.byteLength > 0 ? new Uint8Array(buffer) : undefined
}

/** Normalize persisted prompt capabilities. */
function normalizePromptCapabilities(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  if (typeof raw.image !== 'boolean') return undefined
  return { image: raw.image }
}

/** Extract prompt capabilities from an initialized ACP connection. */
function promptCapabilitiesOf(connection) {
  if (connection?.initialized !== true) return undefined
  const pc = connection.agentCapabilities?.promptCapabilities
  return { image: pc !== null && typeof pc === 'object' && pc.image === true }
}

/** Whether an ACP tool content list contains any inline image block. */
function contentHasImage(content) {
  if (!Array.isArray(content)) return false
  for (const entry of content) {
    if (entry === null || typeof entry !== 'object') continue
    const payload = entry.type === 'content' || entry.content !== undefined ? entry.content : entry
    if (payload !== null && typeof payload === 'object' && payload.type === 'image') return true
  }
  return false
}

/** Whether an incoming ACP session/update carries an inline image that needs async storage. */
function updateHasImage(update) {
  if (update === null || typeof update !== 'object') return false
  if (update.sessionUpdate === 'agent_message_chunk') {
    return update.content !== null && typeof update.content === 'object' && update.content.type === 'image'
  }
  if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
    return contentHasImage(update.content)
  }
  return false
}

/** Build an Error with an optional DSH gateway error code. */
function codedError(code, message) {
  const error = new Error(message)
  if (code !== undefined) error.code = code
  return error
}

/**
 * One tool result content block from an ACP update's content list. Agents
 * differ in whether a content entry carries the `type: 'content'` tag, so a
 * bare `{ content }` entry is accepted too.
 */
function toolResultContent(update, savedByBlock) {
  const blocks = []
  for (const entry of Array.isArray(update.content) ? update.content : []) {
    if (entry === null || typeof entry !== 'object') continue
    const content = entry.type === 'content' || entry.content !== undefined ? entry.content : (entry.type === 'image' ? entry : undefined)
    if (content !== null && typeof content === 'object') {
      if (content.type === 'text') {
        blocks.push({ type: 'text', text: String(content.text ?? '') })
      } else if (content.type === 'image') {
        const ref = savedByBlock?.get(content)
        if (ref !== undefined) blocks.push({ type: 'image', attachment: ref })
        else blocks.push({ type: 'text', text: `[image: ${content.mimeType ?? 'unknown'}]` })
      } else {
        blocks.push({ type: 'text', text: JSON.stringify(content) })
      }
      continue
    }
    if (entry.type === 'diff') {
      const path = String(entry.path ?? '')
      const oldText = typeof entry.oldText === 'string' ? entry.oldText : ''
      const newText = typeof entry.newText === 'string' ? entry.newText : ''
      blocks.push({ type: 'text', text: `--- ${path}\n${oldText}\n+++ ${path}\n${newText}` })
    } else if (entry.type === 'terminal') {
      blocks.push({ type: 'text', text: `[terminal: ${entry.terminalId ?? ''}]` })
    }
  }
  if (blocks.length === 0) blocks.push({ type: 'text', text: update.status === 'failed' ? 'failed' : 'completed' })
  return blocks
}

/** Text blocks carried by an ACP tool update's content list. */
function toolContentText(update) {
  const parts = []
  for (const entry of Array.isArray(update?.content) ? update.content : []) {
    if (entry === null || typeof entry !== 'object') continue
    const content = entry.type === 'content' || entry.content !== undefined ? entry.content : entry
    if (content !== null && typeof content === 'object' && content.type === 'text') {
      parts.push(String(content.text ?? ''))
    }
  }
  return parts.join('\n')
}

/**
 * Recognize the ACP agent's textual background-task marker on a tool update.
 * ACP v1 has no dedicated background-task notification, so this is a
 * presentation hint parsed from the tool content; it never changes the turn
 * lifecycle by itself.
 */
function backgroundTaskOf(update) {
  if (update === null || typeof update !== 'object') return undefined
  const text = [
    toolContentText(update),
    typeof update.title === 'string' ? update.title : '',
    typeof update.rawOutput?.output === 'string' ? update.rawOutput.output : '',
  ].filter(value => value !== '').join('\n')
  if (!/background task/i.test(text)) return undefined
  const task = /task id\s*[:：]?\s*([^\s]+)/i.exec(text)
  const description = /task description\s*[:：]\s*(.+)/i.exec(text)
  const logs = /task logs? are available at\s*[:：]\s*(\S+)/i.exec(text)
  return {
    taskId: task?.[1] ?? '',
    title: (description?.[1] ?? update.title ?? '').trim(),
    logUrl: logs?.[1] ?? '',
    text: text.trim().slice(0, 2000),
    since: Date.now(),
  }
}

/** The compact presentation payload a tool card renders. */
function toolMeta(update, savedByBlock) {
  return {
    acp: {
      title: update.title ?? undefined,
      kind: update.kind ?? undefined,
      status: update.status ?? undefined,
      content: stripToolContentImageData(update.content, savedByBlock),
      rawInput: update.rawInput ?? undefined,
      rawOutput: update.rawOutput ?? undefined,
      locations: Array.isArray(update.locations) ? update.locations : undefined,
    },
  }
}

/** Atomic JSON write. */
async function writeJson(path, value) {
  const temp = `${path}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  await rename(temp, path)
}

/** Normalize one persisted session mapping entry, returning undefined if invalid. */
function normalizeMappingEntry(dshSessionId, entry) {
  if (entry === null || typeof entry !== 'object') return undefined
  if (typeof entry.backendId !== 'string' || typeof entry.acpSessionId !== 'string') return undefined
  // The configuration snapshot is what the composer displayed when
  // this host last ran; the selections are the values the user chose.
  // Both must survive a restart, because a fresh ACP process reports
  // its own defaults until they are applied again.
  const configOptions = normalizeConfigOptions(entry.configOptions)
  const selections = normalizeSelections(entry.selections) ?? selectionsFromConfigOptions(configOptions)
  const modes = normalizeModes(entry.modes) ?? modesFromConfigOptions(configOptions)
  const modesExplicit = typeof entry.modesExplicit === 'boolean' ? entry.modesExplicit : undefined
  const currentModeId = typeof entry.currentModeId === 'string' && entry.currentModeId !== ''
    ? entry.currentModeId
    : modes?.currentModeId
  const modelOption = configOptions.find(option => option.category === 'model')
  const derivedLabel = modelOption?.options?.find(option => option.value === modelOption.currentValue)?.name
  const modelLabel = typeof entry.modelLabel === 'string' && entry.modelLabel !== ''
    ? entry.modelLabel
    : derivedLabel
  const promptCapabilities = normalizePromptCapabilities(entry.promptCapabilities)
  const createdAt = typeof entry.createdAt === 'number' ? entry.createdAt : Date.now()
  const updatedAt = typeof entry.updatedAt === 'number' ? entry.updatedAt : createdAt
  return {
    dshSessionId,
    backendId: entry.backendId,
    acpSessionId: entry.acpSessionId,
    cwd: typeof entry.cwd === 'string' ? entry.cwd : '',
    createdAt,
    updatedAt,
    configOptions,
    ...(selections === undefined ? {} : { selections }),
    ...(modes === null ? {} : { modes }),
    ...(modesExplicit === undefined ? {} : { modesExplicit }),
    ...(currentModeId === undefined ? {} : { currentModeId }),
    ...(typeof modelLabel === 'string' && modelLabel !== '' ? { modelLabel } : {}),
    ...(promptCapabilities === undefined ? {} : { promptCapabilities }),
  }
}

/** Parse `sessions.json` content into normalized session, tombstone, and capability maps. */
function parseSessionsStore(raw) {
  const store = JSON.parse(raw)
  if (store === null || typeof store !== 'object' || Array.isArray(store)) {
    throw new Error('sessions.json must be a JSON object')
  }
  const sessions = new Map()
  for (const [dshSessionId, entry] of Object.entries(store.sessions ?? {})) {
    const normalized = normalizeMappingEntry(dshSessionId, entry)
    if (normalized !== undefined) sessions.set(dshSessionId, normalized)
  }
  const detached = new Map()
  const cutoff = Date.now() - DETACHED_TOMBSTONE_TTL_MS
  if (store.detached !== null && typeof store.detached === 'object' && !Array.isArray(store.detached)) {
    for (const [id, at] of Object.entries(store.detached)) {
      if (typeof at === 'number' && Number.isFinite(at) && at >= cutoff) {
        detached.set(id, at)
      }
    }
  }
  const backendCapabilities = new Map()
  if (store.backendCapabilities !== null && typeof store.backendCapabilities === 'object' && !Array.isArray(store.backendCapabilities)) {
    for (const [backendId, caps] of Object.entries(store.backendCapabilities)) {
      const normalized = normalizePromptCapabilities(caps)
      if (normalized !== undefined) backendCapabilities.set(backendId, normalized)
    }
  }
  return { sessions, detached, backendCapabilities }
}

/** Validate one agent configuration entry. */
function normalizeAgent(raw, index) {
  if (raw === null || typeof raw !== 'object') throw new Error(`agents[${index}] must be an object`)
  const id = typeof raw.id === 'string' && raw.id.trim() !== '' ? raw.id.trim() : `agent-${index + 1}`
  const name = typeof raw.name === 'string' && raw.name.trim() !== '' ? raw.name.trim() : id
  const command = typeof raw.command === 'string' ? raw.command.trim() : ''
  if (command === '') throw new Error(`agents[${index}] (${id}) requires a non-empty command`)
  const args = Array.isArray(raw.args) ? raw.args.map(value => String(value)) : []
  const env = {}
  if (raw.env !== undefined) {
    if (raw.env === null || typeof raw.env !== 'object' || Array.isArray(raw.env)) {
      throw new Error(`agents[${index}] (${id}) env must be an object of string values`)
    }
    for (const [key, value] of Object.entries(raw.env)) env[String(key)] = String(value)
  }
  let defaultMode
  if (raw.defaultMode !== undefined && raw.defaultMode !== null) {
    if (typeof raw.defaultMode !== 'string') {
      throw new Error(`agents[${index}] (${id}) defaultMode must be a string`)
    }
    const trimmed = raw.defaultMode.trim()
    if (trimmed !== '') defaultMode = trimmed
  }
  return {
    id,
    name,
    command,
    args,
    env,
    enabled: raw.enabled !== false,
    ...(defaultMode === undefined ? {} : { defaultMode }),
  }
}

/** Process-affecting fields of an agent config; metadata edits (name, defaultMode) keep a live process. */
function runtimeConfigSignature(agent) {
  return JSON.stringify({
    command: agent.command,
    args: agent.args,
    env: agent.env,
    enabled: agent.enabled,
  })
}

/** Reject duplicate ids after normalization. */
function normalizeAgents(raw) {
  if (!Array.isArray(raw)) throw new Error('agents must be an array')
  const agents = raw.map((entry, index) => normalizeAgent(entry, index))
  const seen = new Set()
  for (const agent of agents) {
    if (seen.has(agent.id)) throw new Error(`duplicate agent id "${agent.id}"`)
    seen.add(agent.id)
  }
  return agents
}

/** The last open turn in a restored log, or undefined when the log is settled. */
function orphanedTurn(events) {
  let turn
  let step
  let hasStep = false
  for (const event of events) {
    if (event.type === 'turn/start') { turn = event.data.turn; step = undefined; hasStep = false }
    else if (event.type === 'step/start') { step = event.data.step; hasStep = true }
    else if (event.type === 'step/end') { hasStep = false }
    else if (event.type === 'turn/end') { turn = undefined; hasStep = false; step = undefined }
  }
  return turn === undefined ? undefined : { turn, step: hasStep ? step : undefined }
}

/**
 * The ACP manager behind this bundle's HTTP surface.
 */
export class AcpManager {
  /** @type {import('@deepseek-ai/cordis').Context} */
  #ctx
  #logger
  #dir
  #agentsPath
  #sessionsPath
  #sessionsLockPath
  #agents = []
  /** @type {Map<string, { dshSessionId: string, backendId: string, acpSessionId: string, cwd: string, createdAt: number, updatedAt?: number }>} */
  #mappings = new Map()
  /** Tracks disk stat so concurrent DSH hosts pick up each other's mappings. */
  #sessionsStat = { mtimeMs: -1, size: -1 }
  /** Session ids created/updated in this process pending or authoritative over disk. */
  #dirtyMappings = new Set()
  /** Session ids explicitly detached by this process (tombstones across hosts). */
  #detachedIds = new Map()
  /** Cached ACP `promptCapabilities` per backend id across restarts. */
  #backendCapabilities = new Map()
  /** Session-scoped staged image uploads waiting for a prompt to consume them. */
  #stagedImages = new Map()
  #syncPromise = undefined
  /** @type {Map<string, BackendRuntime>} */
  #runtimes = new Map()
  /** @type {Map<string, SessionRecord>} */
  #records = new Map()
  /** Custom-loaded host sessions this plugin owns for writing. */
  #hostSessions = new Map()
  /** Dormant harness-agent step guards, disposed with the attachment. */
  #guards = new Map()
  /** Host lifecycle listeners (`agent/created`, `workspace/session-*`). */
  #lifecycleDisposers = []
  #disposed = false
  /** Serialized mapping writes so overlapping preference saves cannot reorder. */
  #saveChain = Promise.resolve()
  /** Per-backend start locks: one process per backend even under concurrent use. */
  #runtimeLocks = new Map()
  /** Grace period after `session/cancel` before the local turn is force-closed. */
  #cancelSettleTimeoutMs

  constructor(ctx, { dir, logger, cancelSettleTimeoutMs = CANCEL_SETTLE_TIMEOUT_MS }) {
    this.#ctx = ctx
    this.#logger = logger ?? { info() {}, warn() {}, error() {}, debug() {} }
    this.#dir = dir
    this.#agentsPath = join(dir, 'agents.json')
    this.#sessionsPath = join(dir, 'sessions.json')
    this.#sessionsLockPath = `${this.#sessionsPath}.lock`
    this.#cancelSettleTimeoutMs = Number.isFinite(cancelSettleTimeoutMs) && cancelSettleTimeoutMs >= 0
      ? cancelSettleTimeoutMs
      : CANCEL_SETTLE_TIMEOUT_MS
  }

  /** Read configuration and persisted mappings. Missing files are seeded. */
  async load() {
    await mkdir(this.#dir, { recursive: true, mode: 0o700 })
    let config
    try {
      config = JSON.parse(await readFile(this.#agentsPath, 'utf8'))
    } catch {
      config = { agents: [...EXAMPLE_AGENTS, ...this.#selfExamples()] }
      await writeJson(this.#agentsPath, config)
    }
    try {
      this.#agents = normalizeAgents(config.agents ?? [])
    } catch (error) {
      this.#logger.warn(`acp-client: agents.json is invalid, starting empty: ${error.message}`)
      this.#agents = []
    }
    this.#mappings.clear()
    this.#detachedIds.clear()
    this.#dirtyMappings.clear()
    this.#backendCapabilities.clear()
    const disk = await this.#readDiskSessions({ backupCorrupt: true })
    this.#sessionsStat = disk.stat
    if (!disk.corrupt) {
      for (const [id, mapping] of disk.sessions) this.#mappings.set(id, mapping)
      for (const [id, at] of disk.detached) this.#detachedIds.set(id, at)
      for (const [backendId, caps] of disk.backendCapabilities) this.#backendCapabilities.set(backendId, caps)
    }
    this.#installLifecycleHooks()
    for (const id of this.#mappings.keys()) this.#installAgentGuard(id)
  }

  /**
   * Refresh in-memory mappings if another DSH host updated `sessions.json` on disk.
   * Uses `stat` mtime/size as an O(1) fast path when the file is unchanged.
   */
  async syncMappings() {
    if (this.#disposed) return
    if (this.#syncPromise !== undefined) {
      await this.#syncPromise
      return
    }
    this.#syncPromise = (async () => {
      let info
      try {
        info = await stat(this.#sessionsPath)
      } catch (error) {
        if (error?.code === 'ENOENT') {
          this.#sessionsStat = { mtimeMs: -1, size: -1 }
          return
        }
        return
      }
      if (info.mtimeMs === this.#sessionsStat.mtimeMs && info.size === this.#sessionsStat.size) {
        return
      }
      const disk = await this.#readDiskSessions({ backupCorrupt: false })
      if (disk.corrupt || !disk.exists) return
      this.#mergeDiskState(disk.sessions, disk.detached, disk.backendCapabilities)
      this.#sessionsStat = disk.stat
      for (const id of this.#mappings.keys()) this.#installAgentGuard(id)
    })().finally(() => {
      this.#syncPromise = undefined
    })
    await this.#syncPromise
  }

  /** Backend configuration, safe for the settings page (the caller is the owner). */
  configView() {
    const knownModes = {}
    for (const agent of this.#agents) {
      const modes = this.#knownModesFor(agent.id)
      if (modes.length > 0) knownModes[agent.id] = modes
    }
    return {
      agents: this.#agents.map(agent => ({ ...agent })),
      knownModes,
      path: this.#agentsPath,
      examples: [...EXAMPLE_AGENTS, ...this.#selfExamples()],
    }
  }

  /** Known modes advertised by a backend in live records or persisted session snapshots. */
  #knownModesFor(backendId) {
    const sources = []
    for (const record of this.#records.values()) {
      if (record.backendId !== backendId) continue
      const list = record.modes?.availableModes ?? modesFromConfigOptions(record.configOptions)?.availableModes
      if (Array.isArray(list) && list.length > 0) {
        sources.push({ rank: 2, at: record.lastUpdateAt ?? 0, list })
      }
    }
    for (const mapping of this.#mappings.values()) {
      if (mapping.backendId !== backendId) continue
      const list = mapping.modes?.availableModes ?? modesFromConfigOptions(mapping.configOptions)?.availableModes
      if (Array.isArray(list) && list.length > 0) {
        sources.push({ rank: 1, at: mapping.updatedAt ?? mapping.createdAt ?? 0, list })
      }
    }
    sources.sort((a, b) => (b.rank - a.rank) || (b.at - a.at))
    const seen = new Set()
    const out = []
    for (const source of sources) {
      for (const mode of source.list) {
        if (typeof mode?.id !== 'string' || mode.id === '' || seen.has(mode.id)) continue
        seen.add(mode.id)
        out.push({
          id: mode.id,
          name: String(mode.name ?? mode.id),
          ...(mode.description === undefined ? {} : { description: String(mode.description) }),
        })
      }
    }
    return out
  }

  /**
   * The harness's own ACP server as a zero-install test backend. Paths come
   * from the running installation, so this example only exists where the
   * environment exposes them.
   */
  #selfExamples() {
    const executable = process.env.DSH_NODE_EXECUTABLE
    const install = process.env.DSH_INSTALL_DIR
    if (typeof executable !== 'string' || executable === '') return []
    if (typeof install !== 'string' || install === '') return []
    return [{
      id: 'dsh-acp',
      name: 'DeepSeek Harness (ACP server)',
      command: executable,
      args: [join(install, 'lib', 'bin.js'), 'acp'],
      env: { ELECTRON_RUN_AS_NODE: '1' },
      enabled: true,
    }]
  }

  /** Replace the backend configuration. */
  async saveConfig(raw) {
    const agents = normalizeAgents(raw)
    await writeJson(this.#agentsPath, { agents })
    this.#agents = agents
    // Retire runtimes whose process configuration changed, disappeared, or was disabled.
    for (const [id, runtime] of [...this.#runtimes]) {
      const next = agents.find(agent => agent.id === id)
      if (next === undefined || next.enabled === false || runtimeConfigSignature(next) !== runtimeConfigSignature(runtime.cfg)) {
        await this.#retireRuntime(id)
      } else {
        runtime.cfg = next
      }
    }
    return this.configView()
  }

  /**
   * Set or clear the default working mode applied to newly attached sessions
   * for one configured backend without restarting its live process.
   * @param {string} backendId
   * @param {string | null | undefined} modeId
   */
  async setDefaultMode(backendId, modeId) {
    if (this.#disposed) throw new Error('ACP manager is disposed')
    const id = typeof backendId === 'string' ? backendId.trim() : ''
    if (id === '') throw new Error('a backend id is required')
    if (modeId !== undefined && modeId !== null && typeof modeId !== 'string') {
      throw new Error('defaultMode must be a string or null')
    }
    const trimmed = typeof modeId === 'string' ? modeId.trim() : ''
    const nextDefault = trimmed === '' ? undefined : trimmed
    const index = this.#agents.findIndex(agent => agent.id === id)
    if (index < 0) throw new Error(`unknown ACP agent "${id}"`)
    const current = this.#agents[index]
    const updated = { ...current }
    if (nextDefault === undefined) delete updated.defaultMode
    else updated.defaultMode = nextDefault
    const agents = this.#agents.map((agent, entryIndex) => entryIndex === index ? updated : agent)
    await writeJson(this.#agentsPath, { agents })
    this.#agents = agents
    const runtime = this.#runtimes.get(id)
    if (runtime !== undefined) runtime.cfg = updated
    this.#logger?.info?.(`acp-client: default mode for "${updated.name}" set to ${nextDefault ?? '(agent default)'}`)
    return {
      backendId: id,
      defaultMode: nextDefault ?? null,
    }
  }

  /** Public backend roster for the picker. */
  backendsView() {
    return this.#agents
      .filter(agent => agent.enabled)
      .map(agent => ({
        id: agent.id,
        name: agent.name,
        ...(agent.defaultMode === undefined ? {} : { defaultMode: agent.defaultMode }),
      }))
  }

  /** Every persisted ACP session, for the client store. */
  sessionsView() {
    const sessions = {}
    for (const [id, mapping] of this.#mappings) {
      const record = this.#records.get(id)
      sessions[id] = {
        backendId: mapping.backendId,
        backendName: this.#agents.find(agent => agent.id === mapping.backendId)?.name ?? mapping.backendId,
        status: record?.running === true ? 'running' : record?.status ?? 'idle',
        running: record?.running === true,
        lastTurn: record?.lastTurn ?? null,
        backgroundTasks: record?.backgroundTasks?.size ?? 0,
        model: record?.currentModelLabel ?? mapping.modelLabel ?? undefined,
      }
    }
    return { sessions, backends: this.backendsView() }
  }

  /**
   * Read persisted events for a cold session from `sessionData` or
   * `sessionPersistence`. Returns `undefined` if the session is unpersisted.
   */
  async #readPersistedEvents(sessionId) {
    const isNotFound = (error) => {
      const code = error?.code
      return error?.name === 'SessionPersistenceNotFoundError'
        || code === 'ENOENT'
        || code === 'SESSION_PERSISTENCE_NOT_FOUND'
        || code === 'SESSION_DATA_NOT_FOUND'
        || code === 'SESSION_QUERY_SESSION_NOT_FOUND'
        || /not found/iu.test(String(error?.message ?? ''))
    }
    const sessionData = this.#ctx.get?.('sessionData')
    if (sessionData !== undefined && typeof sessionData.open === 'function') {
      let data
      try {
        data = await sessionData.open(sessionId, { mode: 'read' })
      } catch (error) {
        if (isNotFound(error)) return undefined
        throw error
      }
      try {
        if (data.isEmpty === true) return []
        if (typeof data.readEvents === 'function') return await data.readEvents(0)
        if (typeof data.snapshotEvents === 'function') return data.snapshotEvents(0)
        return []
      } finally {
        await data.close?.().catch(() => {})
      }
    }
    const persistence = this.#ctx.get?.('sessionPersistence')
    if (persistence !== undefined && typeof persistence.open === 'function') {
      let handle
      try {
        handle = await persistence.open(sessionId, 'read')
      } catch (error) {
        if (isNotFound(error)) return undefined
        throw error
      }
      try {
        const read = await handle.read(0)
        return read.events ?? []
      } finally {
        await handle.close?.().catch(() => {})
      }
    }
    return undefined
  }

  /**
   * Check whether a prompt with `requestId` was already recorded for this
   * session so idempotent gateway retries do not duplicate user messages.
   */
  async hasPromptRequest(sessionId, requestId) {
    if (typeof requestId !== 'string' || requestId === '') return false
    const record = this.#records.get(sessionId)
    if (record?.seenRequestIds?.has(requestId)) return true
    const scan = (events) => {
      for (const event of events) {
        if (event.type === 'user/message' && event.data?.source?.rpcId === requestId) return true
      }
      return false
    }
    const session = this.#ctx.sessions.get(sessionId)
    if (session !== undefined) {
      if (typeof session.readEvents === 'function' && scan(await session.readEvents(0))) return true
      if (typeof session.snapshotEvents === 'function' && scan(session.snapshotEvents())) return true
      return false
    }
    try {
      const persisted = await this.#readPersistedEvents(sessionId)
      return persisted !== undefined && scan(persisted)
    } catch {
      return false
    }
  }

  /** Whether one DSH session is an ACP session. */
  has(sessionId) {
    return this.#mappings.has(sessionId)
  }

  /** Whether one DSH session is currently archived in the workspace registry. */
  isArchived(sessionId) {
    const registry = this.#ctx.get?.('workspaceRegistry')
    const archived = registry?.archivedSessionIds
    return Array.isArray(archived) && archived.includes(sessionId)
  }

  /**
   * Check whether a cold (not yet loaded in `ctx.sessions`) session already
   * recorded at least one turn in durable storage.
   */
  async #persistedHasTurn(sessionId) {
    const events = await this.#readPersistedEvents(sessionId)
    if (events === undefined) return false
    for (const event of events) {
      if (event.type === 'turn/start') return true
      if (event.type === 'turn/end' && (Number(event.data?.turn) || 0) > 0) return true
    }
    return false
  }

  /**
   * Attach an external agent to one blank DSH session.
   * @param {string} sessionId
   * @param {string} backendId
   */
  async attach(sessionId, backendId) {
    if (this.#disposed) throw new Error('ACP manager is disposed')
    await this.syncMappings()
    if (this.#mappings.has(sessionId)) throw new Error('this session already uses an ACP agent')
    if (this.isArchived(sessionId)) throw new Error('an ACP agent cannot be attached to an archived session')
    const agentCfg = this.#agents.find(agent => agent.id === backendId && agent.enabled)
    if (agentCfg === undefined) throw new Error(`unknown ACP agent "${backendId}"`)

    const session = await this.#ensureLiveSession(sessionId)
    const boundary = this.#ctx.agents.turnBoundaryOf(session)
    if (boundary.lastTurn !== 0 || boundary.openTurnStartSeq !== null) {
      throw new Error('an ACP agent can only be attached before the first turn')
    }
    const cwd = this.#cwdOf(session)
    const runtime = await this.#ensureRuntime(agentCfg)
    let created
    try {
      created = await runtime.connection.newSession({ cwd, mcpServers: [] })
    } catch (error) {
      const methods = Array.isArray(runtime.connection.authMethods) ? runtime.connection.authMethods : []
      if (methods.length > 0) {
        const names = methods.map(method => method.name ?? method.id).filter(Boolean).join(', ')
        throw new Error(`this agent requires authentication (${names}). Add its API key under Settings → ACP agents, or run its login command once. ${error?.message ?? ''}`.trim())
      }
      throw error
    }

    const now = Date.now()
    const promptCapabilities = promptCapabilitiesOf(runtime.connection)
    if (promptCapabilities !== undefined) this.#backendCapabilities.set(backendId, promptCapabilities)
    const mapping = {
      dshSessionId: sessionId,
      backendId,
      acpSessionId: String(created.sessionId),
      cwd,
      createdAt: now,
      updatedAt: now,
      ...(promptCapabilities === undefined ? {} : { promptCapabilities }),
    }
    this.#detachedIds.delete(sessionId)
    this.#mappings.set(sessionId, mapping)
    this.#dirtyMappings.add(sessionId)
    await this.#saveMappings()

    const record = this.#recordFor(mapping)
    if (promptCapabilities !== undefined) record.promptCapabilities = promptCapabilities
    record.configOptions = normalizeConfigOptions(created.configOptions)
    const explicitModes = normalizeModes(created.modes)
    record.modesExplicit = explicitModes !== null
    record.modes = explicitModes ?? modesFromConfigOptions(record.configOptions)
    if (record.modes !== null && record.modes !== undefined) {
      record.currentModeId = record.modes.currentModeId
    }
    record.connected = true
    record.connectedRuntimeId = runtime.id
    runtime.sessions.add(record.acpSessionId)

    // Apply the backend's configured default mode for newly attached sessions.
    // A missing, unsupported, or rejected default mode never aborts attachment.
    if (agentCfg.defaultMode !== undefined) {
      if (record.modes === null || record.modes === undefined) {
        this.#note(record, `defaultMode "${agentCfg.defaultMode}" skipped: this agent did not advertise modes`)
      } else {
        const desiredModeId = agentCfg.defaultMode
        const available = Array.isArray(record.modes.availableModes) ? record.modes.availableModes : []
        const supported = available.length === 0 || available.some(mode => mode.id === desiredModeId)
        if (!supported) {
          this.#logger?.warn?.(`acp-client: configured defaultMode "${desiredModeId}" is not offered by "${agentCfg.name}"; keeping "${record.currentModeId}"`)
          this.#note(record, `defaultMode "${desiredModeId}" is not offered by this agent; keeping "${record.currentModeId}"`)
        } else if (desiredModeId !== record.currentModeId) {
          try {
            const how = await this.#applyMode(record, runtime, desiredModeId)
            if (how === 'fallback') {
              this.#note(record, `defaultMode applied via config option: ${desiredModeId}`)
            } else {
              this.#note(record, `defaultMode applied: ${desiredModeId}`)
            }
            if (record.modesExplicit === false) {
              record.modes = modesFromConfigOptions(record.configOptions) ?? record.modes
            }
            record.currentModeId = desiredModeId
            if (record.modes !== null && record.modes !== undefined) record.modes.currentModeId = desiredModeId
            this.#syncModeOption(record, desiredModeId)
          } catch (error) {
            this.#logger?.warn?.(`acp-client: failed to apply defaultMode "${desiredModeId}" for "${agentCfg.name}": ${error?.message ?? error}`)
            this.#note(record, `failed to apply defaultMode "${desiredModeId}": ${error?.message ?? error}`)
          }
        }
      }
    }

    if (record.modes !== null && record.modes !== undefined) {
      mapping.modes = record.modes
      mapping.modesExplicit = record.modesExplicit
      mapping.currentModeId = record.currentModeId
    }
    // Record the configuration this session starts with, so a later host
    // restart can put the same model/effort/mode back before the first prompt.
    record.selections = selectionsFromConfigOptions(record.configOptions)
    const modeOption = this.#modeOption(record)
    if (modeOption !== undefined && typeof record.currentModeId === 'string' && record.currentModeId !== '') {
      record.selections = { ...(record.selections ?? {}), [modeOption.id]: { value: record.currentModeId } }
    }
    this.#writeModelSelection(record)
    mapping.configOptions = record.configOptions
    mapping.modelLabel = record.currentModelLabel
    mapping.updatedAt = Date.now()
    if (record.selections !== undefined) mapping.selections = record.selections
    this.#dirtyMappings.add(sessionId)
    await this.#saveMappings()
    await this.#ctx.sessions.flush(session).catch(() => {})
    this.#installAgentGuard(sessionId)
    this.#logger.info(`acp-client: attached "${agentCfg.name}" to session ${sessionId} (${created.sessionId})`)
    return this.stateView(sessionId)
  }

  /** Detach a still-blank session and return it to the native agent. */
  async detach(sessionId) {
    await this.syncMappings()
    const mapping = this.#mappings.get(sessionId)
    if (mapping === undefined) throw new Error('the session does not use an ACP agent')
    const session = this.#ctx.sessions.get(sessionId)
    const hasStartedTurn = session !== undefined
      ? (() => {
        const boundary = this.#ctx.agents.turnBoundaryOf(session)
        return boundary.lastTurn !== 0 || boundary.openTurnStartSeq !== null
      })()
      : await this.#persistedHasTurn(sessionId)
    if (hasStartedTurn) {
      throw new Error('an ACP agent can only be detached before the first turn')
    }
    const record = this.#records.get(sessionId)
    if (record?.running === true) await this.cancel(sessionId)
    const runtime = this.#runtimes.get(mapping.backendId)
    if (runtime !== undefined && runtime.connection.alive) {
      await runtime.connection.closeSession(mapping.acpSessionId).catch(() => {})
      runtime.sessions.delete(mapping.acpSessionId)
      if (runtime.sessions.size === 0) await this.#retireRuntime(mapping.backendId)
    }
    this.#guards.get(sessionId)?.()
    this.#guards.delete(sessionId)
    this.#stagedImages.delete(sessionId)
    this.#records.delete(sessionId)
    this.#mappings.delete(sessionId)
    this.#dirtyMappings.delete(sessionId)
    this.#detachedIds.set(sessionId, Date.now())
    await this.#saveMappings()
    return this.stateView(sessionId)
  }

  /** Deployment image limits from `ctx.attachments`, or null when unavailable. */
  imageLimits() {
    const attachments = this.#attachmentsService()
    const limits = attachments?.imageLimits
    if (limits === undefined || limits === null) return null
    return {
      maxImageBytes: limits.maxImageBytes,
      maxImagesPerMessage: limits.maxImagesPerMessage,
      maxMessageImageBytes: limits.maxMessageImageBytes,
      maxImagePixels: limits.maxImagePixels,
      maxImageDimension: limits.maxImageDimension,
      mediaTypes: Array.isArray(limits.mediaTypes) ? [...limits.mediaTypes] : [],
    }
  }

  /**
   * Validate, normalize, and store one uploaded image under a session-scoped
   * staging receipt so a later `prompt()` can reference it without trusting
   * caller-supplied attachment ids.
   * @param {string} sessionId
   * @param {{ data: Uint8Array, mediaType: string, name?: string }} input
   */
  async stageImage(sessionId, { data, mediaType, name }) {
    if (this.#disposed) throw codedError('session/not-found', 'ACP manager is disposed')
    await this.syncMappings()
    const mapping = this.#mappings.get(sessionId)
    if (mapping === undefined) throw codedError('session/not-found', 'the session does not use an ACP agent')
    if (this.isArchived(sessionId)) {
      throw codedError('session/archived', 'this session is archived and must be unarchived before running')
    }
    const attachments = this.#attachmentsService()
    if (attachments === undefined) {
      throw codedError('session/attachment-invalid', 'image attachments are not available on this host')
    }
    const caps = this.#effectiveCapabilities(mapping)
    if (caps.image === false) {
      throw codedError('session/attachment-invalid', 'this ACP agent does not support image input')
    }
    const limits = attachments.imageLimits
    const normalizedType = normalizeImageMediaType(mediaType)
    if (!Array.isArray(limits?.mediaTypes) || !limits.mediaTypes.includes(normalizedType)) {
      throw codedError('session/attachment-invalid', `Image type ${mediaType || 'unknown'} is not accepted.`)
    }
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data ?? 0)
    if (bytes.byteLength === 0) {
      throw codedError('session/attachment-invalid', 'image upload is empty')
    }
    const maxSingle = Math.min(limits.maxImageBytes, limits.maxMessageImageBytes)
    if (bytes.byteLength > maxSingle) {
      throw codedError('session/attachment-invalid', 'image exceeds the maximum allowed size')
    }
    let refs
    try {
      refs = await attachments.saveImages([{
        data: bytes,
        mediaType: normalizedType,
        ...(typeof name === 'string' && name.trim() !== '' ? { name: name.trim() } : {}),
      }])
    } catch (error) {
      throw codedError('session/attachment-invalid', String(error?.message ?? error))
    }
    const ref = refs?.[0]
    if (ref === undefined) throw codedError('session/attachment-invalid', 'failed to store image attachment')
    const receiptId = `acp-img-${randomUUID()}`
    let bucket = this.#stagedImages.get(sessionId)
    if (bucket === undefined) {
      bucket = new Map()
      this.#stagedImages.set(sessionId, bucket)
    }
    bucket.set(receiptId, {
      attachment: ref,
      encodedBytes: bytes.byteLength,
      createdAt: Date.now(),
    })
    return { receiptId, image: ref }
  }

  /** Discard one staged image receipt before it is submitted. */
  deleteStagedImage(sessionId, receiptId) {
    const bucket = this.#stagedImages.get(sessionId)
    if (bucket === undefined) return false
    const deleted = bucket.delete(String(receiptId ?? ''))
    if (bucket.size === 0) this.#stagedImages.delete(sessionId)
    return deleted
  }

  /**
   * Admit native `sessionController.prompt` content blocks (text, encoded or
   * stored images, and DSH file-upload image receipts) into ordered durable
   * prompt parts suitable for `manager.prompt()`.
   * @param {string} sessionId
   * @param {unknown} rawContent
   */
  async admitNativePromptContent(sessionId, rawContent) {
    await this.syncMappings()
    const mapping = this.#mappings.get(sessionId)
    if (mapping === undefined) throw codedError('session/not-found', 'the session does not use an ACP agent')
    if (!Array.isArray(rawContent) || rawContent.length === 0) {
      throw codedError('session/attachment-invalid', 'prompt is empty')
    }
    const admissionParts = []
    let hasImage = false
    let hasText = false
    const fileUploads = this.#ctx.get?.('fileUploads')
    const liveAgent = this.#ctx.agents?.get?.(sessionId)

    for (const part of rawContent) {
      if (part === null || typeof part !== 'object') continue
      if (part.type === 'text') {
        const text = String(part.text ?? '')
        if (text.trim() !== '') hasText = true
        admissionParts.push({ type: 'text', text })
        continue
      }
      if (part.type === 'image') {
        hasImage = true
        if (part.attachment !== undefined && part.attachment !== null && typeof part.attachment === 'object') {
          admissionParts.push({
            type: 'image',
            attachment: part.attachment,
            encodedBytes: Number(part.encodedBytes ?? part.attachment.bytes ?? 0) || 0,
          })
        } else {
          admissionParts.push({
            type: 'image',
            mediaType: normalizeImageMediaType(part.mediaType),
            data: String(part.data ?? ''),
            ...(typeof part.name === 'string' ? { name: part.name } : {}),
          })
        }
        continue
      }
      if (part.type === 'file' && typeof part.receiptId === 'string' && fileUploads !== undefined && liveAgent !== undefined) {
        const resolved = fileUploads.resolve?.(liveAgent, part.receiptId)
        if (resolved?.type === 'image' && resolved.attachment !== undefined) {
          hasImage = true
          admissionParts.push({
            type: 'image',
            attachment: resolved.attachment,
            encodedBytes: Number(resolved.encodedBytes ?? resolved.attachment.bytes ?? 0) || 0,
          })
          continue
        }
        throw codedError('session/attachment-invalid', 'ACP agents accept text and image prompts only')
      }
      throw codedError('session/attachment-invalid', 'ACP agents accept text and image prompts only')
    }

    if (!hasText && !hasImage) {
      throw codedError('session/attachment-invalid', 'prompt is empty')
    }
    if (!hasImage) {
      return admissionParts.filter(part => part.type === 'text' && part.text.trim() !== '')
    }
    const attachments = this.#attachmentsService()
    if (attachments === undefined) {
      throw codedError('session/attachment-invalid', 'image attachments are not available on this host')
    }
    const caps = this.#effectiveCapabilities(mapping)
    if (caps.image === false) {
      throw codedError('session/attachment-invalid', 'this ACP agent does not support image input')
    }
    try {
      if (typeof attachments.admitPromptContent === 'function') {
        return await attachments.admitPromptContent(admissionParts)
      }
      const out = []
      const toSave = []
      const savePositions = []
      for (const part of admissionParts) {
        if (part.type === 'text') {
          out.push({ type: 'text', text: part.text })
        } else if ('attachment' in part) {
          out.push({ type: 'image', attachment: part.attachment })
        } else {
          const decoded = decodeBase64Payload(part.data)
          if (decoded === undefined) throw codedError('session/attachment-invalid', 'Image upload is not valid base64.')
          savePositions.push(out.length)
          out.push(null)
          toSave.push({ data: decoded, mediaType: part.mediaType, ...(part.name === undefined ? {} : { name: part.name }) })
        }
      }
      if (toSave.length > 0) {
        const refs = await attachments.saveImages(toSave)
        for (let i = 0; i < savePositions.length; i += 1) {
          out[savePositions[i]] = { type: 'image', attachment: refs[i] }
        }
      }
      return out
    } catch (error) {
      throw codedError('session/attachment-invalid', String(error?.message ?? error))
    }
  }

  /** Polled state of one ACP session. */
  stateView(sessionId) {
    const mapping = this.#mappings.get(sessionId)
    if (mapping === undefined) return { attached: false, sessionId }
    const record = this.#records.get(sessionId)
    // Before the first turn after a restart no record exists yet; the mapping
    // snapshot is the state the composer must show, not the agent's defaults.
    // While a reconnect is applying the saved values, keep showing that same
    // snapshot instead of flashing the fresh process's defaults.
    const restoring = record?.restoring === true
    const configOptions = restoring && (mapping.configOptions?.length ?? 0) > 0
      ? mapping.configOptions
      : record?.configOptions?.length ? record.configOptions : (mapping.configOptions ?? [])
    const modes = restoring && mapping.modes !== undefined
      ? mapping.modes
      : record?.modes ?? mapping.modes ?? modesFromConfigOptions(configOptions)
    const currentModeId = restoring
      ? mapping.currentModeId ?? mapping.modes?.currentModeId ?? record?.currentModeId ?? null
      : record?.currentModeId
        ?? record?.modes?.currentModeId
        ?? mapping.currentModeId
        ?? modes?.currentModeId
        ?? null
    const capabilities = this.#effectiveCapabilities(mapping)
    const imageLimits = this.imageLimits()
    const agentCfg = this.#agents.find(agent => agent.id === mapping.backendId)
    return {
      attached: true,
      sessionId,
      backendId: mapping.backendId,
      backendName: agentCfg?.name ?? mapping.backendId,
      defaultMode: agentCfg?.defaultMode ?? null,
      acpSessionId: mapping.acpSessionId,
      cwd: mapping.cwd,
      status: record?.status ?? 'idle',
      running: record?.running === true,
      lastTurn: record?.lastTurn ?? null,
      capabilities,
      imageLimits,
      configOptions,
      modelLabel: record?.currentModelLabel ?? mapping.modelLabel ?? null,
      modes,
      currentModeId,
      usage: record?.usage ?? null,
      plan: record?.plan ?? null,
      commands: record?.commands ?? [],
      permissions: record !== undefined ? [...record.permissions.values()].map(permission => ({
        id: permission.id,
        toolCallId: permission.params.toolCall?.toolCallId ?? '',
        title: permission.params.toolCall?.title ?? '',
        toolCall: compactJson(permission.params.toolCall ?? {}),
        options: (permission.params.options ?? []).map(option => ({ optionId: option.optionId, name: option.name, kind: option.kind })),
      })) : [],
      toolCalls: record !== undefined ? [...record.toolCalls.values()].map(tool => ({
        callId: tool.callId,
        title: tool.title,
        kind: tool.kind,
        status: tool.status,
        content: tool.content,
      })) : [],
      backgroundTasks: record !== undefined ? [...(record.backgroundTasks?.values() ?? [])] : [],
      lastUpdateAt: record?.lastUpdateAt ?? null,
      turnStartedAt: record?.turnStartedAt ?? null,
      cancelPending: record?.cancelRequested === true,
      lastError: record?.lastError ?? null,
      debug: record?.debug?.slice(-40) ?? [],
      contextReset: record?.contextReset === true,
      stderrTail: this.#runtimes.get(mapping.backendId)?.connection.stderrTail?.slice(-2000) ?? '',
    }
  }

  /**
   * Submit one prompt. Returns as soon as the turn is admitted; the agent
   * connection is prepared inside the turn so the UI sees the user message and
   * the running state before a cold reconnect finishes.
   * @param {string} sessionId
   * @param {string | { text?: string, images?: { receiptId?: string, attachment?: any, encodedBytes?: number }[], content?: any[] }} input
   * @param {{ requestId?: string }} [meta]
   */
  async prompt(sessionId, input, meta = {}) {
    await this.syncMappings()
    const mapping = this.#mappings.get(sessionId)
    if (mapping === undefined) throw new Error('the session does not use an ACP agent')
    if (this.isArchived(sessionId)) throw new Error('this session is archived and must be unarchived before running')
    if (await this.hasPromptRequest(sessionId, meta.requestId)) {
      return { accepted: true, deduplicated: true, sessionId }
    }
    const { parts: admittedParts, consumedReceipts, hasImages } = this.#resolvePromptInput(sessionId, mapping, input)
    const record = this.#recordFor(mapping)
    if (record.running) throw new Error('a prompt is already running in this session')

    // Reserve the session before awaiting the live-session setup so two
    // near-simultaneous prompts cannot both pass the running check.
    record.running = true
    record.status = 'running'
    record.lastError = null
    record.cancelRequested = false
    record.promptSent = false
    record.lastUpdateAt = Date.now()
    record.turnStartedAt = record.lastUpdateAt
    record.lastTurn = null
    record.backgroundTasks ??= new Map()
    record.backgroundTasks.clear()
    this.#clearCancelTimer(record)
    let session
    try {
      session = await this.#ensureLiveSession(sessionId)
    } catch (error) {
      record.running = false
      record.status = 'error'
      record.lastError = error?.message ?? String(error)
      throw error
    }
    const turn = this.#ctx.agents.turnBoundaryOf(session).lastTurn + 1
    record.openTools = new Set()
    const pending = {
      turn,
      step: 0,
      stepOpen: false,
      stepCommitted: false,
      segmentOpen: false,
      blocks: [],
      reasoning: [],
      live: undefined,
      liveRetainedStep: undefined,
      tools: new Set(),
    }
    record.pendingTurn = pending

    let turnStarted = false
    try {
      session.append('turn/start', { turn })
      turnStarted = true
      const userEvent = session.append('user/message', {
        id: `msg-${randomUUID()}`,
        role: 'user',
        content: admittedParts,
        source: {
          kind: 'user',
          ...(typeof meta.requestId === 'string' && meta.requestId !== '' ? { rpcId: meta.requestId } : {}),
        },
      }, { surfaceOp: 'append' })
      record.userMessageSeqs = [...(record.userMessageSeqs ?? []), userEvent.seq]
      if (typeof meta.requestId === 'string' && meta.requestId !== '') {
        record.seenRequestIds ??= new Set()
        record.seenRequestIds.add(meta.requestId)
      }
      if (consumedReceipts.length > 0) {
        const bucket = this.#stagedImages.get(sessionId)
        if (bucket !== undefined) {
          for (const receiptId of consumedReceipts) bucket.delete(receiptId)
          if (bucket.size === 0) this.#stagedImages.delete(sessionId)
        }
      }
    } catch (error) {
      if (turnStarted) {
        try {
          session.append('turn/end', {
            turn,
            reason: { kind: 'error', error: { message: String(error?.message ?? error), code: 'ACP_ADMISSION_FAILED' } },
          })
        } catch {
          // The session may already be detached; the orphan close is best effort.
        }
      }
      record.pendingTurn = undefined
      record.running = false
      record.status = 'error'
      record.lastError = error?.message ?? String(error)
      record.backgroundTasks.clear()
      this.#clearCancelTimer(record)
      throw error
    }

    // Persist the admitted turn before the slow agent connect, so a crash
    // during the connect still leaves the user message on disk.
    await this.#ctx.sessions.flush(session).catch(() => {})

    void this.#runPrompt(record, admittedParts, pending, { hasImages }).catch(error => {
      this.#logger.error(`acp-client: prompt failed for ${sessionId}: ${error?.message ?? error}`)
    })
    return { accepted: true }
  }

  /** Cancel the in-flight turn. */
  async cancel(sessionId) {
    const mapping = this.#mappings.get(sessionId)
    if (mapping === undefined) return
    const record = this.#records.get(sessionId)
    if (record !== undefined) {
      record.cancelRequested = true
      // A pending permission would otherwise block the agent from settling
      // the cancelled prompt; withdraw it here so `session/cancel` can win.
      this.#abortNativeApprovals(record)
      this.#cancelInlinePermissions(record)
    }
    const runtime = this.#runtimes.get(mapping.backendId)
    if (runtime !== undefined && runtime.connection.alive) {
      runtime.connection.cancel(mapping.acpSessionId)
    }
    // ACP has no cancel acknowledgement. If the agent is blocked on a
    // background task (or otherwise ignores the notification), close the turn
    // locally after a grace period so the composer cannot stay stuck forever.
    if (record?.pendingTurn !== undefined) this.#armCancelTimer(record, record.pendingTurn)
  }

  /** Change one ACP configuration option. */
  async setConfigOption(sessionId, configId, value, type) {
    await this.syncMappings()
    const mapping = this.#mappings.get(sessionId)
    if (mapping === undefined) throw new Error('the session does not use an ACP agent')
    const record = this.#recordFor(mapping)
    const runtime = await this.#ensureRuntimeForRecord(record)
    const option = record.configOptions.find(entry => entry.id === configId)
    const requestType = type ?? (option?.type === 'boolean' ? 'boolean' : undefined)
    let response
    try {
      response = await runtime.connection.setConfigOption({
        sessionId: mapping.acpSessionId,
        configId,
        value,
        ...(requestType === undefined ? {} : { type: requestType }),
      })
    } catch (error) {
      if (option?.category !== 'mode') throw error
      await runtime.connection.setMode({ sessionId: mapping.acpSessionId, modeId: String(value) })
      response = { configOptions: record.configOptions }
    }
    record.configOptions = normalizeConfigOptions(response?.configOptions ?? record.configOptions)
    if (option?.category === 'mode') {
      record.currentModeId = String(value)
      if (record.modes !== null && record.modes !== undefined) record.modes.currentModeId = record.currentModeId
      this.#syncModeOption(record, record.currentModeId)
    } else {
      this.#syncModeFromConfig(record)
    }
    this.#rememberSelection(record, configId, option, value, requestType)
    this.#writeModelSelection(record)
    this.#updateMappingPreferences(record)
    await this.#saveMappings().catch(() => {})
    return {
      configOptions: record.configOptions,
      modes: record.modes ?? null,
      currentModeId: record.currentModeId ?? null,
    }
  }

  /**
   * Switch the ACP session mode (`session/set_mode`, with the mode config
   * option as the fallback for agents that only advertise the option).
   * @param {string} sessionId
   * @param {string} modeId
   */
  async setMode(sessionId, modeId) {
    await this.syncMappings()
    const mapping = this.#mappings.get(sessionId)
    if (mapping === undefined) throw new Error('the session does not use an ACP agent')
    if (modeId === '') throw new Error('a mode id is required')
    const record = this.#recordFor(mapping)
    // A cold session starts its agent here rather than refusing the click.
    const runtime = await this.#ensureRuntimeForRecord(record)
    const how = await this.#applyMode(record, runtime, modeId)
    if (how === 'fallback') {
      this.#note(record, 'set_mode failed; used the mode config option instead')
    }
    const modeOption = this.#modeOption(record)
    record.currentModeId = modeId
    if (record.modes !== null && record.modes !== undefined) record.modes.currentModeId = modeId
    this.#syncModeOption(record, modeId)
    if (modeOption !== undefined) {
      record.selections = { ...(record.selections ?? {}), [modeOption.id]: { value: modeId } }
    }
    this.#updateMappingPreferences(record)
    await this.#saveMappings().catch(() => {})
    return { modes: record.modes ?? null, currentModeId: modeId }
  }

  /** Answer one pending permission request. */
  async answerPermission(sessionId, permissionId, optionId) {
    const record = this.#records.get(sessionId)
    const permission = record?.permissions.get(permissionId)
    if (permission === undefined) throw new Error('the permission request is no longer pending')
    record.permissions.delete(permissionId)
    permission.cleanup?.()
    this.#note(record, `permission answered: ${optionId === null ? 'cancelled' : optionId}`)
    permission.resolve(permissionResponse(optionId))
    return { ok: true }
  }

  /** Try one advertised authentication method. */
  async authenticate(backendId, methodId) {
    const runtime = await this.#ensureRuntimeById(backendId)
    await runtime.connection.authenticate(methodId)
    return { ok: true }
  }

  /** Spawn, initialize and immediately retire an agent, for the settings page. */
  async testAgent(backendId) {
    const agentCfg = this.#agents.find(agent => agent.id === backendId)
    if (agentCfg === undefined) throw new Error(`unknown ACP agent "${backendId}"`)
    const result = await this.testAgentDraft(agentCfg)
    const promptCaps = normalizePromptCapabilities(result.capabilities?.promptCapabilities)
      ?? { image: result.capabilities?.promptCapabilities?.image === true }
    this.#recordBackendCapabilities(backendId, promptCaps)
    return result
  }

  /** Test one unsaved draft row from the settings editor. */
  async testAgentDraft(raw) {
    const agentCfg = normalizeAgent(raw, 0)
    const connection = new AcpConnection({
      command: agentCfg.command,
      args: agentCfg.args,
      env: agentEnvironment(agentCfg.env),
      cwd: this.#ctx.get('workingDirectory')?.defaultDirectory ?? process.cwd(),
      name: 'dsh-acp-client',
      version: '0.1.0',
    })
    try {
      await connection.start()
      await connection.initialize(CLIENT_CAPABILITIES)
      return {
        ok: true,
        agentInfo: connection.agentInfo ?? null,
        protocolVersion: connection.protocolVersion ?? null,
        capabilities: connection.agentCapabilities ?? {},
        authMethods: connection.authMethods ?? [],
      }
    } finally {
      await connection.shutdown().catch(() => {})
    }
  }

  /** Close every process and release custom-loaded sessions. */
  async dispose() {
    this.#disposed = true
    for (const dispose of this.#lifecycleDisposers.splice(0)) {
      try { dispose?.() } catch { /* already disposed */ }
    }
    for (const dispose of this.#guards.values()) {
      try { dispose?.() } catch { /* already disposed */ }
    }
    this.#guards.clear()
    for (const [, record] of this.#records) this.#abortNativeApprovals(record)
    for (const id of [...this.#runtimes.keys()]) await this.#retireRuntime(id).catch(() => {})
    for (const [, entry] of this.#hostSessions) {
      try { entry.detach() } catch { /* already detached */ }
      await entry.data?.close?.().catch(() => {})
      await entry.handle?.close().catch(() => {})
    }
    this.#hostSessions.clear()
    this.#stagedImages.clear()
    await this.#saveChain.catch(() => {})
  }

  // ---------------------------------------------------------------- internals

  /** Durable attachment storage service on the host context, when composed. */
  #attachmentsService() {
    try {
      const svc = typeof this.#ctx.get === 'function'
        ? this.#ctx.get('attachments')
        : this.#ctx.attachments
      return svc !== undefined && typeof svc.saveImages === 'function' && typeof svc.readImage === 'function'
        ? svc
        : undefined
    } catch {
      return undefined
    }
  }

  /**
   * Effective prompt capabilities exposed to the composer for one mapping.
   * Returns `{ image: true | false | null }`:
   *   - `false` when the host has no attachment service OR the agent initialized without `promptCapabilities.image`
   *   - `true` when the agent advertised `promptCapabilities.image: true`
   *   - `null` for legacy cold sessions whose backend has never initialized since upgrade
   */
  #effectiveCapabilities(mapping) {
    if (this.#attachmentsService() === undefined) return { image: false }
    const runtime = this.#runtimes.get(mapping.backendId)
    const live = runtime?.connection?.initialized === true
      ? promptCapabilitiesOf(runtime.connection)
      : undefined
    if (live !== undefined) return { image: live.image === true }
    const record = this.#records.get(mapping.dshSessionId)
    const cached = record?.promptCapabilities
      ?? mapping.promptCapabilities
      ?? this.#backendCapabilities.get(mapping.backendId)
    if (cached !== undefined) return { image: cached.image === true }
    return { image: null }
  }

  /** Cache an initialized backend's `promptCapabilities` in memory and on disk. */
  #recordBackendCapabilities(backendId, promptCapabilities) {
    if (promptCapabilities === undefined) return
    const prevBackend = this.#backendCapabilities.get(backendId)
    let changed = prevBackend?.image !== promptCapabilities.image
    this.#backendCapabilities.set(backendId, promptCapabilities)
    for (const [id, mapping] of this.#mappings) {
      if (mapping.backendId !== backendId) continue
      if (mapping.promptCapabilities?.image !== promptCapabilities.image) {
        mapping.promptCapabilities = promptCapabilities
        mapping.updatedAt = Date.now()
        this.#dirtyMappings.add(id)
        changed = true
      }
      const record = this.#records.get(id)
      if (record !== undefined) record.promptCapabilities = promptCapabilities
    }
    if (changed) void this.#saveMappings().catch(() => {})
  }

  /** Normalize `prompt()` input into durable ordered user-message parts and consumed staging receipts. */
  #resolvePromptInput(sessionId, mapping, input) {
    const consumedReceipts = []
    const parts = []
    let imageCount = 0
    let imageBytes = 0

    if (typeof input === 'string' || input === undefined || input === null) {
      const text = String(input ?? '').trim()
      if (text === '') throw new Error('prompt is empty')
      return { parts: [{ type: 'text', text }], consumedReceipts, hasImages: false }
    }

    if (Array.isArray(input.content)) {
      for (const part of input.content) {
        if (part === null || typeof part !== 'object') continue
        if (part.type === 'text') {
          const text = String(part.text ?? '').trim()
          if (text !== '') parts.push({ type: 'text', text })
        } else if (part.type === 'image' && part.attachment !== undefined && part.attachment !== null) {
          parts.push({ type: 'image', attachment: part.attachment })
          imageCount += 1
          imageBytes += Number(part.attachment.bytes ?? 0) || 0
        }
      }
    } else {
      const text = String(input.text ?? '').trim()
      if (text !== '') parts.push({ type: 'text', text })
      const images = Array.isArray(input.images) ? input.images : []
      if (images.length > 0) {
        const bucket = this.#stagedImages.get(sessionId)
        const seenReceipts = new Set()
        for (const entry of images) {
          if (entry === null || typeof entry !== 'object') continue
          if (typeof entry.receiptId === 'string' && entry.receiptId !== '') {
            if (seenReceipts.has(entry.receiptId)) continue
            seenReceipts.add(entry.receiptId)
            const staged = bucket?.get(entry.receiptId)
            if (staged === undefined) {
              throw codedError(
                'session/attachment-invalid',
                'An attached image is no longer staged for this session. Please re-attach it.',
              )
            }
            consumedReceipts.push(entry.receiptId)
            parts.push({ type: 'image', attachment: staged.attachment })
            imageCount += 1
            imageBytes += staged.encodedBytes
          } else if (entry.attachment !== undefined && entry.attachment !== null && typeof entry.attachment === 'object') {
            parts.push({ type: 'image', attachment: entry.attachment })
            imageCount += 1
            imageBytes += Number(entry.encodedBytes ?? entry.attachment.bytes ?? 0) || 0
          }
        }
      }
    }

    if (parts.length === 0) throw new Error('prompt is empty')
    const hasImages = imageCount > 0
    if (hasImages) {
      const attachments = this.#attachmentsService()
      if (attachments === undefined) {
        throw codedError('session/attachment-invalid', 'image attachments are not available on this host')
      }
      const caps = this.#effectiveCapabilities(mapping)
      if (caps.image === false) {
        throw codedError('session/attachment-invalid', 'this ACP agent does not support image input')
      }
      const limits = attachments.imageLimits
      if (limits !== undefined) {
        if (imageCount > limits.maxImagesPerMessage) {
          throw codedError('session/attachment-invalid', `At most ${limits.maxImagesPerMessage} images can be sent in one message.`)
        }
        if (imageBytes > limits.maxMessageImageBytes) {
          throw codedError('session/attachment-invalid', 'Images in this message exceed the total size limit.')
        }
      }
    }
    return { parts, consumedReceipts, hasImages }
  }

  /** Save one incoming ACP `ImageContent` block into `ctx.attachments`, returning undefined on fallback. */
  async #saveIncomingImage(content, record) {
    const attachments = this.#attachmentsService()
    if (attachments === undefined) return undefined
    if (content === null || typeof content !== 'object' || content.type !== 'image') return undefined
    const mediaType = normalizeImageMediaType(content.mimeType)
    const limits = attachments.imageLimits
    if (limits !== undefined && Array.isArray(limits.mediaTypes) && !limits.mediaTypes.includes(mediaType)) {
      this.#note(record, `skipped incoming image with unsupported mediaType: ${String(content.mimeType ?? '')}`)
      return undefined
    }
    const bytes = decodeBase64Payload(content.data)
    if (bytes === undefined) {
      this.#note(record, 'skipped incoming image with invalid base64 payload')
      return undefined
    }
    try {
      const refs = await attachments.saveImages([{ data: bytes, mediaType }])
      return refs?.[0]
    } catch (error) {
      this.#logger.warn(`acp-client: failed to store incoming image: ${error?.message ?? error}`)
      this.#note(record, `failed to store incoming image: ${error?.message ?? error}`)
      return undefined
    }
  }

  /** Convert admitted DSH prompt parts into wire ACP `ContentBlock`s. */
  async #toAcpPromptBlocks(admittedParts) {
    const attachments = this.#attachmentsService()
    const blocks = []
    for (const part of admittedParts) {
      if (part.type === 'text') {
        blocks.push({ type: 'text', text: part.text })
        continue
      }
      if (part.type === 'image' && part.attachment !== undefined) {
        if (attachments === undefined) {
          throw new AcpError('image attachments are not available on this host')
        }
        let encoded
        if (typeof attachments.readImageRequest === 'function') {
          try {
            encoded = await attachments.readImageRequest(part.attachment, ACP_PROMPT_IMAGE_TARGET)
          } catch (error) {
            if (error?.code !== 'ATTACHMENT_PROJECTION_UNSUPPORTED') throw error
          }
        }
        if (encoded === undefined) {
          const stored = await attachments.readImage(part.attachment)
          encoded = { data: stored.data, mediaType: stored.ref.mediaType }
        }
        blocks.push({
          type: 'image',
          data: Buffer.from(encoded.data).toString('base64'),
          mimeType: encoded.mediaType,
        })
      }
    }
    return blocks
  }

  #recordFor(mapping) {
    let record = this.#records.get(mapping.dshSessionId)
    if (record !== undefined) {
      record.backgroundTasks ??= new Map()
      return record
    }
    const configOptions = Array.isArray(mapping.configOptions) ? mapping.configOptions : []
    const modes = mapping.modes ?? modesFromConfigOptions(configOptions)
    record = {
      dshSessionId: mapping.dshSessionId,
      backendId: mapping.backendId,
      acpSessionId: mapping.acpSessionId,
      cwd: mapping.cwd,
      running: false,
      status: 'idle',
      configOptions,
      modes,
      modesExplicit: typeof mapping.modesExplicit === 'boolean' ? mapping.modesExplicit : undefined,
      currentModeId: mapping.currentModeId ?? modes?.currentModeId,
      currentModelLabel: mapping.modelLabel ?? null,
      promptCapabilities: mapping.promptCapabilities ?? this.#backendCapabilities.get(mapping.backendId),
      selections: normalizeSelections(mapping.selections) ?? selectionsFromConfigOptions(configOptions),
      connecting: undefined,
      restoring: false,
      replaying: false,
      reconnectModeId: undefined,
      permissions: new Map(),
      nativeApprovals: new Set(),
      closingTurn: false,
      updateChain: Promise.resolve(),
      updatePending: 0,
      toolCalls: new Map(),
      openTools: new Set(),
      backgroundTasks: new Map(),
      lastUpdateAt: 0,
      turnStartedAt: 0,
      lastTurn: null,
      cancelTimer: undefined,
      liveRevision: 0,
      lastError: null,
      cancelRequested: false,
      contextReset: false,
      debug: [],
    }
    this.#records.set(mapping.dshSessionId, record)
    return record
  }

  #cwdOf(session) {
    try {
      const workingDirectory = this.#ctx.get('workingDirectory')
      const working = workingDirectory?.get?.(session)
      if (typeof working === 'string' && working !== '') return working
    } catch { /* fall through */ }
    const cwd = session.header?.cwd
    if (typeof cwd === 'string' && cwd !== '') return cwd
    throw new Error('the session has no working directory')
  }

  async #withSessionsLock(fn) {
    const deadline = Date.now() + SESSION_LOCK_TIMEOUT_MS
    let lockHandle
    while (true) {
      try {
        lockHandle = await open(this.#sessionsLockPath, 'wx', 0o600)
        break
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error
        const lockStat = await stat(this.#sessionsLockPath).catch(() => undefined)
        if (lockStat !== undefined && Date.now() - lockStat.mtimeMs > SESSION_LOCK_STALE_MS) {
          await unlink(this.#sessionsLockPath).catch(() => {})
          continue
        }
        if (Date.now() >= deadline) {
          throw new Error('timed out waiting for ACP sessions.json lock')
        }
        await new Promise(resolve => setTimeout(resolve, 25))
      }
    }
    try {
      return await fn()
    } finally {
      await lockHandle.close().catch(() => {})
      await unlink(this.#sessionsLockPath).catch(() => {})
    }
  }

  async #readDiskSessions({ backupCorrupt }) {
    let info
    try {
      info = await stat(this.#sessionsPath)
    } catch (error) {
      if (error?.code === 'ENOENT') {
        return {
          exists: false,
          corrupt: false,
          stat: { mtimeMs: -1, size: -1 },
          sessions: new Map(),
          detached: new Map(),
          backendCapabilities: new Map(),
        }
      }
      this.#logger.warn(`acp-client: failed to stat ${this.#sessionsPath}: ${error?.message ?? error}`)
      return {
        exists: true,
        corrupt: true,
        stat: { mtimeMs: -1, size: -1 },
        sessions: new Map(),
        detached: new Map(),
        backendCapabilities: new Map(),
      }
    }
    try {
      const raw = await readFile(this.#sessionsPath, 'utf8')
      const { sessions, detached, backendCapabilities } = parseSessionsStore(raw)
      return {
        exists: true,
        corrupt: false,
        stat: { mtimeMs: info.mtimeMs, size: info.size },
        sessions,
        detached,
        backendCapabilities,
      }
    } catch (error) {
      this.#logger.warn(`acp-client: failed to read ${this.#sessionsPath}: ${error?.message ?? error}`)
      if (backupCorrupt) {
        await copyFile(this.#sessionsPath, `${this.#sessionsPath}.corrupt-${Date.now()}`).catch(() => {})
      }
      return {
        exists: true,
        corrupt: true,
        stat: { mtimeMs: info.mtimeMs, size: info.size },
        sessions: new Map(),
        detached: new Map(),
        backendCapabilities: new Map(),
      }
    }
  }

  #mergeDiskState(diskSessions, diskDetached, diskBackendCapabilities = new Map()) {
    for (const [backendId, caps] of diskBackendCapabilities) {
      if (!this.#backendCapabilities.has(backendId)) {
        this.#backendCapabilities.set(backendId, caps)
      }
    }
    const cutoff = Date.now() - DETACHED_TOMBSTONE_TTL_MS
    for (const [id, at] of this.#detachedIds) {
      if (at < cutoff) this.#detachedIds.delete(id)
    }
    for (const [id, diskAt] of diskDetached) {
      const localMapping = this.#mappings.get(id)
      const localStamp = localMapping !== undefined ? (localMapping.updatedAt ?? localMapping.createdAt ?? 0) : -1
      if (localStamp > diskAt || this.#dirtyMappings.has(id)) {
        // Re-attached or modified more recently in this process; discard older tombstone.
        continue
      }
      const prevDetach = this.#detachedIds.get(id) ?? 0
      if (diskAt > prevDetach) this.#detachedIds.set(id, diskAt)
      if (localMapping !== undefined) {
        const record = this.#records.get(id)
        if (record === undefined || !record.running) {
          this.#mappings.delete(id)
          this.#records.delete(id)
          this.#guards.get(id)?.()
          this.#guards.delete(id)
        }
      }
    }
    for (const [id, diskEntry] of diskSessions) {
      const diskStamp = diskEntry.updatedAt ?? diskEntry.createdAt ?? 0
      const detachedAt = this.#detachedIds.get(id)
      if (detachedAt !== undefined) {
        if (detachedAt >= diskStamp) continue
        // Re-attached after the tombstone.
        this.#detachedIds.delete(id)
      }
      const local = this.#mappings.get(id)
      if (local === undefined) {
        this.#mappings.set(id, diskEntry)
        continue
      }
      if (this.#dirtyMappings.has(id)) continue
      const localStamp = local.updatedAt ?? local.createdAt ?? 0
      if (diskStamp > localStamp) {
        this.#mappings.set(id, diskEntry)
        const record = this.#records.get(id)
        if (record !== undefined && !record.running && record.connecting === undefined) {
          record.acpSessionId = diskEntry.acpSessionId
          record.cwd = diskEntry.cwd
          record.configOptions = diskEntry.configOptions
          record.modes = diskEntry.modes ?? modesFromConfigOptions(diskEntry.configOptions)
          record.modesExplicit = diskEntry.modesExplicit
          record.currentModeId = diskEntry.currentModeId ?? record.modes?.currentModeId
          record.currentModelLabel = diskEntry.modelLabel ?? null
          record.selections = diskEntry.selections ?? selectionsFromConfigOptions(diskEntry.configOptions)
          if (diskEntry.promptCapabilities !== undefined) {
            record.promptCapabilities = diskEntry.promptCapabilities
          }
        }
      }
    }
  }

  async #saveMappings() {
    const write = async () => {
      await mkdir(this.#dir, { recursive: true, mode: 0o700 })
      await this.#withSessionsLock(async () => {
        const savedTimestamps = new Map()
        for (const id of this.#dirtyMappings) {
          const entry = this.#mappings.get(id)
          if (entry !== undefined) savedTimestamps.set(id, entry.updatedAt ?? entry.createdAt ?? 0)
        }
        const disk = await this.#readDiskSessions({ backupCorrupt: true })
        if (!disk.corrupt) {
          this.#mergeDiskState(disk.sessions, disk.detached, disk.backendCapabilities)
        }
        const sessions = {}
        for (const [id, mapping] of this.#mappings) {
          sessions[id] = { ...mapping }
          const stamp = mapping.updatedAt ?? mapping.createdAt ?? 0
          const detachedAt = this.#detachedIds.get(id)
          if (detachedAt !== undefined && stamp >= detachedAt) this.#detachedIds.delete(id)
        }
        const detached = {}
        const cutoff = Date.now() - DETACHED_TOMBSTONE_TTL_MS
        for (const [id, at] of this.#detachedIds) {
          if (at >= cutoff && !this.#mappings.has(id)) detached[id] = at
        }
        const backendCapabilities = {}
        for (const [backendId, caps] of this.#backendCapabilities) {
          backendCapabilities[backendId] = { ...caps }
        }
        const payload = {
          sessions,
          ...(Object.keys(detached).length > 0 ? { detached } : {}),
          ...(Object.keys(backendCapabilities).length > 0 ? { backendCapabilities } : {}),
        }
        await writeJson(this.#sessionsPath, payload)
        const info = await stat(this.#sessionsPath).catch(() => undefined)
        if (info !== undefined) {
          this.#sessionsStat = { mtimeMs: info.mtimeMs, size: info.size }
        }
        for (const [id, savedAt] of savedTimestamps) {
          const current = this.#mappings.get(id)
          if (current === undefined || (current.updatedAt ?? current.createdAt ?? 0) <= savedAt) {
            this.#dirtyMappings.delete(id)
          }
        }
      })
    }
    const next = this.#saveChain.then(write, write)
    this.#saveChain = next.catch(() => {})
    return next
  }

  /** The config option that mirrors the session mode, when the agent has one. */
  #modeOption(record) {
    return record.configOptions.find(option => option.category === 'mode')
  }

  /** Mirror the selected mode into that option's displayed value. */
  #syncModeOption(record, modeId) {
    const option = this.#modeOption(record)
    if (option === undefined || option.type === 'boolean') return
    option.currentValue = modeId
  }

  /** Adopt a mode the agent changed through its config option. */
  #syncModeFromConfig(record) {
    const option = this.#modeOption(record)
    if (option === undefined || option.type === 'boolean') return
    const modeId = String(option.currentValue ?? '')
    if (modeId === '') return
    record.currentModeId = modeId
    if (record.modes !== null && record.modes !== undefined) record.modes.currentModeId = modeId
  }

  /** Record the value the agent actually applied for one config option. */
  #rememberSelection(record, configId, fallbackOption, fallbackValue, fallbackType) {
    const applied = record.configOptions.find(option => option.id === configId)
    const selection = applied !== undefined
      ? selectionFromOption(applied)
      : fallbackType === 'boolean' || fallbackOption?.type === 'boolean'
        ? { value: Boolean(fallbackValue), type: 'boolean' }
        : { value: String(fallbackValue) }
    record.selections = { ...(record.selections ?? {}), [configId]: selection }
  }

  /** Copy the record's configuration state onto its durable mapping. */
  #updateMappingPreferences(record, { allowEmptyConfig = false } = {}) {
    const mapping = this.#mappings.get(record.dshSessionId)
    if (mapping === undefined) return
    if (record.configOptions.length > 0 || allowEmptyConfig) {
      mapping.configOptions = record.configOptions
    }
    if (record.currentModelLabel !== null && record.currentModelLabel !== undefined) {
      mapping.modelLabel = record.currentModelLabel
    } else if (allowEmptyConfig) {
      mapping.modelLabel = null
    }
    if (record.modes !== undefined && record.modes !== null) {
      mapping.modes = record.modes
    }
    if (record.modesExplicit === undefined) delete mapping.modesExplicit
    else mapping.modesExplicit = record.modesExplicit
    if (record.currentModeId !== undefined) mapping.currentModeId = record.currentModeId
    if (record.selections !== undefined && Object.keys(record.selections).length > 0) {
      mapping.selections = record.selections
    } else if (allowEmptyConfig) {
      delete mapping.selections
    }
    mapping.updatedAt = Date.now()
    this.#dirtyMappings.add(record.dshSessionId)
  }

  async #ensureRuntimeById(backendId) {
    const agentCfg = this.#agents.find(agent => agent.id === backendId)
    if (agentCfg === undefined) throw new Error(`unknown ACP agent "${backendId}"`)
    return this.#ensureRuntime(agentCfg)
  }

  async #ensureRuntime(agentCfg) {
    // One process per configured backend is the pool's contract. Serialize
    // creation per backend so two sessions starting together cannot retire the
    // process the other caller is already spawning, or leak a second one.
    const previous = this.#runtimeLocks.get(agentCfg.id) ?? Promise.resolve()
    const start = async () => {
      const existing = this.#runtimes.get(agentCfg.id)
      if (existing !== undefined) {
        // A runtime that is still starting has `ready` in flight; wait for it
        // instead of treating the not-yet-alive connection as dead.
        try { await existing.ready } catch { /* the start failed; restart below */ }
        if (existing.connection.alive) return existing
        await this.#retireRuntime(agentCfg.id)
      }
      const connection = new AcpConnection({
        command: agentCfg.command,
        args: agentCfg.args,
        env: agentEnvironment(agentCfg.env),
        cwd: this.#ctx.get('workingDirectory')?.defaultDirectory ?? process.cwd(),
        name: 'dsh-acp-client',
        version: '0.1.0',
      })
      /** @type {BackendRuntime} */
      const runtime = { id: agentCfg.id, cfg: agentCfg, connection, sessions: new Set(), ready: Promise.resolve(), lastError: null }
      this.#runtimes.set(agentCfg.id, runtime)
      this.#wire(runtime)
      runtime.ready = (async () => {
        await connection.start()
        await connection.initialize(CLIENT_CAPABILITIES)
        this.#recordBackendCapabilities(agentCfg.id, promptCapabilitiesOf(connection))
      })()
      try {
        await runtime.ready
      } catch (error) {
        runtime.lastError = error
        throw new Error(`failed to start ACP agent "${agentCfg.name}": ${error?.message ?? error}`)
      }
      return runtime
    }
    const task = previous.then(start, start)
    this.#runtimeLocks.set(agentCfg.id, task.then(() => undefined, () => undefined))
    return task
  }

  #wire(runtime) {
    const connection = runtime.connection
    connection.on('notification', ({ method, params }) => {
      if (method !== 'session/update') return
      this.#onUpdate(runtime, params)
    })
    connection.on('exit', ({ error }) => {
      runtime.lastError = error ?? new Error('ACP agent exited')
      for (const [sessionId, record] of this.#records) {
        if (record.backendId !== runtime.id) continue
        record.status = 'error'
        record.connected = false
        record.lastError = `ACP agent exited: ${runtime.lastError.message}`
        if (record.running) void this.#finishTurnWithError(record, runtime.lastError, record.pendingTurn)
      }
    })
    connection.onRequest('session/request_permission', (params, context) => this.#askPermission(params, context))
    connection.onRequest('fs/read_text_file', async (params) => {
      const record = this.#recordByAcpSession(params?.sessionId)
      if (record === undefined) throw new AcpError('unknown session', { code: -32602 })
      try {
        return await readTextFileWithin(record.cwd, String(params.path ?? ''), params.line, params.limit)
      } catch (error) {
        this.#note(record, `fs/read_text_file failed: ${String(params.path ?? '')}: ${error?.message ?? error}`)
        throw error
      }
    })
    connection.onRequest('fs/write_text_file', async (params) => {
      const record = this.#recordByAcpSession(params?.sessionId)
      if (record === undefined) throw new AcpError('unknown session', { code: -32602 })
      const target = String(params.path ?? '')
      try {
        const result = await writeTextFileWithin(record.cwd, target, String(params.content ?? ''))
        this.#note(record, `fs/write_text_file ok: ${target}`)
        return result
      } catch (error) {
        this.#note(record, `fs/write_text_file failed: ${target}: ${error?.message ?? error}`)
        throw error
      }
    })
    for (const method of ['terminal/create', 'terminal/output', 'terminal/release', 'terminal/wait_for_exit', 'terminal/kill']) {
      connection.onRequest(method, (params) => {
        this.#noteForAcpSession(params?.sessionId, `${method} blocked (terminal client capability is off)`)
        throw new AcpError('terminal client capability is not supported', { code: -32601 })
      })
    }
    connection.onRequest('elicitation/create', (params) => {
      this.#noteForAcpSession(params?.sessionId, 'elicitation/create blocked')
      throw new AcpError('elicitation is not supported', { code: -32601 })
    })
  }

  /** Append one line to a session's protocol log (bounded, shown in the composer). */
  #note(record, message) {
    if (record === undefined) return
    record.debug ??= []
    record.debug.push({ time: Date.now(), message: String(message) })
    if (record.debug.length > 80) record.debug.splice(0, record.debug.length - 80)
    this.#logger.debug?.(`acp-client[${record.dshSessionId}]: ${message}`)
  }

  #noteForAcpSession(acpSessionId, message) {
    const record = this.#recordByAcpSession(acpSessionId)
    if (record !== undefined) this.#note(record, message)
  }

  #recordByAcpSession(acpSessionId) {
    for (const record of this.#records.values()) {
      if (record.acpSessionId === acpSessionId) return record
    }
    return undefined
  }

  async #retireRuntime(backendId) {
    const runtime = this.#runtimes.get(backendId)
    if (runtime === undefined) return
    this.#runtimes.delete(backendId)
    for (const [sessionId, record] of this.#records) {
      if (record.backendId === backendId) {
        this.#abortNativeApprovals(record)
        this.#cancelInlinePermissions(record)
        // Let the native approval audit pair settle before the turn closes;
        // otherwise a late `approval/decided` would land after `turn/end`.
        await this.#settleApprovals(record).catch(() => {})
        // A runtime can be retired while a turn is open (configuration change,
        // detach, shutdown). Keep the durable log balanced instead of leaving
        // an open turn with the UI reporting idle.
        this.#closeTurnBestEffort(record, { kind: 'aborted', reason: { kind: 'disposed' } })
        record.status = 'disconnected'
        record.running = false
        record.cancelRequested = false
        record.connected = false
      }
    }
    await runtime.connection.shutdown().catch(() => {})
  }

  #cancelInlinePermissions(record) {
    for (const permission of [...record.permissions.values()]) {
      permission.cleanup?.()
      permission.resolve(permissionResponse(null))
    }
    record.permissions.clear()
  }

  async #askPermission(params, context) {
    const signal = context?.signal
    if (signal?.aborted) throw new AcpError('request cancelled', { code: -32800 })
    const record = this.#recordByAcpSession(params?.sessionId)
    if (record === undefined) return { outcome: { outcome: 'cancelled' } }
    if (record.closingTurn === true || record.cancelRequested === true || record.replaying === true) {
      return permissionResponse(null)
    }
    const id = `permission-${randomUUID()}`
    const options = Array.isArray(params?.options) ? params.options : []
    const optionLabels = options.map(option => `${option.optionId}:${option.kind ?? '?'}`).join(', ')
    this.#note(record, `permission requested for ${params?.toolCall?.toolCallId ?? 'tool'}: ${optionLabels}`)
    const approval = this.#approvalService()
    const agent = approval === undefined ? undefined : this.#ctx.agents?.get?.(record.dshSessionId)
    // DSH's own approval card can only grant or refuse once, so it serves the
    // request exactly when the agent offers that one-shot grant; other option
    // sets keep the inline panel, which can address every ACP option.
    const oneShot = options.some(option => String(option?.kind ?? '') === 'allow_once')
    if (approval === undefined) {
      this.#note(record, 'no approval service composed; using the inline permission panel')
    } else if (agent === undefined) {
      this.#note(record, 'the session has no live agent; using the inline permission panel')
    } else if (!oneShot) {
      this.#note(record, 'the agent offers no allow_once option; using the inline permission panel')
    } else {
      const entry = this.#startNativeApproval(record, params, approval, agent)
      const onAbort = () => {
        entry.controller.abort(new Error('the ACP permission request was cancelled'))
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      let outcome
      try {
        outcome = await entry.settled
      } finally {
        signal?.removeEventListener('abort', onAbort)
      }
      if (signal?.aborted) throw new AcpError('request cancelled', { code: -32800 })
      if (record.closingTurn === true || record.cancelRequested === true) return permissionResponse(null)
      if (outcome !== 'unavailable') {
        const optionId = permissionOptionFor(options, outcome)
        this.#note(record, `permission ${outcome} -> ${optionId ?? 'cancelled'}`)
        return permissionResponse(optionId ?? null)
      }
      // The approval service could not reach an answerer (no browser, lost
      // remote scope): keep the request answerable in the inline panel.
      this.#note(record, 'native approval is unavailable; using the inline permission panel')
    }
    return await new Promise((resolve, reject) => {
      const onAbort = () => {
        if (!record.permissions.delete(id)) return
        this.#note(record, `permission ${id} cancelled by peer`)
        reject(new AcpError('request cancelled', { code: -32800 }))
      }
      const cleanup = () => {
        signal?.removeEventListener('abort', onAbort)
      }
      record.permissions.set(id, { id, params, resolve, cleanup })
      signal?.addEventListener('abort', onAbort, { once: true })
    })
  }

  /** The composed DSH approval service, when this profile has one. */
  #approvalService() {
    try {
      const approval = this.#ctx.get?.('approval')
      return approval !== undefined && typeof approval.request === 'function' ? approval : undefined
    } catch {
      return undefined
    }
  }

  /**
   * Present one ACP permission through DSH's approval waterfall: the browser
   * renders the native approval card, the service applies the session policy,
   * and the ask/decide audit pair lands in this session log.
   * @param {any} record
   * @param {any} params
   * @param {{ request: (req: any) => Promise<string> }} approval
   * @param {{ id: string, session: any }} agent
   */
  #startNativeApproval(record, params, approval, agent) {
    const controller = new AbortController()
    const toolCall = params?.toolCall !== null && typeof params?.toolCall === 'object' ? params.toolCall : {}
    const callId = typeof toolCall.toolCallId === 'string' && toolCall.toolCallId !== '' ? toolCall.toolCallId : undefined
    const agentCfg = this.#agents.find(entry => entry.id === record.backendId)
    const copy = approvalCopy(agentCfg?.name ?? record.backendId, toolCall)
    const entry = { controller, settled: undefined }
    record.nativeApprovals.add(entry)
    entry.settled = (async () => {
      this.#note(record, `waiting for native approval: ${copy.subject}`)
      try {
        const outcome = await approval.request({
          agent,
          toolName: TOOL_NAME,
          ...(callId === undefined ? {} : { callId }),
          reason: copy.reason,
          displayReason: copy.displayReason,
          signal: controller.signal,
        })
        return typeof outcome === 'string' ? outcome : 'unavailable'
      } catch (error) {
        this.#note(record, `native approval unavailable: ${error?.message ?? error}`)
        return 'unavailable'
      } finally {
        record.nativeApprovals.delete(entry)
      }
    })()
    return entry
  }

  /** Withdraw every native approval of one session without waiting. */
  #abortNativeApprovals(record) {
    for (const entry of [...record.nativeApprovals]) {
      entry.controller.abort(new Error('the ACP turn was withdrawn'))
    }
  }

  /**
   * Settle every pending permission before the turn closes. Native approvals
   * must run their audit pair to completion first: the approval service
   * appends `approval/decided` when `request()` settles, and an event after
   * `turn/end` would be a crash-tail record. Inline panel requests get the
   * cancelled ACP outcome.
   * @param {any} record
   */
  async #settleApprovals(record) {
    const native = [...record.nativeApprovals]
    if (native.length > 0) {
      for (const entry of native) entry.controller.abort(new Error('the ACP turn ended'))
      await Promise.allSettled(native.map(entry => entry.settled))
    }
    this.#cancelInlinePermissions(record)
  }

  #onUpdate(runtime, params) {
    const record = this.#recordByAcpSession(params?.sessionId)
    if (record === undefined) return
    // Closing waits for queued async updates and native approvals to settle;
    // late arrivals after turn close begins would append into a closed step.
    if (record.closingTurn === true) return
    const update = params.update
    if (update === null || typeof update !== 'object') return
    const kind = update.sessionUpdate
    const terminalToolWithImages = (kind === 'tool_call' || kind === 'tool_call_update')
      && (update.status === 'completed' || update.status === 'failed')
      && record.toolCalls.get(String(update.toolCallId ?? ''))?.hasRawImages === true
    const needsAsync = (record.updatePending ?? 0) > 0 || updateHasImage(update) || terminalToolWithImages
    if (!needsAsync) {
      this.#processUpdateSync(record, update)
      return
    }
    const pending = record.pendingTurn
    record.updatePending = (record.updatePending ?? 0) + 1
    const task = (record.updateChain ?? Promise.resolve()).then(async () => {
      try {
        if (pending !== undefined && record.pendingTurn !== pending) return
        await this.#processUpdateAsync(record, update)
      } catch (error) {
        this.#logger.warn(`acp-client: update "${kind}" failed: ${error?.message ?? error}`)
      } finally {
        record.updatePending = Math.max(0, (record.updatePending ?? 1) - 1)
      }
    })
    record.updateChain = task.catch(() => {})
  }

  #trackBackgroundTask(record, update) {
    const kind = update.sessionUpdate
    if (kind !== 'tool_call' && kind !== 'tool_call_update') return
    const callId = String(update.toolCallId ?? '')
    if (callId === '') return
    const terminal = update.status === 'completed' || update.status === 'failed'
    const task = terminal ? undefined : backgroundTaskOf(update)
    if (task !== undefined) record.backgroundTasks.set(callId, { callId, ...task })
    else if (terminal) record.backgroundTasks.delete(callId)
  }

  #processUpdateSync(record, update) {
    record.lastUpdateAt = Date.now()
    record.backgroundTasks ??= new Map()
    const kind = update.sessionUpdate
    if (record.replaying === true) {
      if (kind === 'available_commands_update') record.commands = normalizeCommands(update.availableCommands)
      else if (kind === 'usage_update') record.usage = { used: update.used ?? null, size: update.size ?? null, cost: update.cost ?? null }
      return
    }
    this.#trackBackgroundTask(record, update)
    try {
      switch (kind) {
        case 'agent_message_chunk': {
          const text = chunkTextOf(update.content)
          if (text !== '') this.#appendText(record, text)
          break
        }
        case 'agent_thought_chunk':
          if (update.content?.type === 'text') this.#appendReasoning(record, String(update.content.text ?? ''))
          break
        case 'tool_call':
          this.#onToolCallSync(record, update)
          break
        case 'tool_call_update':
          this.#onToolCallUpdateSync(record, update)
          break
        default:
          this.#processControlUpdate(record, update)
      }
    } catch (error) {
      this.#logger.warn(`acp-client: update "${kind}" failed: ${error?.message ?? error}`)
    }
  }

  async #processUpdateAsync(record, update) {
    record.lastUpdateAt = Date.now()
    record.backgroundTasks ??= new Map()
    const kind = update.sessionUpdate
    if (record.replaying === true) {
      if (kind === 'available_commands_update') record.commands = normalizeCommands(update.availableCommands)
      else if (kind === 'usage_update') record.usage = { used: update.used ?? null, size: update.size ?? null, cost: update.cost ?? null }
      return
    }
    this.#trackBackgroundTask(record, update)
    switch (kind) {
      case 'agent_message_chunk': {
        if (update.content !== null && typeof update.content === 'object' && update.content.type === 'image') {
          const ref = await this.#saveIncomingImage(update.content, record)
          if (ref !== undefined) this.#appendImage(record, ref)
          else {
            const fallback = chunkTextOf(update.content)
            if (fallback !== '') this.#appendText(record, fallback)
          }
          return
        }
        const text = chunkTextOf(update.content)
        if (text !== '') this.#appendText(record, text)
        return
      }
      case 'agent_thought_chunk':
        if (update.content?.type === 'text') this.#appendReasoning(record, String(update.content.text ?? ''))
        return
      case 'tool_call':
        await this.#onToolCallAsync(record, update)
        return
      case 'tool_call_update':
        await this.#onToolCallUpdateAsync(record, update)
        return
      default:
        this.#processControlUpdate(record, update)
    }
  }

  #processControlUpdate(record, update) {
    const kind = update.sessionUpdate
    switch (kind) {
      case 'plan':
        record.plan = normalizePlanEntries(update.entries)
        break
      case 'available_commands_update':
        record.commands = normalizeCommands(update.availableCommands)
        break
      case 'config_option_update':
        // While reconnecting, an agent may announce its process defaults
        // before the saved selections are applied; those must not stick.
        if (record.restoring === true) break
        record.configOptions = normalizeConfigOptions(update.configOptions)
        this.#writeModelSelection(record)
        this.#syncModeFromConfig(record)
        record.selections = selectionsFromConfigOptions(record.configOptions) ?? record.selections
        this.#updateMappingPreferences(record, { allowEmptyConfig: true })
        void this.#saveMappings().catch(() => {})
        break
      case 'usage_update':
        record.usage = { used: update.used ?? null, size: update.size ?? null, cost: update.cost ?? null }
        break
      case 'current_mode_update': {
        if (record.restoring === true) break
        const modeId = typeof update.currentModeId === 'string' ? update.currentModeId : ''
        if (modeId !== '') {
          record.currentModeId = modeId
          if (record.modes !== null && record.modes !== undefined) record.modes.currentModeId = modeId
          this.#syncModeOption(record, modeId)
          const modeOption = this.#modeOption(record)
          if (modeOption !== undefined) {
            record.selections = { ...(record.selections ?? {}), [modeOption.id]: { value: modeId } }
          }
          this.#updateMappingPreferences(record)
          void this.#saveMappings().catch(() => {})
        }
        break
      }
      case 'session_info_update':
        if (typeof update.title === 'string' && update.title !== '') this.#setTitle(record, update.title)
        break
      default:
        this.#logger.debug?.(`acp-client: unhandled update ${kind}`)
    }
  }

  #pendingTurn(record) {
    const pending = record.pendingTurn
    if (pending === undefined) throw new Error('no open ACP turn')
    return pending
  }

  #ensureStep(record) {
    const session = this.#ctx.sessions.get(record.dshSessionId)
    if (session === undefined) throw new Error('session is not live')
    const pending = this.#pendingTurn(record)
    if (pending.stepOpen) return
    pending.step += 1
    session.append('step/start', { turn: pending.turn, step: pending.step })
    pending.stepOpen = true
  }

  /**
   * Close the open step. Unsettled tool calls may only remain open across a
   * segment boundary while the turn itself is still running; the DSH step
   * contract is applied only when the turn is actually being closed.
   */
  #closeStep(record, { final = false } = {}) {
    record.backgroundTasks ??= new Map()
    const session = this.#ctx.sessions.get(record.dshSessionId)
    const pending = record.pendingTurn
    if (session === undefined || pending === undefined || !pending.stepOpen) return
    // A background command may still be running when the agent starts a new
    // text segment. Keep the call open instead of lying about a failure; the
    // eventual terminal update is appended in the same still-open step. Only
    // a real turn close settles what never reported a result.
    if (!final && (record.openTools?.size ?? 0) > 0) return
    for (const callId of [...(record.openTools ?? [])]) {
      const tool = record.toolCalls.get(callId)
      const task = record.backgroundTasks.get(callId)
      const suffix = task?.taskId === undefined || task.taskId === '' ? '' : ` (${task.taskId})`
      const text = task === undefined
        ? 'The ACP turn ended before this tool reported a result. Its outcome is unknown.'
        : `The ACP agent still had this tool running as a background task${suffix} when the turn ended. Its result is unavailable.`
      this.#settleToolSync(record, {
        toolCallId: callId,
        status: 'failed',
        synthetic: true,
        content: [{ type: 'content', content: { type: 'text', text } }],
      }, tool)
    }
    record.openTools?.clear()
    session.append('step/end', { turn: pending.turn, step: pending.step })
    pending.stepOpen = false
    pending.stepCommitted = false
    pending.liveRetainedStep = undefined
  }

  #appendText(record, text) {
    if (text === '') return
    const pending = this.#pendingTurn(record)
    if (pending.segmentCommitted === true) {
      // Do not close a step while an ACP background tool is still open: the
      // next assistant message can share the step, and the eventual tool
      // result will settle in place. When nothing is open, keep the normal
      // one-step-per-segment presentation.
      if ((record.openTools?.size ?? 0) === 0) this.#closeStep(record)
      pending.segmentCommitted = false
    }
    this.#ensureStep(record)
    this.#startLive(record, pending)
    const last = pending.blocks.at(-1)
    const chunk = { time: Date.now(), text }
    if (last?.type === 'text') last.chunks.push(chunk)
    else pending.blocks.push({ type: 'text', chunks: [chunk] })
    this.#emitLiveChunk(record, pending, 'text-delta', text, LIVE_TEXT_BLOCK)
  }

  #appendImage(record, attachment) {
    const pending = this.#pendingTurn(record)
    if (pending.segmentCommitted === true) {
      if ((record.openTools?.size ?? 0) === 0) this.#closeStep(record)
      pending.segmentCommitted = false
    }
    this.#ensureStep(record)
    pending.blocks.push({ type: 'image', attachment })
  }

  #appendReasoning(record, text) {
    if (text === '') return
    const pending = this.#pendingTurn(record)
    if (pending.segmentCommitted === true) {
      if ((record.openTools?.size ?? 0) === 0) this.#closeStep(record)
      pending.segmentCommitted = false
    }
    this.#ensureStep(record)
    this.#startLive(record, pending)
    pending.reasoning.push({ time: Date.now(), text })
    this.#emitLiveChunk(record, pending, 'reasoning-delta', text, LIVE_REASONING_BLOCK)
  }

  #startLive(record, pending) {
    if (pending.live !== undefined) return
    // ClientAssistantStream retains the previous live attempt for (turn, step)
    // until step/end arrives. Starting another live attempt while an open tool
    // keeps the same step open would force a client rebaseline (full window
    // replace); skip live frames for the secondary segment and let the durable
    // assistant/message commit normally.
    if (pending.liveRetainedStep === pending.step) return
    // Every live frame consumes the next revision: the host accumulator and
    // the client follow stream both require frame.revision === previous + 1.
    record.liveRevision += 1
    pending.live = {
      attemptId: `acp-${randomUUID()}`,
      index: 0,
    }
    this.#emitLive(record, {
      type: 'start',
      attemptId: pending.live.attemptId,
      revision: record.liveRevision,
      turn: pending.turn,
      step: pending.step,
    })
  }

  #emitLiveChunk(record, pending, type, text, blockIndex) {
    if (pending.live === undefined) return
    record.liveRevision += 1
    this.#emitLive(record, {
      type: 'chunk',
      attemptId: pending.live.attemptId,
      revision: record.liveRevision,
      index: pending.live.index,
      time: Date.now(),
      chunk: { type, index: blockIndex, text },
    })
    pending.live.index += 1
  }

  #endLive(record, pending, outcome) {
    if (pending.live === undefined) return
    record.liveRevision += 1
    this.#emitLive(record, {
      type: 'end',
      attemptId: pending.live.attemptId,
      revision: record.liveRevision,
      index: pending.live.index,
      outcome,
    })
    if (outcome?.kind === 'committed' && outcome.eventType === 'assistant/message') {
      pending.liveRetainedStep = pending.step
    }
    pending.live = undefined
  }

  #emitLive(record, frame) {
    const session = this.#ctx.sessions.get(record.dshSessionId)
    if (session === undefined) return
    const agent = this.#ctx.agents.get(record.dshSessionId) ?? { session }
    try {
      this.#ctx.emit('agent/assistant-stream', { agent, frame })
    } catch {
      // Live presentation is optional; the durable message still lands.
    }
  }

  /**
   * Commit buffered assistant text/reasoning as one durable message.
   * Tool calls must be advertised here (as `tool-call` content blocks) before
   * their `tool/call` events; the session format rejects unadvertised calls.
   * @param {any} record
   * @param {{ callId: string, name?: string, arguments: string }[]} [toolCalls]
   */
  #flushAssistant(record, toolCalls = []) {
    const session = this.#ctx.sessions.get(record.dshSessionId)
    const pending = record.pendingTurn
    if (session === undefined || pending === undefined) return
    if (pending.blocks.length === 0 && pending.reasoning.length === 0 && toolCalls.length === 0) return
    // If a secondary segment buffered without a live attempt while a tool held
    // the previous step open, and all open tools have since settled, close that
    // step first so this durable message lands in a fresh (turn, step) instead
    // of overwriting the previous assistant-step node.
    if (pending.stepCommitted === true && (record.openTools?.size ?? 0) === 0 && pending.live === undefined) {
      this.#closeStep(record)
    }
    this.#ensureStep(record)
    const content = []
    const stream = []
    if (pending.reasoning.length > 0) {
      const normalizedReasoning = normalizeMarkdownFileLinksWithEdits(pending.reasoning.map(chunk => chunk.text).join(''))
      const blockIndex = content.length
      content.push({ type: 'reasoning', text: normalizedReasoning.text })
      const chunks = applyEditsToChunks(pending.reasoning, normalizedReasoning.edits)
      stream.push(streamRecord('reasoning-chunks', chunks, blockIndex))
    }
    for (const block of pending.blocks) {
      if (block.type === 'text') {
        const normalizedText = normalizeMarkdownFileLinksWithEdits(block.chunks.map(chunk => chunk.text).join(''))
        const blockIndex = content.length
        content.push({ type: 'text', text: normalizedText.text })
        const chunks = applyEditsToChunks(block.chunks, normalizedText.edits)
        stream.push(streamRecord('text-chunks', chunks, blockIndex))
      } else if (block.type === 'image') {
        content.push({ type: 'image', attachment: block.attachment })
      }
    }
    for (const call of toolCalls) {
      const blockIndex = content.length
      content.push({ type: 'tool-call', id: call.callId, name: call.name ?? TOOL_NAME, arguments: call.arguments })
      stream.push({
        type: 'tool-call-chunks',
        time0: Date.now(),
        index: blockIndex,
        dt: [],
        id: call.callId,
        name: call.name ?? TOOL_NAME,
        args: [call.arguments],
      })
    }
    const message = {
      id: `msg-${randomUUID()}`,
      role: 'assistant',
      content,
      source: {
        kind: 'model',
        provider: `acp:${record.backendId}`,
        model: record.currentModelId ?? 'acp',
      },
    }
    const seq = session.append('assistant/message', {
      turn: pending.turn,
      step: pending.step,
      message,
      stream,
    }, { surfaceOp: 'append' }).seq
    this.#endLive(record, pending, { kind: 'committed', eventType: 'assistant/message', seq })
    pending.blocks = []
    pending.reasoning = []
    pending.stepCommitted = true
    pending.segmentCommitted = true
  }

  #registerToolCall(record, update) {
    const pending = this.#pendingTurn(record)
    const session = this.#ctx.sessions.get(record.dshSessionId)
    if (session === undefined) return undefined
    if (pending.segmentCommitted === true) {
      // Consecutive tool calls without intervening text must start a fresh step
      // once prior tools have settled; reusing (turn, step) causes ui-chat's
      // assistant-step node to overwrite earlier text/reasoning in that step.
      if ((record.openTools?.size ?? 0) === 0) this.#closeStep(record)
      pending.segmentCommitted = false
    }
    const callId = String(update.toolCallId ?? `tool-${randomUUID()}`)
    // Shape the call for the native harness card family it belongs to. The
    // assistant advertisement and the tool/call event must agree on the name
    // and arguments, so both are derived once here.
    const presentation = presentToolCall(update)
    const raw = presentation.arguments
    // The assistant message advertises this call before the tool/call event;
    // this is the session format's tool lifecycle contract.
    this.#flushAssistant(record, [{ callId, name: presentation.name, arguments: raw }])
    this.#ensureStep(record)
    session.append('tool/call', {
      turn: pending.turn,
      step: pending.step,
      callId,
      name: presentation.name,
      arguments: raw,
    })
    const rawContent = Array.isArray(update.content) ? update.content : undefined
    const tool = {
      callId,
      title: update.title ?? '',
      kind: update.kind ?? '',
      status: update.status ?? 'pending',
      content: stripToolContentImageData(rawContent) ?? [],
      ...(rawContent !== undefined && contentHasImage(rawContent) ? { rawContent, hasRawImages: true } : {}),
      ...(Array.isArray(update.locations) ? { locations: update.locations } : {}),
      ...(update.rawInput === undefined ? {} : { rawInput: update.rawInput }),
      ...(update.rawOutput === undefined ? {} : { rawOutput: update.rawOutput }),
      presentation,
    }
    record.toolCalls.set(callId, tool)
    record.openTools?.add(callId)
    this.#note(record, `tool_call ${callId}: ${update.title ?? ''} (${update.kind ?? 'other'}) ${update.status ?? 'pending'}`)
    return tool
  }

  #applyToolUpdateFields(tool, update) {
    if (update.title !== undefined) tool.title = update.title
    if (update.kind !== undefined) tool.kind = update.kind
    if (update.status !== undefined) tool.status = update.status
    if (update.content !== undefined) {
      tool.content = stripToolContentImageData(update.content) ?? []
      if (contentHasImage(update.content)) {
        tool.rawContent = update.content
        tool.hasRawImages = true
      } else {
        delete tool.rawContent
        tool.hasRawImages = false
      }
    }
    if (update.locations !== undefined) tool.locations = update.locations
    if (update.rawInput !== undefined) tool.rawInput = update.rawInput
    if (update.rawOutput !== undefined) tool.rawOutput = update.rawOutput
  }

  #onToolCallSync(record, update) {
    const tool = this.#registerToolCall(record, update)
    if (tool === undefined) return
    if (update.status === 'completed' || update.status === 'failed') {
      this.#settleToolSync(record, update, tool)
    }
  }

  async #onToolCallAsync(record, update) {
    const tool = this.#registerToolCall(record, update)
    if (tool === undefined) return
    if (update.status === 'completed' || update.status === 'failed') {
      await this.#settleToolAsync(record, update, tool)
    }
  }

  #onToolCallUpdateSync(record, update) {
    const pending = record.pendingTurn
    if (pending === undefined) return
    const callId = String(update.toolCallId ?? '')
    if (callId === '') return
    const tool = record.toolCalls.get(callId)
    if (tool === undefined) {
      this.#onToolCallSync(record, { ...update, toolCallId: callId })
      return
    }
    this.#applyToolUpdateFields(tool, update)
    if (update.status !== 'completed' && update.status !== 'failed') return
    this.#note(record, `tool_call_update ${callId}: ${update.status}`)
    this.#settleToolSync(record, update, tool)
  }

  async #onToolCallUpdateAsync(record, update) {
    const pending = record.pendingTurn
    if (pending === undefined) return
    const callId = String(update.toolCallId ?? '')
    if (callId === '') return
    const tool = record.toolCalls.get(callId)
    if (tool === undefined) {
      await this.#onToolCallAsync(record, { ...update, toolCallId: callId })
      return
    }
    this.#applyToolUpdateFields(tool, update)
    if (update.status !== 'completed' && update.status !== 'failed') return
    this.#note(record, `tool_call_update ${callId}: ${update.status}`)
    await this.#settleToolAsync(record, update, tool)
  }

  /** Save inline images on one settling ACP tool content list. */
  async #saveToolImages(content, record) {
    const savedByBlock = new Map()
    const savedImages = []
    for (const entry of Array.isArray(content) ? content : []) {
      if (entry === null || typeof entry !== 'object') continue
      const inner = entry.type === 'content' || entry.content !== undefined ? entry.content : entry
      if (inner === null || typeof inner !== 'object' || inner.type !== 'image') continue
      const ref = await this.#saveIncomingImage(inner, record)
      if (ref !== undefined) {
        savedByBlock.set(inner, ref)
        savedImages.push(ref)
      }
    }
    return { savedByBlock, savedImages }
  }

  /** Append one durable tool result for a terminal ACP tool status (text-only / synthetic fast path). */
  #settleToolSync(record, update, tool) {
    this.#commitToolResult(record, update, tool, undefined, [])
  }

  /** Save any inline tool images and append the durable tool result. */
  async #settleToolAsync(record, update, tool) {
    const pending = record.pendingTurn
    if (pending === undefined) return
    if (tool?.settled === true) return
    const rawContent = Array.isArray(update.content) ? update.content : tool?.rawContent
    const { savedByBlock, savedImages } = await this.#saveToolImages(rawContent, record)
    if (record.pendingTurn !== pending) return
    this.#commitToolResult(record, update, tool, savedByBlock, savedImages, rawContent)
  }

  #commitToolResult(record, update, tool, savedByBlock, savedImages, rawContentOverride) {
    const pending = record.pendingTurn
    if (pending === undefined) return
    if (tool?.settled === true) return
    if (tool !== undefined) {
      tool.settled = true
      delete tool.rawContent
      tool.hasRawImages = false
    }
    const session = this.#ctx.sessions.get(record.dshSessionId)
    if (session === undefined) return
    const callId = String(update.toolCallId ?? '')
    record.openTools?.delete(callId)
    record.backgroundTasks?.delete(callId)
    const rawContent = rawContentOverride ?? (Array.isArray(update.content) ? update.content : tool?.content)
    const rawSettled = {
      ...mergeToolCall(tool, update),
      toolCallId: callId,
      ...(rawContent === undefined ? {} : { content: rawContent }),
    }
    const sanitizedContent = stripToolContentImageData(rawContent, savedByBlock)
    if (tool !== undefined && sanitizedContent !== undefined) tool.content = sanitizedContent
    const sanitizedSettled = {
      ...rawSettled,
      ...(sanitizedContent === undefined ? {} : { content: sanitizedContent }),
    }
    // A closer invented at turn end keeps its explanatory text instead of a
    // native card's empty result.
    const presented = update.synthetic === true
      ? null
      : presentToolResult(sanitizedSettled, { cwd: record.cwd, status: update.status, images: savedImages })
    session.append('tool/result', {
      turn: pending.turn,
      step: pending.step,
      message: {
        id: `msg-${randomUUID()}`,
        role: 'tool',
        content: presented === null ? toolResultContent(rawSettled, savedByBlock) : presented.content,
        source: { kind: 'tool', callId },
        toolCallId: callId,
        isError: update.status === 'failed',
      },
      ...(update.status === 'failed' ? { error: { name: 'AcpToolError', code: 'ACP_TOOL_FAILED' } } : {}),
      meta: compactJson(presented === null ? toolMeta(rawSettled, savedByBlock) : presented.meta),
    }, { surfaceOp: 'append' })
    this.#note(record, `tool_result ${callId}: ${update.status}`)
  }

  #isUserPinnedTitle(session) {
    const titleService = this.#ctx.get?.('sessionTitle')
    if (titleService !== undefined && typeof titleService.get === 'function') {
      return titleService.get(session)?.source?.kind === 'user'
    }
    const events = typeof session.snapshotEvents === 'function' ? session.snapshotEvents() : undefined
    if (Array.isArray(events)) {
      for (let i = events.length - 1; i >= 0; i -= 1) {
        if (events[i]?.type === 'session/title') {
          return events[i]?.data?.source?.kind === 'user'
        }
      }
    }
    return false
  }

  #setTitle(record, title) {
    const session = this.#ctx.sessions.get(record.dshSessionId)
    if (session === undefined) return
    if (this.#isUserPinnedTitle(session)) {
      this.#note(record, 'ignored a title update over a user-pinned title')
      return
    }
    // A cold reconnect can announce the provider's stored title after the
    // user message is logged but before this turn's prompt reaches the agent;
    // the prompt's own title should win.
    if (record.running === true && record.promptSent !== true) {
      this.#note(record, 'ignored a title update before the prompt was sent')
      return
    }
    const cleanTitle = normalizeTitleText(title, 200)
    if (cleanTitle === '') {
      this.#note(record, 'ignored an empty or control-only title update')
      return
    }
    // The session format requires a provider title to reference at least one
    // user message (`messageSeqs`); a cold resume can announce a title before
    // this process has written a prompt. Dropping that update is safe: the
    // session already keeps its previous title.
    const messageSeqs = record.userMessageSeqs ?? []
    if (messageSeqs.length === 0) {
      this.#note(record, 'ignored a title update before the first user message')
      return
    }
    try {
      session.append('session/title', {
        title: cleanTitle,
        messageSeqs,
        source: {
          kind: 'provider',
          provider: 'acp-client',
          model: { provider: `acp:${record.backendId}`, model: record.currentModelId ?? 'acp' },
        },
      })
    } catch {
      // A title is non-fatal; the session keeps its fallback title.
    }
  }

  #writeModelSelection(record) {
    const option = record.configOptions.find(entry => entry.category === 'model')
    const current = option?.options?.find?.(entry => entry.value === option.currentValue)
    record.currentModelLabel = current?.name ?? option?.currentValue ?? null
    record.currentModelId = option?.currentValue ?? null
  }

  /** Keep #guards and archive hooks aligned with DSH host events. */
  #installLifecycleHooks() {
    for (const dispose of this.#lifecycleDisposers.splice(0)) {
      try { dispose?.() } catch { /* already disposed */ }
    }
    if (typeof this.#ctx.on !== 'function') return
    const register = (event, listener) => {
      const dispose = this.#ctx.on(event, listener)
      if (typeof dispose === 'function') this.#lifecycleDisposers.push(dispose)
    }
    register('agent/created', async ({ agent }) => {
      if (this.#disposed) return
      await this.syncMappings()
      const id = agent?.session?.id ?? agent?.id
      if (typeof id === 'string' && this.#mappings.has(id)) {
        this.#installAgentGuard(id, agent)
      }
    })
    register('agent/disposed', ({ agent }) => {
      const id = agent?.session?.id ?? agent?.id
      if (typeof id !== 'string') return
      const dispose = this.#guards.get(id)
      if (dispose === undefined) return
      this.#guards.delete(id)
      try { dispose() } catch { /* already disposed */ }
    })
    register('workspace/session-activity', async ({ sessionId }, next) => {
      if (!this.#disposed) await this.syncMappings()
      const running = this.#records.get(sessionId)?.running === true
      const rest = await next()
      const list = Array.isArray(rest) ? rest : []
      if (!running) return list
      return [{ kind: 'turn' }, ...list]
    })
    register('workspace/session-stop', async ({ sessionId }) => {
      if (this.#disposed) return
      await this.syncMappings()
      if (this.#records.get(sessionId)?.running === true) {
        await this.cancel(sessionId).catch(() => {})
      }
    })
  }

  /** Install a guard that keeps the dormant harness agent from running. */
  #installAgentGuard(sessionId, providedAgent) {
    if (this.#guards.has(sessionId)) return
    const agent = providedAgent ?? this.#ctx.agents.get(sessionId)
    if (agent === undefined || typeof agent.ctx?.on !== 'function') return
    try {
      const dispose = agent.ctx.on('agent/pre-step', () => ({ kind: 'reject' }))
      this.#guards.set(sessionId, dispose)
    } catch {
      // The guard is a safety net; the composer never drives this agent.
    }
  }

  #clearCancelTimer(record) {
    if (record.cancelTimer === undefined) return
    clearTimeout(record.cancelTimer)
    record.cancelTimer = undefined
  }

  #armCancelTimer(record, pending) {
    this.#clearCancelTimer(record)
    const timer = setTimeout(() => {
      if (record.cancelTimer !== timer) return
      record.cancelTimer = undefined
      if (record.pendingTurn !== pending || record.cancelRequested !== true) return
      if (record.closingTurn === true) return
      void this.#forceCloseCancelledTurn(record, pending)
    }, this.#cancelSettleTimeoutMs)
    timer.unref?.()
    record.cancelTimer = timer
  }

  /** Clear the in-memory turn state once its durable turn/end was written. */
  #clearTurn(record) {
    record.pendingTurn = undefined
    record.running = false
    record.cancelRequested = false
    record.backgroundTasks?.clear()
    record.lastUpdateAt = Date.now()
    this.#clearCancelTimer(record)
  }

  /**
   * Close a turn without waiting for the agent, for a cancellation that never
   * settles or a runtime being retired. Keeps the durable log balanced when
   * possible; returns whether the turn was actually cleared.
   * @param {any} record
   * @param {any} reason turn/end reason
   * @returns {boolean} whether the local turn was closed
   */
  #closeTurnBestEffort(record, reason) {
    const pending = record.pendingTurn
    if (pending === undefined) {
      this.#clearTurn(record)
      return true
    }
    const session = this.#ctx.sessions.get(record.dshSessionId)
    let closed = session === undefined
    if (session !== undefined) {
      try { this.#flushAssistant(record) } catch (error) {
        this.#logger.warn(`acp-client: could not flush the final assistant message: ${error?.message ?? error}`)
      }
      try { this.#closeStep(record, { final: true }) } catch (error) {
        this.#logger.warn(`acp-client: could not close the final ACP step: ${error?.message ?? error}`)
      }
      try {
        session.append('turn/end', { turn: pending.turn, reason })
        record.lastTurn = {
          reason: reason?.kind === 'completed' ? 'completed' : reason?.kind === 'error' ? 'error' : 'aborted',
          at: Date.now(),
        }
        closed = true
      } catch (error) {
        this.#logger.warn(`acp-client: could not close the ACP turn: ${error?.message ?? error}`)
      }
    }
    if (closed) this.#clearTurn(record)
    return closed
  }

  /**
   * The user cancelled, but the agent never settled `session/prompt`. Close the
   * durable turn as aborted, mark the connection for a reconnect, and close the
   * remote ACP session so its background task cannot hold later prompts.
   * @param {any} record
   * @param {any} pending
   */
  async #forceCloseCancelledTurn(record, pending) {
    if (record.pendingTurn !== pending || record.cancelRequested !== true) return
    if (record.closingTurn === true) return
    this.#note(record, 'cancel did not settle; closing the turn locally')
    record.lastError = 'The ACP agent did not finish the cancelled turn; the turn was closed locally.'
    this.#abortNativeApprovals(record)
    this.#cancelInlinePermissions(record)
    const closed = this.#closeTurnBestEffort(record, { kind: 'aborted', reason: { kind: 'user' } })
    if (!closed) {
      record.status = 'error'
      record.lastError = 'The ACP turn could not be closed locally; the agent is still running.'
      return
    }
    record.status = 'idle'
    record.connected = false
    const runtime = this.#runtimes.get(record.backendId)
    const mapping = this.#mappings.get(record.dshSessionId)
    if (runtime !== undefined && mapping !== undefined && runtime.connection.alive) {
      runtime.sessions.delete(mapping.acpSessionId)
      try {
        await runtime.connection.closeSession(mapping.acpSessionId)
      } catch {
        // The next prompt reconnects and falls back to resume/load/new.
      }
    }
  }

  async #runPrompt(record, admittedParts, pending, { hasImages = false } = {}) {
    const session = this.#ctx.sessions.get(record.dshSessionId)
    try {
      const runtime = await this.#ensureRuntimeForRecord(record)
      // A turn closed while the agent was connecting must not touch the turn
      // that a newer prompt may have admitted in the meantime.
      if (record.pendingTurn !== pending) return
      // Cancelling while the agent was still connecting must not start the turn.
      if (record.cancelRequested === true) {
        await this.#finishTurn(record, 'cancelled', pending)
        return
      }
      const promptCaps = promptCapabilitiesOf(runtime.connection)
      if (promptCaps !== undefined) this.#recordBackendCapabilities(record.backendId, promptCaps)
      if (hasImages && runtime.connection.agentCapabilities?.promptCapabilities?.image !== true) {
        throw new AcpError('This ACP agent does not advertise image prompt support.')
      }
      const blocks = await this.#toAcpPromptBlocks(admittedParts)
      if (record.pendingTurn !== pending) return
      if (record.cancelRequested === true) {
        await this.#finishTurn(record, 'cancelled', pending)
        return
      }
      record.promptSent = true
      const response = await runtime.connection.prompt({ sessionId: record.acpSessionId, blocks })
      await this.#finishTurn(record, record.cancelRequested ? 'cancelled' : response?.stopReason, pending)
    } catch (error) {
      await this.#finishTurnWithError(record, error, pending)
    } finally {
      if (session !== undefined) {
        void this.#ctx.sessions.flush(session).catch(() => {})
      }
    }
  }

  /** Notify root deliverables observers (e.g. workspace-changes) before `turn/end` commits. */
  async #beforeTurnEnd(record, session, turn) {
    if (session === undefined || typeof this.#ctx.serial !== 'function') return
    const controller = new AbortController()
    try {
      const carrier = await turnStoppingCarrier(session)
      await this.#ctx.serial(carrier, 'agent/turn-stopping', {
        agent: { session },
        turn,
        signal: controller.signal,
      })
    } catch (error) {
      this.#logger.warn(`acp-client: turn-stopping observer failed: ${error?.message ?? error}`)
      this.#note(record, `turn-stopping hook failed: ${error?.message ?? error}`)
    }
  }

  async #finishTurn(record, stopReason, pending) {
    if (record.closingTurn === true) return
    if (record.pendingTurn !== pending) return
    record.closingTurn = true
    try {
      await (record.updateChain ?? Promise.resolve()).catch(() => {})
      const session = this.#ctx.sessions.get(record.dshSessionId)
      this.#clearCancelTimer(record)
      if (session === undefined || pending === undefined) {
        this.#clearTurn(record)
        record.status = 'idle'
        return
      }
      this.#flushAssistant(record)
      this.#closeStep(record, { final: true })
      this.#note(record, `prompt settled: ${stopReason ?? 'unknown'}`)
      const cancelled = record.cancelRequested === true || stopReason === 'cancelled'
      const reason = cancelled
        ? { kind: 'aborted', reason: { kind: 'user' } }
        : { kind: 'completed' }
      await this.#settleApprovals(record)
      await this.#beforeTurnEnd(record, session, pending.turn)
      session.append('turn/end', { turn: pending.turn, reason })
      record.lastTurn = { reason: cancelled ? 'aborted' : 'completed', at: Date.now() }
      this.#clearTurn(record)
      record.status = 'idle'
    } finally {
      record.closingTurn = false
    }
  }

  async #finishTurnWithError(record, error, pending) {
    if (record.closingTurn === true) return
    if (record.pendingTurn !== pending) return
    record.closingTurn = true
    try {
      await (record.updateChain ?? Promise.resolve()).catch(() => {})
      const session = this.#ctx.sessions.get(record.dshSessionId)
      const message = error instanceof AcpError ? error.message : String(error?.message ?? error)
      record.lastError = message
      this.#note(record, `prompt failed: ${message}`)
      let closed = false
      if (session !== undefined && pending !== undefined) {
        try { this.#flushAssistant(record) } catch (flushError) {
          this.#logger.warn(`acp-client: could not flush failed assistant message: ${flushError?.message ?? flushError}`)
        }
        try { this.#closeStep(record, { final: true }) } catch (stepError) {
          this.#logger.warn(`acp-client: could not close failed step: ${stepError?.message ?? stepError}`)
        }
        await this.#settleApprovals(record).catch((approvalError) => {
          this.#logger.warn(`acp-client: failed to settle approvals on error: ${approvalError?.message ?? approvalError}`)
        })
        await this.#beforeTurnEnd(record, session, pending.turn)
        try {
          session.append('turn/end', {
            turn: pending.turn,
            reason: { kind: 'error', error: { message, code: 'ACP_AGENT_ERROR' } },
          })
          closed = true
        } catch (appendError) {
          this.#logger.warn(`acp-client: failed to close a failed turn: ${appendError?.message ?? appendError}`)
          this.#note(record, `could not close the failed turn: ${appendError?.message ?? appendError}`)
        }
      } else {
        await this.#settleApprovals(record).catch(() => {})
        closed = true
      }
      void closed
      this.#clearTurn(record)
      record.lastTurn = { reason: 'error', at: Date.now() }
      record.status = 'error'
    } finally {
      record.closingTurn = false
    }
  }

  /**
   * Make one persisted session live and writable.
   * Sessions created in this process are already live; after a host restart
   * this opens the log for write, closes an orphaned turn, and publishes it.
   */
  async #ensureLiveSession(sessionId) {
    const live = this.#ctx.sessions.get(sessionId)
    if (live !== undefined) {
      this.#installAgentGuard(sessionId)
      return live
    }
    if (this.#hostSessions.has(sessionId)) return this.#hostSessions.get(sessionId).session
    // A cold session resumes through the Session controller so the harness owns
    // its writer and publishes the live Agent: DSH's approval card routes a
    // permission request through that Agent, so the inline panel would be the
    // only fallback without one. The manual open below stays for compositions
    // that expose no controller (headless, tests).
    const controller = this.#ctx.get?.('sessionController')
    if (controller !== undefined && typeof controller.resolveAgent === 'function') {
      const resolved = await controller.resolveAgent(sessionId)
      if (resolved?.agent !== undefined && resolved.agent.session !== undefined) {
        this.#installAgentGuard(sessionId)
        return this.#ctx.sessions.get(sessionId) ?? resolved.agent.session
      }
      if (resolved?.error !== undefined) {
        const failure = new Error(resolved.error.message ?? `could not open session "${sessionId}"`)
        if (resolved.error.code !== undefined) failure.code = resolved.error.code
        throw failure
      }
    }
    const sessionData = this.#ctx.get?.('sessionData')
    if (sessionData !== undefined && typeof sessionData.open === 'function') {
      const data = await sessionData.open(sessionId, { mode: 'write' })
      try {
        const session = this.#ctx.sessions.prepare(data, { mode: 'restore' })
        if (typeof data.flush === 'function') await data.flush()
        const detach = this.#ctx.sessions.enter(session)
        this.#ctx.sessions.announce(session)
        this.#hostSessions.set(sessionId, { session, data, detach })
        return session
      } catch (error) {
        await data.close?.().catch(() => {})
        throw error
      }
    }
    const persistence = this.#ctx.get?.('sessionPersistence')
    if (persistence === undefined) throw new Error('session persistence is not available')
    const handle = await persistence.open(sessionId, 'write')
    try {
      const read = await handle.read(0)
      const events = [...read.events]
      const orphan = orphanedTurn(events)
      const closers = []
      if (orphan !== undefined) {
        let seq = events.length
        if (orphan.step !== undefined) {
          closers.push({ type: 'step/end', seq: seq++, time: Date.now(), data: { turn: orphan.turn, step: orphan.step } })
        }
        closers.push({
          type: 'turn/end',
          seq: seq++,
          time: Date.now(),
          data: { turn: orphan.turn, reason: { kind: 'interrupted' } },
        })
        await handle.append(closers)
      }
      const session = this.#ctx.sessions.prepare(sessionId, {
        seed: [...events, ...closers],
        meta: handle.header,
        inheritedEventCount: handle.inheritedEventCount,
        eventState: 'detached',
      })
      const detach = this.#ctx.sessions.enter(session)
      this.#ctx.sessions.announce(session)
      this.#hostSessions.set(sessionId, { session, handle, detach })
      return session
    } catch (error) {
      await handle.close().catch(() => {})
      throw error
    }
  }

  /** Reconnect an ACP session after a process exit or host restart. */
  async #ensureRuntimeForRecord(record) {
    const runtime = await this.#ensureRuntimeById(record.backendId)
    runtime.sessions.add(record.acpSessionId)
    if (record.connected === true && record.connectedRuntimeId === runtime.id && runtime.connection.alive) return runtime
    // A prompt and a config click can race while a cold session starts; the
    // first caller owns the reconnect and the second waits for its result.
    if (record.connecting !== undefined) {
      await record.connecting
      return runtime
    }
    const mapping = this.#mappings.get(record.dshSessionId)
    record.connecting = this.#reconnect(record, runtime, mapping)
    try {
      await record.connecting
    } finally {
      record.connecting = undefined
    }
    return runtime
  }

  /**
   * Reattach the remote session, then put the saved model/effort/mode back
   * before the caller can start a prompt. A fresh agent process reports its
   * own defaults until `session/set_config_option` restores these values.
   * @param {any} record
   * @param {BackendRuntime} runtime
   * @param {any} mapping
   */
  async #reconnect(record, runtime, mapping) {
    record.restoring = true
    try {
      if (mapping === undefined) {
        record.connected = true
        record.connectedRuntimeId = runtime.id
        return
      }
      const capabilities = runtime.connection.agentCapabilities ?? {}
      let reattached = false
      let loadAttempted = false
      try {
        if (capabilities.sessionCapabilities?.resume !== undefined && typeof runtime.connection.resumeSession === 'function') {
          const resumed = await runtime.connection.resumeSession({
            sessionId: record.acpSessionId,
            cwd: record.cwd,
            mcpServers: [],
          })
          this.#adoptReconnectState(record, resumed, mapping)
          reattached = true
        } else if (capabilities.loadSession === true) {
          loadAttempted = true
          record.replaying = true
          let loaded
          try {
            loaded = await runtime.connection.loadSession({
              sessionId: record.acpSessionId,
              cwd: record.cwd,
              mcpServers: [],
            })
          } finally {
            record.replaying = false
          }
          this.#adoptReconnectState(record, loaded, mapping)
          reattached = true
        }
      } catch (error) {
        this.#logger.warn(`acp-client: could not restore ACP session ${record.acpSessionId}: ${error?.message ?? error}`)
        this.#note(record, `resume/load failed: ${error?.message ?? error}`)
      }
      if (!reattached && capabilities.loadSession === true && !loadAttempted) {
        // Resume may fail while the persisted session is still loadable; load
        // replays its history, which `record.replaying` suppresses.
        try {
          record.replaying = true
          let loaded
          try {
            loaded = await runtime.connection.loadSession({
              sessionId: record.acpSessionId,
              cwd: record.cwd,
              mcpServers: [],
            })
          } finally {
            record.replaying = false
          }
          this.#adoptReconnectState(record, loaded, mapping)
          reattached = true
          this.#note(record, 'resume failed; the session was loaded instead')
        } catch (error) {
          this.#logger.warn(`acp-client: could not load ACP session ${record.acpSessionId}: ${error?.message ?? error}`)
          this.#note(record, `load failed: ${error?.message ?? error}`)
        }
      }
      if (!reattached) {
        // No resumable remote context: start a fresh ACP session and say so.
        const created = await runtime.connection.newSession({ cwd: record.cwd, mcpServers: [] })
        record.acpSessionId = String(created.sessionId)
        mapping.acpSessionId = record.acpSessionId
        mapping.updatedAt = Date.now()
        this.#dirtyMappings.add(record.dshSessionId)
        record.configOptions = normalizeConfigOptions(created.configOptions)
        const explicitModes = normalizeModes(created.modes)
        record.modesExplicit = explicitModes !== null
        record.modes = explicitModes ?? modesFromConfigOptions(record.configOptions)
        record.toolCalls.clear()
        record.plan = null
        record.contextReset = true
        this.#note(record, 'the agent could not restore the session; started a new remote session')
      }
      try {
        await this.#restorePreferences(record, runtime, mapping)
      } catch (error) {
        this.#logger.warn(`acp-client: could not restore session preferences: ${error?.message ?? error}`)
        this.#note(record, `preference restore failed: ${error?.message ?? error}`)
      }
      record.connected = true
      record.connectedRuntimeId = runtime.id
      // The prompt path admits the turn before a cold reconnect, so keep the
      // state consistent with the turn that is already open.
      record.status = record.running === true ? 'running' : 'idle'
      record.lastError = null
      this.#updateMappingPreferences(record)
      await this.#saveMappings().catch(() => {})
    } finally {
      record.restoring = false
      record.replaying = false
    }
  }

  /**
   * Merge the agent's reconnect response into the record without discarding
   * the mode the user selected in the previous host process.
   * @param {any} record
   * @param {any} response
   * @param {any} mapping
   */
  #adoptReconnectState(record, response, mapping) {
    if (response?.configOptions !== undefined) {
      record.configOptions = normalizeConfigOptions(response.configOptions)
    }
    const returnedModes = normalizeModes(response?.modes)
    if (returnedModes !== null) {
      record.modes = returnedModes
      record.modesExplicit = true
    } else {
      const derived = modesFromConfigOptions(record.configOptions)
      if (derived !== null) {
        record.modes = derived
        record.modesExplicit = false
      } else if (record.modes === null || record.modes === undefined) {
        record.modes = null
      }
    }
    if (record.modes !== null && record.modes !== undefined) {
      record.reconnectModeId = record.modes.currentModeId
      const desired = mapping.currentModeId ?? record.currentModeId
      record.currentModeId = typeof desired === 'string' && desired !== ''
        ? desired
        : record.modes.currentModeId
      record.modes.currentModeId = record.currentModeId
    } else {
      record.currentModeId = mapping.currentModeId ?? record.currentModeId
    }
    if (record.selections === undefined) {
      record.selections = normalizeSelections(mapping.selections) ?? selectionsFromConfigOptions(record.configOptions)
    }
  }

  /**
   * Apply the persisted config values and mode to the freshly attached ACP
   * session. Idempotent: values that already match are left alone.
   * @param {any} record
   * @param {BackendRuntime} runtime
   * @param {any} mapping
   */
  async #restorePreferences(record, runtime, mapping) {
    const hasModes = record.modes !== null && record.modes !== undefined
    let selections = record.selections
    if (selections === undefined) {
      selections = selectionsFromConfigOptions(record.configOptions)
      if (selections !== undefined) record.selections = selections
    }
    if (selections !== undefined) {
      for (const [configId, selection] of Object.entries(selections)) {
        const option = record.configOptions.find(entry => entry.id === configId)
        if (option === undefined) {
          // The agent no longer offers this option; it cannot be restored.
          delete selections[configId]
          continue
        }
        if (hasModes && option.category === 'mode') continue
        if (sameConfigValue(option, selection.value)) continue
        try {
          const response = await runtime.connection.setConfigOption({
            sessionId: record.acpSessionId,
            configId,
            value: selection.value,
            ...(selection.type === 'boolean' || option.type === 'boolean' ? { type: 'boolean' } : {}),
          })
          if (Array.isArray(response?.configOptions)) {
            record.configOptions = normalizeConfigOptions(response.configOptions)
          }
          const applied = record.configOptions.find(entry => entry.id === configId)
          if (applied !== undefined) selections[configId] = selectionFromOption(applied)
          this.#note(record, `restored ${configId} = ${String(selection.value)}`)
        } catch (error) {
          this.#note(record, `could not restore ${configId}: ${error?.message ?? error}`)
        }
      }
      record.selections = selections
    }
    if (hasModes) {
      const desiredModeId = mapping.currentModeId ?? record.currentModeId
      const actualModeId = record.reconnectModeId ?? record.modes.currentModeId
      const hasDesired = typeof desiredModeId === 'string' && desiredModeId !== ''
      let modeRestored = !hasDesired || desiredModeId === actualModeId
      if (!modeRestored) {
        try {
          const how = await this.#applyMode(record, runtime, desiredModeId)
          modeRestored = true
          if (how === 'fallback') this.#note(record, 'set_mode failed; used the mode config option instead')
          else this.#note(record, `restored mode = ${desiredModeId}`)
        } catch (error) {
          this.#note(record, `could not restore mode ${desiredModeId}: ${error?.message ?? error}`)
        }
      }
      record.currentModeId = modeRestored && hasDesired ? desiredModeId : actualModeId
      record.modes.currentModeId = record.currentModeId
      this.#syncModeOption(record, record.currentModeId)
      const modeOption = this.#modeOption(record)
      if (modeOption !== undefined) {
        record.selections = { ...(record.selections ?? {}), [modeOption.id]: { value: record.currentModeId } }
      }
    } else {
      this.#syncModeFromConfig(record)
    }
    delete record.reconnectModeId
    this.#writeModelSelection(record)
  }

  /** Apply mode via `session/set_config_option` when modes came from configOptions, else `session/set_mode` with fallback. */
  async #applyMode(record, runtime, modeId) {
    const modeOption = this.#modeOption(record)
    const viaConfigOption = async () => {
      const response = await runtime.connection.setConfigOption({
        sessionId: record.acpSessionId,
        configId: modeOption.id,
        value: modeId,
        ...(modeOption.type === 'boolean' ? { type: 'boolean' } : {}),
      })
      if (Array.isArray(response?.configOptions)) {
        record.configOptions = normalizeConfigOptions(response.configOptions)
      }
    }
    if (record.modesExplicit === false && modeOption !== undefined) {
      await viaConfigOption()
      return 'config'
    }
    try {
      await runtime.connection.setMode({ sessionId: record.acpSessionId, modeId })
      return 'mode'
    } catch (error) {
      if (modeOption === undefined) throw error
      await viaConfigOption()
      return 'fallback'
    }
  }
}

/** @typedef {{ id: string, cfg: any, connection: AcpConnection, sessions: Set<string>, ready: Promise<void>, lastError: Error | null }} BackendRuntime */
/** @typedef {{ dshSessionId: string, backendId: string, acpSessionId: string, running: boolean, status: string, configOptions: any[], currentModelLabel: string | null, currentModelId?: string | null, selections?: Record<string, { value: string | boolean, type?: 'boolean' }>, connecting?: Promise<void>, restoring?: boolean, replaying?: boolean, reconnectModeId?: string, permissions: Map<string, any>, nativeApprovals: Set<{ controller: AbortController, settled: Promise<string> }>, closingTurn: boolean, toolCalls: Map<string, any>, openTools: Set<string>, backgroundTasks: Map<string, any>, lastUpdateAt: number, turnStartedAt: number, lastTurn?: { reason: 'completed' | 'aborted' | 'error', at: number } | null, cancelTimer?: ReturnType<typeof setTimeout>, liveRevision: number, lastError: string | null, cancelRequested: boolean, promptSent?: boolean, contextReset: boolean, pendingTurn?: any, usage?: any, plan?: any, commands?: any[], modes?: any, currentModeId?: string, connected?: boolean }} SessionRecord */

/** Whether a normalized config option already holds a selection value. */
function sameConfigValue(option, value) {
  if (option.type === 'boolean') return (option.currentValue === true) === (value === true)
  return String(option.currentValue) === String(value)
}

/** One durable selection entry from a normalized config option. */
function selectionFromOption(option) {
  return option.type === 'boolean'
    ? { value: option.currentValue === true, type: 'boolean' }
    : { value: String(option.currentValue) }
}

/**
 * Validate the persisted `selections` map. Older mapping files only carry the
 * `configOptions` snapshot, so callers fall back to `selectionsFromConfigOptions`.
 */
function normalizeSelections(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const out = {}
  for (const [id, entry] of Object.entries(raw)) {
    if (typeof id !== 'string' || id === '') continue
    if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
      if (typeof entry.value === 'string') {
        out[id] = { value: entry.value, ...(entry.type === 'boolean' ? { type: 'boolean' } : {}) }
      } else if (typeof entry.value === 'boolean') {
        out[id] = { value: entry.value, type: 'boolean' }
      }
    } else if (typeof entry === 'string') {
      out[id] = { value: entry }
    } else if (typeof entry === 'boolean') {
      out[id] = { value: entry, type: 'boolean' }
    }
  }
  return Object.keys(out).length === 0 ? undefined : out
}

/** Derive the selection map from a config-options snapshot. */
function selectionsFromConfigOptions(options) {
  if (!Array.isArray(options)) return undefined
  const out = {}
  for (const option of options) {
    if (option === null || typeof option !== 'object' || typeof option.id !== 'string') continue
    if (option.type === 'boolean') {
      out[option.id] = { value: option.currentValue === true, type: 'boolean' }
    } else if (option.currentValue !== undefined) {
      out[option.id] = { value: String(option.currentValue) }
    }
  }
  return Object.keys(out).length === 0 ? undefined : out
}

/** Derive the session-mode control from a mode-category config option. */
function modesFromConfigOptions(options) {
  if (!Array.isArray(options)) return null
  const option = options.find(entry => entry !== null && typeof entry === 'object'
    && entry.category === 'mode'
    && Array.isArray(entry.options)
    && entry.options.length > 0)
  if (option === undefined) return null
  const availableModes = option.options.map(entry => ({
    id: String(entry.value),
    name: String(entry.name ?? entry.value),
  }))
  return {
    currentModeId: option.currentValue === undefined
      ? availableModes[0].id
      : String(option.currentValue),
    availableModes,
  }
}

/** Normalize config options into the browser's shape (select options flattened). */
function normalizeConfigOptions(options) {
  if (!Array.isArray(options)) return []
  return options
    .filter(option => option !== null && typeof option === 'object')
    .map((option) => {
      if (option.type === 'boolean') {
        return {
          id: String(option.id),
          name: String(option.name ?? option.id),
          category: option.category === undefined ? undefined : String(option.category),
          type: 'boolean',
          currentValue: option.currentValue === true,
        }
      }
      return {
        id: String(option.id),
        name: String(option.name ?? option.id),
        description: option.description === undefined ? undefined : String(option.description),
        category: option.category === undefined ? undefined : String(option.category),
        type: 'select',
        currentValue: String(option.currentValue),
        options: flattenSelectOptions(option.options),
      }
    })
}


/**
 * Normalize one ACP session-mode state for the browser.
 * @param {any} modes
 * @returns {{ currentModeId: string, availableModes: { id: string, name: string, description?: string }[] } | null}
 */
export function normalizeModes(modes) {
  if (modes === null || typeof modes !== 'object') return null
  const available = (Array.isArray(modes.availableModes) ? modes.availableModes : [])
    .filter(mode => mode !== null && typeof mode === 'object' && typeof mode.id === 'string' && mode.id !== '')
    .map(mode => ({
      id: mode.id,
      name: String(mode.name ?? mode.id),
      ...(mode.description === undefined ? {} : { description: String(mode.description) }),
    }))
  if (available.length === 0) return null
  const current = typeof modes.currentModeId === 'string' && modes.currentModeId !== ''
    ? modes.currentModeId
    : available[0].id
  return { currentModeId: current, availableModes: available }
}

/** Normalize one ACP plan entry list for the browser. */
export function normalizePlanEntries(entries) {
  if (!Array.isArray(entries)) return null
  const normalized = entries
    .filter(entry => entry !== null && typeof entry === 'object' && typeof entry.content === 'string')
    .map(entry => ({
      content: entry.content,
      priority: entry.priority === 'high' || entry.priority === 'medium' || entry.priority === 'low' ? entry.priority : 'medium',
      status: entry.status === 'completed' || entry.status === 'in_progress' ? entry.status : 'pending',
    }))
  return normalized.length === 0 ? null : normalized
}

/** Normalize one ACP available-command list for the browser. */
export function normalizeCommands(commands) {
  if (!Array.isArray(commands)) return []
  return commands
    .filter(command => command !== null && typeof command === 'object' && typeof command.name === 'string' && command.name !== '')
    .map(command => ({
      name: command.name,
      description: String(command.description ?? ''),
      ...(command.input === null || command.input === undefined ? {} : { input: command.input }),
    }))
}

/** Drop undefined object members recursively so the value is losslessly JSON-serializable. */
function compactJson(value) {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(entry => compactJson(entry))
  const out = {}
  for (const [key, entry] of Object.entries(value)) {
    if (entry === undefined) continue
    out[key] = compactJson(entry)
  }
  return out
}

/**
 * The ACP option one native approval decision selects. DSH's approval card
 * grants exactly one action, so only the one-shot kinds are accepted; a
 * persistent ACP choice would change the scope the user agreed to.
 * @param {any[]} options - the pending permission options.
 * @param {string} outcome - the native approval outcome.
 * @returns {string | undefined} the option id, or undefined to cancel.
 */
export function permissionOptionFor(options, outcome) {
  const list = Array.isArray(options) ? options : []
  const wanted = outcome === 'allowed-once' ? 'allow_once'
    : outcome === 'rejected' ? 'reject_once'
      : undefined
  if (wanted === undefined) return undefined
  const found = list.find(option => String(option?.kind ?? '') === wanted)
  const id = found === undefined ? '' : String(found.optionId ?? '')
  return id === '' ? undefined : id
}

/** A short human hint from an ACP tool call's raw input. */
function rawInputHint(rawInput) {
  const clip = (text, limit = 160) => text.length <= limit ? text : `${text.slice(0, limit - 1)}…`
  if (typeof rawInput === 'string') {
    const text = rawInput.trim()
    return text === '' ? '' : clip(text)
  }
  if (rawInput === null || typeof rawInput !== 'object') return ''
  for (const key of ['command', 'cmd', 'path', 'file_path', 'filePath', 'pattern', 'query', 'url']) {
    const value = rawInput[key]
    if (typeof value === 'string' && value.trim() !== '') return clip(value.trim())
  }
  try {
    const json = JSON.stringify(rawInput)
    return json === undefined || json.length > 160 ? '' : clip(json)
  } catch {
    return ''
  }
}

/**
 * Copy for the native approval card: the agent's own tool title (or command)
 * is the subject, wrapped in a localized sentence; the audit reason stays
 * deterministic for the session log.
 * @param {string} agentName
 * @param {any} toolCall
 */
function approvalCopy(agentName, toolCall) {
  const title = typeof toolCall?.title === 'string' ? toolCall.title.trim() : ''
  const kind = typeof toolCall?.kind === 'string' ? toolCall.kind : ''
  const hint = rawInputHint(toolCall?.rawInput)
  let subject = title !== '' ? title : hint !== '' ? hint : kind !== '' ? `${kind} call` : 'a tool call'
  if (title !== '' && hint !== '' && !title.includes(hint)) subject = `${title} — ${hint}`
  return {
    subject,
    reason: `${agentName} requests permission: ${subject}`,
    displayReason: {
      en: `${agentName} requests permission: ${subject}`,
      zh: `${agentName} 请求授权：${subject}`,
    },
  }
}
