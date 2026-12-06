/**
 * macOS Notification Center alerts for DeepSeek Harness.
 *
 * A turn that nobody is watching is worth one banner: the plugin posts a
 * notification when a session finishes a turn (completed, errored, blocked, or
 * cut off at the output limit) and when an agent stops to wait for a user answer
 * or a tool approval. Delivery uses the system `/usr/bin/osascript`, so no
 * binary is shipped, no accessibility grant is needed, and every piece of
 * user-controlled text travels as an argv item instead of AppleScript source.
 *
 * The three sources are observed, never owned:
 * - `session/event` carries the durable `turn/end` record. It is committed to
 *   the log before publication, so one turn produces exactly one banner even
 *   across resume, replay, and retry, and polling `agent/status` (which misses
 *   and jitters) is unnecessary.
 * - `user-questions/request` and `approval/request` are waterfalls. The plugin
 *   reads the pending request and unconditionally delegates with `next()`, so a
 *   notification problem can never swallow the request or swallow an answer.
 *   Both are registered with `prepend`: the composed answerers that actually ask
 *   the user are earlier listeners and claim the request by returning an answer,
 *   which ends the chain, so an ordinary listener would never observe the wait.
 *
 * Nothing in this file may fail a turn. Every listener catches its own errors,
 * every spawn is detached with a hard timeout, and platform or service problems
 * are reported once and then ignored.
 *
 * @module @local/dsh-notify
 */

import { spawn } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'

export const name = 'notify'

/**
 * The one delivery script. `run` receives the four values as argv items, so a
 * session title containing quotes, backslashes, or AppleScript keywords stays
 * inert data. Nothing is ever interpolated into this source.
 */
const APPLESCRIPT = `on run argv
set theTitle to item 1 of argv
set theSubtitle to item 2 of argv
set theBody to item 3 of argv
set theSound to item 4 of argv
if theSound is "" then
display notification theBody with title theTitle subtitle theSubtitle
else
display notification theBody with title theTitle subtitle theSubtitle sound name theSound
end if
end run`

/** Turn-end reasons that deserve a banner; `aborted`, `interrupted`, and `forked` do not. */
const TURN_END_KINDS = new Set(['completed', 'error', 'blocked', 'max-tokens'])
/** The three independently switchable moments. */
const NOTIFY_KINDS = ['turn-end', 'question', 'approval']
/** Upper bound for `settleMs` and `minIntervalMs`; YAML is untrusted input. */
const MAX_DELAY_MS = 60_000
/** Hard cap for one notifier process. */
const NOTIFY_TIMEOUT_MS = 10_000
/** Hard cap for one foreground-application probe. */
const PROBE_TIMEOUT_MS = 1_500
/** Truncation caps for the three displayed lines. */
const TITLE_MAX = 200
const SUBTITLE_MAX = 200
const BODY_MAX = 400
/** Subtitle when nothing identifies the session. */
const FALLBACK_SUBTITLE = 'DeepSeek Harness'

/**
 * Display text per locale. The keys are the notification kinds; title lines are
 * fixed per kind, body text may use the turn number.
 */
const STRINGS = {
  zh: {
    titles: {
      completed: '会话已完成',
      error: '会话出错了',
      blocked: '会话被阻塞',
      'max-tokens': '会话达到输出上限',
      question: '等待你的回答',
      approval: '等待你的批准',
    },
    completed: turn => (typeof turn === 'number' ? `第 ${turn} 轮已跑完，回来看结果` : '已跑完一轮，回来看结果'),
    error: '模型请求失败，需要你查看',
    blocked: '会话被阻塞，需要你处理',
    maxTokens: turn => (typeof turn === 'number' ? `第 ${turn} 轮达到输出上限，输出被截断` : '达到输出上限，输出被截断'),
    question: '有一个提问在等你回答',
    questionMore: count => `另有 ${count} 个问题`,
    approval: '有一个工具调用在等你的批准',
    approvalTool: tool => `工具：${tool}`,
  },
  en: {
    titles: {
      completed: 'Session finished',
      error: 'Session errored',
      blocked: 'Session blocked',
      'max-tokens': 'Output limit reached',
      question: 'Waiting for your answer',
      approval: 'Waiting for your approval',
    },
    completed: turn => (typeof turn === 'number' ? `Turn ${turn} finished. Come back for the result.` : 'A turn finished. Come back for the result.'),
    error: 'The model request failed. Please take a look.',
    blocked: 'The session is blocked and needs you.',
    maxTokens: turn => (typeof turn === 'number' ? `Turn ${turn} hit the output limit and was cut off.` : 'The session hit the output limit and was cut off.'),
    question: 'A question is waiting for your answer.',
    questionMore: count => `+${count} more question(s)`,
    approval: 'A tool call is waiting for your approval.',
    approvalTool: tool => `Tool: ${tool}`,
  },
}

/**
 * Whether a value is a plain object.
 * @param {unknown} value - candidate.
 * @returns {boolean} true for `{}`-shaped values.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Read a boolean, ignoring everything that is not a boolean or its YAML spelling.
 * @param {unknown} value - candidate.
 * @param {boolean} fallback - value used when the input carries no signal.
 * @returns {boolean} the accepted boolean.
 */
function asBoolean(value, fallback) {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

/**
 * Clamp a delay into `0…60000`, falling back for non-finite input.
 * @param {unknown} value - candidate.
 * @param {number} fallback - value used when the input is not a finite number.
 * @returns {number} the accepted, clamped whole-millisecond delay.
 */
function asDelay(value, fallback) {
  const numeric = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return fallback
  return Math.min(MAX_DELAY_MS, Math.max(0, Math.round(numeric)))
}

/**
 * Read a non-empty string, trimmed.
 * @param {unknown} value - candidate.
 * @param {string} fallback - value used when the input is empty or not a string.
 * @returns {string} the accepted string.
 */
function asString(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

/**
 * Normalize the display locale. The supported set is exactly `zh` and `en`.
 * @param {unknown} value - candidate locale tag.
 * @returns {'zh' | 'en'} the accepted locale.
 */
function asLocale(value) {
  const tag = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (tag.startsWith('zh')) return 'zh'
  if (tag.startsWith('en')) return 'en'
  return 'zh'
}

/**
 * Normalize the delivery backend.
 * @param {unknown} value - candidate backend name.
 * @returns {'osascript' | 'terminal-notifier'} the accepted backend.
 */
function asBackend(value) {
  return value === 'terminal-notifier' ? 'terminal-notifier' : 'osascript'
}

/**
 * Normalize the sound name. An empty string is meaningful: it mutes the banner.
 * @param {unknown} value - candidate sound name.
 * @param {string} fallback - value used for missing or unusable input.
 * @returns {string} the accepted sound name, possibly empty.
 */
function asSound(value, fallback) {
  if (value === null) return ''
  if (typeof value !== 'string') return fallback
  return value.trim()
}

/**
 * Normalize `notifyOn`. A non-array falls back to every moment; an array is
 * filtered against the known moments so a typo cannot enable anything new.
 * @param {unknown} value - candidate list.
 * @returns {Set<string>} the moments that may notify.
 */
function asNotifyOn(value) {
  if (!Array.isArray(value)) return new Set(NOTIFY_KINDS)
  const kinds = new Set()
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const kind = entry.trim()
    if (NOTIFY_KINDS.includes(kind)) kinds.add(kind)
  }
  return kinds
}

/**
 * Resolve one row configuration against the defaults. Every value is validated
 * and clamped here, so the rest of the plugin reads only trusted data.
 * @param {unknown} rawConfig - the row's `config` value.
 * @returns {object} the resolved configuration.
 */
function resolveConfig(rawConfig) {
  const source = isPlainObject(rawConfig) ? rawConfig : {}
  return {
    enabled: asBoolean(source.enabled, true),
    sound: asSound(source.sound, 'Glass'),
    locale: asLocale(source.locale),
    backend: asBackend(source.backend),
    osascript: asString(source.osascript, '/usr/bin/osascript'),
    notifier: asString(source.notifier, 'terminal-notifier'),
    notifyOn: asNotifyOn(source.notifyOn),
    includeSubagents: asBoolean(source.includeSubagents, false),
    onlyWhenAway: asBoolean(source.onlyWhenAway, false),
    settleMs: asDelay(source.settleMs, 2_500),
    minIntervalMs: asDelay(source.minIntervalMs, 1_500),
  }
}

/**
 * Collapse one line of user text: control characters and whitespace runs become
 * single spaces, then the result is truncated to `max` characters.
 * @param {unknown} value - candidate text.
 * @param {number} max - maximum length, including the ellipsis.
 * @returns {string} the display-safe text, or an empty string.
 */
function clean(value, max) {
  if (typeof value !== 'string') return ''
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (text === '') return ''
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(1, max - 1))}…`
}

/**
 * Describe an unknown thrown value for a log line.
 * @param {unknown} error - caught value.
 * @returns {string} a short readable reason.
 */
function describeError(error) {
  if (error instanceof Error) return error.message || error.name
  try {
    return String(error)
  } catch {
    return 'unknown error'
  }
}

/**
 * Register the notification listeners.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {object} [rawConfig] - the row's configuration.
 * @param {boolean} [rawConfig.enabled] - master switch.
 * @param {string} [rawConfig.sound] - Notification Center sound name; empty mutes.
 * @param {'zh' | 'en'} [rawConfig.locale] - language of the banner text.
 * @param {'osascript' | 'terminal-notifier'} [rawConfig.backend] - delivery backend.
 * @param {string} [rawConfig.osascript] - path of the system AppleScript runner.
 * @param {string} [rawConfig.notifier] - path of a `terminal-notifier` binary.
 * @param {string[]} [rawConfig.notifyOn] - which moments notify.
 * @param {boolean} [rawConfig.includeSubagents] - also announce delegated sessions.
 * @param {boolean} [rawConfig.onlyWhenAway] - stay silent while DSH is frontmost.
 * @param {number} [rawConfig.settleMs] - quiet window after `turn/end`.
 * @param {number} [rawConfig.minIntervalMs] - duplicate suppression window.
 */
export function apply(ctx, rawConfig = {}) {
  const config = resolveConfig(rawConfig)

  /** Diagnostics already logged; a broken notifier must not flood the log. */
  const reported = new Set()

  /**
   * Log one diagnostic exactly once.
   * @param {string} message - the condition worth knowing about.
   */
  function report(message) {
    const text = `notify: ${message}`
    if (reported.has(text)) return
    reported.add(text)
    let handled = false
    try {
      if (typeof ctx.logger?.warn === 'function') {
        ctx.logger.warn(text)
        handled = true
      }
    } catch {
      /* a broken logger must not break the plugin */
    }
    if (!handled) {
      try {
        console.warn(text)
      } catch {
        /* no console at all: the diagnostic is still deduplicated */
      }
    }
  }

  if (!config.enabled) {
    ctx.logger?.debug?.('notify: disabled by configuration; no listeners were registered')
    return
  }

  if (process.platform !== 'darwin') {
    report(`macOS notifications are unavailable on ${process.platform}; the plugin stays active without registering anything`)
    return
  }

  /** Queued turn-end notifications, keyed by session. */
  const pending = new Map()
  /** Last delivery time per dedupe key, in epoch milliseconds. */
  const lastSent = new Map()

  /**
   * Cancel one queued notification.
   * @param {string} key - dedupe key of the queued notification.
   */
  function cancelPending(key) {
    const timer = pending.get(key)
    if (timer === undefined) return
    clearTimeout(timer)
    pending.delete(key)
  }

  /** Drop every queued notification; the plugin is unloading. */
  function disposePending() {
    for (const timer of pending.values()) clearTimeout(timer)
    pending.clear()
  }

  /**
   * The session id of an event feed session.
   * @param {object} session - a Session.
   * @returns {string} the id, or `unknown`.
   */
  function sessionIdOf(session) {
    try {
      const id = session?.id
      return typeof id === 'string' ? id : 'unknown'
    } catch {
      return 'unknown'
    }
  }

  /**
   * Whether a session's turns may notify. Delegated sessions settle constantly
   * and would otherwise flood Notification Center.
   * @param {object} session - the session under consideration, when resolvable.
   * @returns {boolean} true when this session may notify.
   */
  function allowsSession(session) {
    if (config.includeSubagents) return true
    try {
      const header = session?.header
      if (!isPlainObject(header)) return true
      if (header.origin === 'subagent') return false
      const depth = header.delegationDepth
      if (typeof depth === 'number' && Number.isFinite(depth) && depth > 0) return false
      return true
    } catch {
      return true
    }
  }

  /**
   * The best available display name for one session.
   * @param {object} session - the session, when one could be resolved.
   * @returns {string} the subtitle.
   */
  function labelFor(session) {
    if (session !== undefined) {
      try {
        const title = ctx.get('sessionTitle')?.get(session)?.title
        const cleaned = clean(title, SUBTITLE_MAX)
        if (cleaned !== '') return cleaned
      } catch {
        /* a missing or failing title service only costs the subtitle */
      }
      try {
        const cwd = session?.header?.cwd
        if (typeof cwd === 'string' && cwd !== '') {
          const base = clean(path.basename(cwd), SUBTITLE_MAX)
          if (base !== '') return base
        }
      } catch {
        /* an unreadable header only costs the subtitle */
      }
    }
    return FALLBACK_SUBTITLE
  }

  /**
   * Resolve a live session for an agent, for the two waterfall sources.
   * @param {object} agent - `request.agent`.
   * @returns {object | undefined} the live session, when it is still published.
   */
  function sessionFor(agent) {
    try {
      const id = agent?.id
      if (typeof id !== 'string' || id === '') return undefined
      return ctx.get('sessions')?.get(id)
    } catch {
      return undefined
    }
  }

  /**
   * Assemble one notification.
   * @param {string} kind - one of the notification kinds.
   * @param {object} session - the session, when resolvable.
   * @param {string} body - the body text.
   * @param {string} dedupeKey - duplicate-suppression key.
   * @returns {{kind: string, title: string, subtitle: string, body: string, dedupeKey: string}} the notification.
   */
  function buildPayload(kind, session, body, dedupeKey) {
    const text = STRINGS[config.locale]
    return {
      kind,
      dedupeKey,
      title: clean(text.titles[kind], TITLE_MAX),
      subtitle: labelFor(session),
      body: clean(body, BODY_MAX) || clean(text.titles[kind], BODY_MAX),
    }
  }

  /**
   * Read the frontmost application through LaunchServices. Never throws; an
   * unusable answer means "unknown", which the caller treats as "away".
   * @param {string} command - absolute executable path.
   * @param {string[]} args - arguments.
   * @param {number} timeoutMs - hard cap for the probe.
   * @returns {Promise<string | undefined>} captured stdout, or undefined.
   */
  function capture(command, args, timeoutMs) {
    return new Promise(resolve => {
      let child
      let settled = false
      let timer
      const finish = value => {
        if (settled) return
        settled = true
        if (timer !== undefined) clearTimeout(timer)
        try {
          child?.kill('SIGKILL')
        } catch {
          /* already gone */
        }
        resolve(value)
      }
      try {
        child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] })
      } catch {
        resolve(undefined)
        return
      }
      let stdout = ''
      timer = setTimeout(() => finish(undefined), timeoutMs)
      timer.unref?.()
      child.stdout?.setEncoding?.('utf8')
      child.stdout?.on('data', chunk => {
        if (stdout.length < 8_192) stdout += chunk
      })
      child.on('error', () => finish(undefined))
      child.on('close', () => finish(stdout))
    })
  }

  /**
   * The display name of the frontmost application.
   * @returns {Promise<string | undefined>} the name, or undefined when unknown.
   */
  async function frontmostAppName() {
    try {
      const front = await capture('/usr/bin/lsappinfo', ['front'], PROBE_TIMEOUT_MS)
      const asn = String(front ?? '')
        .split('\n')
        .map(line => line.trim())
        .find(line => line.startsWith('ASN:'))
      if (asn === undefined) return undefined
      const info = await capture('/usr/bin/lsappinfo', ['info', '-only', 'name', asn], PROBE_TIMEOUT_MS)
      const line = String(info ?? '')
        .split('\n')
        .map(entry => entry.trim())
        .find(entry => entry !== '')
      if (line === undefined) return undefined
      // Real output is `"LSDisplayName"="DeepSeek Harness"`: the value is the
      // second quoted string, so read the pair rather than the first quote.
      const pair = /"([^"]*)"\s*=\s*"([^"]*)"/.exec(line)
      if (pair !== null) return pair[2]
      const quoted = /"([^"]+)"/.exec(line)
      if (quoted !== null) return quoted[1]
      return line
    } catch {
      return undefined
    }
  }

  /**
   * Whether an application name is this Harness.
   * @param {string | undefined} appName - frontmost application name.
   * @returns {boolean} true when the user is looking at DSH.
   */
  function isDshApp(appName) {
    if (typeof appName !== 'string') return false
    return /deepseek\s*harness/i.test(appName) || /^dsh$/i.test(appName.trim())
  }

  /**
   * Spawn the platform notifier for one notification.
   * @param {object} payload - the assembled notification.
   */
  function runNotifier(payload) {
    const backend = config.backend
    const command = backend === 'terminal-notifier' ? config.notifier : config.osascript
    const args = backend === 'terminal-notifier'
      ? terminalNotifierArgs(payload)
      : ['-e', APPLESCRIPT, '--', payload.title, payload.subtitle, payload.body, config.sound]

    let child
    try {
      child = spawn(command, args, { stdio: 'ignore', detached: true })
    } catch (error) {
      report(`${backend} could not start (${command}): ${describeError(error)}`)
      return
    }

    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      try {
        child.kill('SIGKILL')
      } catch {
        /* already gone */
      }
      report(`${backend} did not exit within ${NOTIFY_TIMEOUT_MS}ms; killed it`)
    }, NOTIFY_TIMEOUT_MS)
    timer.unref?.()

    child.on('error', error => {
      clearTimeout(timer)
      report(`${backend} could not run (${command}): ${describeError(error)}`)
    })
    child.on('exit', code => {
      clearTimeout(timer)
      if (timedOut || code === 0) return
      report(`${backend} exited with ${code ?? 'a signal'} (${command})`)
    })

    // Detached and unrefed: the Host can shut down without waiting for a banner.
    child.unref()
  }

  /**
   * Arguments for `terminal-notifier`: a clickable banner from a user-installed
   * helper. Text still travels as argv, never as a shell or script fragment.
   * @param {object} payload - the assembled notification.
   * @returns {string[]} the argument vector.
   */
  function terminalNotifierArgs(payload) {
    const args = ['-title', payload.title, '-message', payload.body]
    if (payload.subtitle !== '') args.push('-subtitle', payload.subtitle)
    if (config.sound !== '') args.push('-sound', config.sound)
    return args
  }

  /**
   * Deliver one notification: suppress duplicates, honor `onlyWhenAway`, then
   * hand the payload to the backend. Never throws.
   * @param {object} payload - the assembled notification.
   * @returns {Promise<void>} resolves once delivery was attempted or skipped.
   */
  async function deliver(payload) {
    try {
      const now = Date.now()
      const last = lastSent.get(payload.dedupeKey)
      if (typeof last === 'number' && now - last < config.minIntervalMs) {
        return
      }
      lastSent.set(payload.dedupeKey, now)

      if (config.onlyWhenAway) {
        const front = await frontmostAppName()
        if (isDshApp(front)) {
          return
        }
      }

      runNotifier(payload)
    } catch (error) {
      report(`delivery failed: ${describeError(error)}`)
    }
  }

  /**
   * Queue a turn-end notification until the settle window closes.
   * @param {object} payload - the assembled notification.
   */
  function queueTurnEnd(payload) {
    cancelPending(payload.dedupeKey)
    const timer = setTimeout(() => {
      pending.delete(payload.dedupeKey)
      void deliver(payload)
    }, config.settleMs)
    timer.unref?.()
    pending.set(payload.dedupeKey, timer)
  }

  /**
   * Observe one appended session event.
   * @param {object} session - the session whose log grew.
   * @param {object} event - the appended event.
   */
  function observeSession(session, event) {
    const type = event?.type
    if (typeof type !== 'string') return
    const sessionId = sessionIdOf(session)
    const dedupeKey = `turn-end:${sessionId}`

    if (type === 'turn/start') {
      // A queued message reopened the turn: the previous turn/end was not the
      // end of the work, so its banner is cancelled.
      cancelPending(dedupeKey)
      return
    }
    if (type !== 'turn/end') return
    if (!config.notifyOn.has('turn-end')) return
    if (!allowsSession(session)) return

    const reason = event.data?.reason
    const kind = typeof reason?.kind === 'string' ? reason.kind : ''
    if (!TURN_END_KINDS.has(kind)) return

    const text = STRINGS[config.locale]
    const turn = Number.isInteger(event.data?.turn) ? event.data.turn : undefined
    let body
    if (kind === 'error') body = clean(reason?.error?.message, BODY_MAX) || text.error
    else if (kind === 'completed') body = text.completed(turn)
    else if (kind === 'blocked') body = text.blocked
    else body = text.maxTokens(turn)

    queueTurnEnd(buildPayload(kind, session, body, dedupeKey))
  }

  /**
   * Observe one pending user question without owning it.
   * @param {object} request - the pending request.
   */
  function observeQuestion(request) {
    if (!config.notifyOn.has('question')) return
    const session = sessionFor(request?.agent)
    if (!allowsSession(session)) return

    const text = STRINGS[config.locale]
    const items = Array.isArray(request?.questions) ? request.questions : []
    const first = isPlainObject(items[0]) ? items[0] : {}
    const question = clean(first.question, BODY_MAX)
    const header = clean(first.header, BODY_MAX)
    let body = question || header || text.question
    if (items.length > 1) body = `${body} · ${text.questionMore(items.length - 1)}`

    const dedupeKey = `question:${sessionIdOf(session)}`
    void deliver(buildPayload('question', session, body, dedupeKey))
  }

  /**
   * Observe one pending approval request without owning it.
   * @param {object} request - the pending request.
   */
  function observeApproval(request) {
    if (!config.notifyOn.has('approval')) return
    const session = sessionFor(request?.agent)
    if (!allowsSession(session)) return

    const text = STRINGS[config.locale]
    const toolName = clean(request?.toolName, BODY_MAX)
    let body = ''
    try {
      const displayed = request?.displayReason
      if (isPlainObject(displayed)) {
        body = clean(displayed[config.locale], BODY_MAX)
        if (body === '') body = clean(displayed.en, BODY_MAX)
      }
      if (body === '' && typeof request?.reason === 'string') body = clean(request.reason, BODY_MAX)
    } catch {
      /* a malformed displayReason falls through to the tool name */
    }
    if (body === '') body = toolName === '' ? text.approval : text.approvalTool(toolName)

    const dedupeKey = `approval:${sessionIdOf(session)}`
    void deliver(buildPayload('approval', session, body, dedupeKey))
  }

  ctx.on('session/event', (session, event) => {
    try {
      observeSession(session, event)
    } catch (error) {
      report(`turn-end notification failed: ${describeError(error)}`)
    }
  })

  // Both waterfalls are registered with `prepend`. The composed answerers (the
  // browser halves that actually ask the user) are registered earlier and claim
  // the request by returning an answer, which ends the waterfall; an ordinary
  // listener registered afterwards would never run and would never announce the
  // wait. Prepending keeps the observer first, and it still delegates with
  // `next()` unconditionally, so it can neither swallow nor answer the request.
  ctx.on('user-questions/request', (request, next) => {
    try {
      observeQuestion(request)
    } catch (error) {
      report(`question notification failed: ${describeError(error)}`)
    }
    return next()
  }, true)

  ctx.on('approval/request', (request, next) => {
    try {
      observeApproval(request)
    } catch (error) {
      report(`approval notification failed: ${describeError(error)}`)
    }
    return next()
  }, true)

  // Unloading must leave nothing armed: no banner may fire after the row is off.
  ctx.effect(() => () => disposePending())

  ctx.logger?.debug?.(`notify: listening (${config.backend}, ${config.locale}, settle ${config.settleMs}ms)`)
}
