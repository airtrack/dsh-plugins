/**
 * State assembly and the three manual actions of the session write-lock panel.
 *
 * The Host owns the only copy of the operation table. The HTTP route starts an
 * action, answers immediately with "accepted", and the work then runs in the
 * background while the browser polls `state` for its step log. That ordering
 * matters for the two self-directed cases: quitting the desktop app or
 * restarting the launchd web host terminates the process that is running this
 * service, and a response written first still reaches the page.
 *
 * Every action is macOS-only, bounded by config timeouts, and reports a small
 * code instead of localized prose; the Client renders the strings.
 *
 * @module @local/dsh-session-locks/service
 */

import { LAUNCHCTL, LSOF, OSASCRIPT, trimOutput } from './probe.js'

/** The actions the HTTP layer accepts. */
export const ACTIONS = new Set(['quitDesktop', 'forceQuit', 'restartWeb'])

/** Poll interval while waiting for a host to exit or return. */
const POLL_MS = 500

/** Wait one moment between probes. */
function sleep(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    timer.unref?.()
  })
}

/**
 * Send one signal, tolerating an already-dead process.
 * @param {number} pid - target PID.
 * @param {NodeJS.Signals} signal - signal name.
 * @returns {void}
 */
function signalPid(pid, signal) {
  process.kill(pid, signal)
}

/**
 * Whether osascript refused the Apple event because macOS automation
 * authorization is missing.
 * @param {{stdout?: string, stderr?: string, error?: string | null}} result - command result.
 * @returns {boolean} true for an automation denial.
 */
function automationDenied(result) {
  const text = `${result.stdout ?? ''} ${result.stderr ?? ''} ${result.error ?? ''}`
  return /-1743|not authorized|not allowed to send apple events/i.test(text)
}

/**
 * Create the state and action service.
 * @param {object} options - dependencies.
 * @param {object} options.config - resolved configuration from `resolveConfig`.
 * @param {object} options.probe - probe bundle from `createProbe`.
 * @param {Function} options.run - bounded command runner.
 * @param {number} [options.selfPid] - this Host's PID.
 * @param {Function} [options.signal] - signal sender for tests.
 * @param {{debug?: Function, warn?: Function, info?: Function}} [options.logger] - optional Host logger.
 * @returns {{state: Function, start: Function}} service.
 */
export function createService({
  config,
  probe,
  run,
  selfPid = process.pid,
  signal = signalPid,
  logger = null,
}) {
  /** @type {object | null} */
  let active = null
  /** @type {object | null} */
  let lastAction = null
  /** @type {object | null} */
  let cache = null
  let cacheAt = 0
  /** @type {Promise<object> | null} */
  let cachePromise = null
  let actionSequence = 0

  const selfProfile = typeof config.env.DSH_PROFILE === 'string' ? config.env.DSH_PROFILE : null
  const selfProfileDir = typeof config.env.DSH_PROFILE_DIR === 'string' ? config.env.DSH_PROFILE_DIR : null

  /**
   * Read this process's working directory without letting a failed read break
   * the whole state response.
   * @returns {string | null} directory, or null.
   */
  function selfCwd() {
    try {
      return process.cwd()
    } catch {
      return null
    }
  }

  /**
   * Describe which Host serves the page currently talking to this process.
   * @param {number | null} webPid - launchd's web Host PID.
   * @returns {{pid: number, profile: string | null, profileDir: string | null, cwd: string | null, role: string, platform: string, uid: number | null}} self facts.
   */
  function describeSelf(webPid) {
    const cwd = selfCwd()
    const cwdProfile = profileOfCwdFor(cwd)
    let role = 'other'
    if (webPid !== null && selfPid === webPid) role = 'web'
    else if (cwdProfile === 'desktop' || selfProfile === 'desktop') role = 'desktop'
    else if (cwdProfile !== null) role = cwdProfile
    else if (selfProfile === 'web') role = 'web'
    return {
      pid: selfPid,
      profile: selfProfile,
      profileDir: selfProfileDir,
      cwd,
      role,
      platform: process.platform,
      uid: typeof process.getuid === 'function' ? process.getuid() : null,
    }
  }

  /**
   * The profile name a working directory belongs to.
   * @param {string | null} cwd - working directory.
   * @returns {string | null} profile name.
   */
  function profileOfCwdFor(cwd) {
    if (typeof cwd !== 'string' || cwd === '') return null
    const relative = cwd.startsWith(`${config.profilesDir}/`) ? cwd.slice(config.profilesDir.length + 1) : null
    if (relative === null) return null
    const name = relative.split('/')[0]
    return name === '' ? null : name
  }

  /**
   * Collect the complete public state.
   * @returns {Promise<object>} state payload.
   */
  async function collect() {
    const lockPaths = await probe.lockPaths()
    const [rawHolders, launchd, desktop] = await Promise.all([
      probe.holders(lockPaths),
      probe.launchd(),
      probe.desktop(),
    ])
    const webPid = launchd.pid
    const self = describeSelf(webPid)

    const holders = rawHolders.map((holder) => {
      const profile = profileOfCwdFor(holder.cwd)
      const isSelf = holder.pid === selfPid
      let role = 'other'
      if (webPid !== null && holder.pid === webPid) role = 'web'
      else if (profile === 'desktop') role = 'desktop'
      else if (isSelf && selfProfile === 'desktop') role = 'desktop'
      const sessions = holder.paths
        .map((lockPath) => sessionFromLockPathFor(lockPath))
        .filter((session) => session !== null)
      return {
        pid: holder.pid,
        command: holder.command,
        cwd: holder.cwd,
        profile,
        role,
        isSelf,
        sessions,
      }
    })

    const desktopHolders = holders.filter((holder) => holder.role === 'desktop')
    const webHolders = holders.filter((holder) => holder.role === 'web')
    const desktopLockCount = uniqueLockCount(desktopHolders)
    const webLockCount = uniqueLockCount(webHolders)
    const lockCount = new Set(holders.flatMap((holder) => holder.sessions.map((session) => session.dir))).size
    const appPids = desktop.pids.filter((pid) => pid !== webPid)
    const desktopRunning = desktop.installed && (appPids.length > 0 || desktopLockCount > 0)

    return {
      generatedAt: Date.now(),
      self,
      sessionRoot: config.sessionRoot,
      lockCount,
      holders,
      hosts: {
        desktop: {
          installed: desktop.installed,
          running: desktopRunning,
          binary: desktop.binary,
          pids: desktop.pids,
          lockCount: desktopLockCount,
          sessionCount: new Set(desktopHolders.flatMap((holder) => holder.sessions.map((session) => session.dir))).size,
        },
        web: {
          loaded: launchd.loaded,
          state: launchd.state,
          running: launchd.loaded && launchd.state === 'running' && launchd.pid !== null,
          pid: launchd.pid,
          lockCount: webLockCount,
          sessionCount: new Set(webHolders.flatMap((holder) => holder.sessions.map((session) => session.dir))).size,
          target: config.launchdTarget,
          plistPath: config.launchdPlist,
          lastExitCode: launchd.lastExitCode,
          error: launchd.error ?? null,
        },
      },
      capabilities: {
        quitDesktop: desktop.installed && desktopRunning,
        forceQuit: desktopHolders.some((holder) => !holder.isSelf),
        restartWeb: launchd.loaded,
      },
      actions: {
        running: active !== null,
        last: lastAction,
      },
      commands: buildCommands(),
    }
  }

  /**
   * Map one lock path onto its session identity.
   * @param {string} lockPath - absolute lock path.
   * @returns {{id: string, dir: string, workspace: string} | null} session.
   */
  function sessionFromLockPathFor(lockPath) {
    const relative = lockPath.startsWith(`${config.sessionRoot}/`)
      ? lockPath.slice(config.sessionRoot.length + 1)
      : null
    if (relative === null) return null
    const parts = relative.split('/')
    if (parts.length !== 3 || parts[2] !== 'session.lock') return null
    const [workspace, dir] = parts
    const match = /^(?:session-)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(dir)
    return { id: match === null ? dir : match[1], dir, workspace }
  }

  /**
   * Count unique sessions held by a set of holders.
   * @param {Array<{sessions: Array<{dir: string}>}>} holders - holders.
   * @returns {number} session count.
   */
  function uniqueLockCount(holders) {
    return new Set(holders.flatMap((holder) => holder.sessions.map((session) => session.dir))).size
  }

  /**
   * The opaque command lines shown in the panel's details disclosure.
   * @returns {Record<string, string>} command display strings.
   */
  function buildCommands() {
    const appName = String(config.desktopAppName).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    return {
      quitDesktop: `${OSASCRIPT} -e 'quit app "${appName}"'`,
      restartWeb: `${LAUNCHCTL} kickstart -k ${config.launchdTarget}`,
      forceQuit: 'kill -TERM <desktop session.lock holder PIDs from lsof>',
      lsof: `${LSOF} -n -F pcn ${config.sessionRoot}/*/*/session.lock`,
    }
  }

  /**
   * The cached state, optionally forced fresh.
   * @param {boolean} [force] - bypass the short cache.
   * @returns {Promise<object>} state payload.
   */
  function state(force = false) {
    const now = Date.now()
    if (!force && cache !== null && now - cacheAt < config.stateCacheMs) return Promise.resolve(cache)
    if (cachePromise !== null) return cachePromise
    cachePromise = collect()
      .then((value) => {
        cache = value
        cacheAt = Date.now()
        return value
      })
      .finally(() => {
        cachePromise = null
      })
    return cachePromise
  }

  /**
   * Add one running step to an action record.
   * @param {object} record - action record.
   * @param {string} code - step code rendered by the Client.
   * @param {string | null} [detail] - optional raw detail.
   * @returns {object} the step, mutated in place as work proceeds.
   */
  function beginStep(record, code, detail = null) {
    const step = {
      code,
      status: 'running',
      detail,
      startedAt: Date.now(),
      endedAt: null,
    }
    record.steps.push(step)
    return step
  }

  /**
   * Finish an action record.
   * @param {object} record - action record.
   * @param {'completed' | 'partial' | 'failed'} status - final status.
   * @param {string} summary - summary code rendered by the Client.
   * @returns {void}
   */
  function finish(record, status, summary) {
    record.status = status
    record.summary = summary
    if (record.endedAt === null) record.endedAt = Date.now()
  }

  /**
   * Probe only the desktop side, used while waiting for a quit to settle.
   * @param {number | null} webPid - launchd's web PID, excluded from app pids.
   * @returns {Promise<{lockCount: number, appPids: number[], holders: object[]}>} presence.
   */
  async function desktopPresence(webPid) {
    const lockPaths = await probe.lockPaths()
    const [rawHolders, desktop] = await Promise.all([probe.holders(lockPaths), probe.desktop()])
    const desktopHolders = rawHolders
      .filter((holder) => holder.pid !== selfPid)
      .map((holder) => ({ ...holder, profile: profileOfCwdFor(holder.cwd) }))
      .filter((holder) => holder.profile === 'desktop')
    const paths = new Set(desktopHolders.flatMap((holder) => holder.paths))
    const appPids = desktop.pids.filter((pid) => pid !== webPid && pid !== selfPid)
    return { lockCount: paths.size, appPids, holders: desktopHolders }
  }

  /**
   * Run the graceful desktop quit and wait for the kernel to drop its locks.
   * @param {object} record - action record.
   * @returns {Promise<void>} resolves when the action settles.
   */
  async function runQuitDesktop(record) {
    const before = await state(true)
    record.before = {
      lockCount: before.lockCount,
      desktopLockCount: before.hosts.desktop.lockCount,
      webLockCount: before.hosts.web.lockCount,
      webPid: before.hosts.web.pid,
    }
    if (!before.hosts.desktop.installed) {
      finish(record, 'failed', 'quit-not-installed')
      return
    }
    if (!before.hosts.desktop.running) {
      finish(record, 'completed', 'quit-not-running')
      return
    }

    const quitStep = beginStep(record, 'quit')
    const appName = String(config.desktopAppName).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    const result = await run(OSASCRIPT, ['-e', `quit app "${appName}"`], {
      timeoutMs: config.automationTimeoutMs,
    })
    if (!result.ok) {
      quitStep.status = 'failed'
      quitStep.detail = trimOutput(result) || null
      quitStep.endedAt = Date.now()
      record.hint = automationDenied(result) ? 'automation-denied' : 'quit-failed'
      finish(record, 'failed', 'quit-failed')
      return
    }
    quitStep.status = 'ok'
    quitStep.endedAt = Date.now()

    const waitStep = beginStep(record, 'quit-wait')
    const deadline = Date.now() + config.quitTimeoutMs
    let presence = await desktopPresence(before.hosts.web.pid)
    while (presence.lockCount > 0 && Date.now() < deadline) {
      await sleep(POLL_MS)
      presence = await desktopPresence(before.hosts.web.pid)
    }
    // Locks drop before the app finishes exiting; give it a short grace so a
    // normal quit is not reported as "app still running".
    const graceDeadline = Date.now() + 1_500
    while (presence.lockCount === 0 && presence.appPids.length > 0 && Date.now() < graceDeadline) {
      await sleep(300)
      presence = await desktopPresence(before.hosts.web.pid)
    }
    waitStep.endedAt = Date.now()
    waitStep.status = presence.lockCount === 0 ? 'ok' : 'warn'
    record.after = {
      desktopLockCount: presence.lockCount,
      appPids: presence.appPids,
    }
    record.releasedLocks = Math.max(0, before.hosts.desktop.lockCount - presence.lockCount)
    if (presence.lockCount === 0 && presence.appPids.length === 0) {
      finish(record, 'completed', 'quit-ok')
      return
    }
    if (presence.lockCount === 0) {
      record.hint = 'app-still-running'
      finish(record, 'partial', 'quit-locks-released')
      return
    }
    record.hint = 'need-force'
    finish(record, 'partial', 'quit-partial')
  }

  /**
   * SIGTERM the desktop hosts lsof found holding a session lock.
   * @param {object} record - action record.
   * @returns {Promise<void>} resolves when the action settles.
   */
  async function runForceQuit(record) {
    const before = await state(true)
    record.before = {
      lockCount: before.lockCount,
      desktopLockCount: before.hosts.desktop.lockCount,
      webLockCount: before.hosts.web.lockCount,
      webPid: before.hosts.web.pid,
    }
    const targets = before.holders.filter((holder) => holder.role === 'desktop' && !holder.isSelf)
    if (targets.length === 0) {
      finish(record, 'completed', 'force-none')
      return
    }
    const signalStep = beginStep(record, 'sigterm')
    const killed = []
    let failure = null
    for (const target of targets) {
      try {
        signal(target.pid, 'SIGTERM')
        killed.push(target.pid)
      } catch (error) {
        if (error?.code !== 'ESRCH') failure = error instanceof Error ? error.message : String(error)
      }
    }
    signalStep.detail = `SIGTERM ${killed.join(', ') || '—'}${failure === null ? '' : `; ${failure}`}`
    signalStep.status = failure === null ? (killed.length > 0 ? 'ok' : 'warn') : (killed.length > 0 ? 'warn' : 'failed')
    signalStep.endedAt = Date.now()
    record.error = failure
    if (killed.length === 0) {
      if (failure !== null) {
        record.hint = 'force-failed'
        finish(record, 'failed', 'force-signal-failed')
        return
      }
      finish(record, 'completed', 'force-none')
      return
    }

    const waitStep = beginStep(record, 'force-wait')
    const deadline = Date.now() + config.forceTimeoutMs
    let presence = await desktopPresence(before.hosts.web.pid)
    while (presence.lockCount > 0 && Date.now() < deadline) {
      await sleep(POLL_MS)
      presence = await desktopPresence(before.hosts.web.pid)
    }
    waitStep.endedAt = Date.now()
    waitStep.status = presence.lockCount === 0 ? 'ok' : 'warn'
    record.after = { desktopLockCount: presence.lockCount, appPids: presence.appPids }
    record.releasedLocks = Math.max(0, before.hosts.desktop.lockCount - presence.lockCount)
    if (presence.lockCount === 0) {
      finish(record, 'completed', 'force-ok')
      return
    }
    record.hint = 'force-timeout'
    finish(record, 'partial', 'force-failed')
  }

  /**
   * Restart the launchd web host and wait for its new PID.
   * @param {object} record - action record.
   * @returns {Promise<void>} resolves when the action settles or this Host dies.
   */
  async function runRestartWeb(record) {
    const before = await state(true)
    record.before = {
      lockCount: before.lockCount,
      desktopLockCount: before.hosts.desktop.lockCount,
      webLockCount: before.hosts.web.lockCount,
      webPid: before.hosts.web.pid,
    }
    if (!before.hosts.web.loaded) {
      finish(record, 'failed', 'restart-not-loaded')
      return
    }
    const checkStep = beginStep(record, 'launchd-check', before.hosts.web.target)
    checkStep.status = 'ok'
    checkStep.endedAt = Date.now()

    const oldPid = before.hosts.web.pid
    const kickStep = beginStep(record, 'kickstart', `${LAUNCHCTL} kickstart -k ${before.hosts.web.target}`)
    const kicked = await run(LAUNCHCTL, ['kickstart', '-k', before.hosts.web.target], {
      timeoutMs: config.execTimeoutMs,
    })
    if (kicked.ok) {
      kickStep.status = 'ok'
      kickStep.endedAt = Date.now()
    } else {
      kickStep.status = 'warn'
      kickStep.detail = trimOutput(kicked) || null
      kickStep.endedAt = Date.now()
      const killStep = beginStep(record, 'kill', `${LAUNCHCTL} kill SIGTERM ${before.hosts.web.target}`)
      const killed = await run(LAUNCHCTL, ['kill', 'SIGTERM', before.hosts.web.target], {
        timeoutMs: config.execTimeoutMs,
      })
      killStep.status = killed.ok ? 'ok' : 'failed'
      killStep.detail = killed.ok ? null : (trimOutput(killed) || null)
      killStep.endedAt = Date.now()
      if (!killed.ok) {
        record.hint = 'restart-failed'
        finish(record, 'failed', 'restart-failed')
        return
      }
    }

    const waitStep = beginStep(record, 'restart-wait')
    const deadline = Date.now() + config.restartTimeoutMs
    let job = await probe.launchd()
    while (Date.now() < deadline) {
      const started = job.loaded && job.pid !== null && (oldPid === null || job.pid !== oldPid)
      if (started) break
      await sleep(POLL_MS)
      job = await probe.launchd()
    }
    const newPid = job.loaded ? job.pid : null
    const started = newPid !== null && (oldPid === null || newPid !== oldPid)
    waitStep.status = started ? 'ok' : 'warn'
    waitStep.endedAt = Date.now()

    // Give the replacement host a moment to finish mounting before reporting
    // the remaining lock count.
    await sleep(500)
    const after = await state(true)
    record.after = {
      webPid: after.hosts.web.pid,
      newPid: started ? newPid : null,
      webLockCount: after.hosts.web.lockCount,
    }
    record.releasedLocks = Math.max(0, before.hosts.web.lockCount - after.hosts.web.lockCount)
    if (started) {
      finish(record, 'completed', 'restart-ok')
      return
    }
    record.hint = 'restart-timeout'
    finish(record, 'partial', 'restart-partial')
  }

  /**
   * Run one action after the accepted response has been written.
   * @param {string} action - action name.
   * @param {object} record - action record.
   * @returns {Promise<void>} resolves when the action settles.
   */
  async function execute(action, record) {
    try {
      if (action === 'quitDesktop') await runQuitDesktop(record)
      else if (action === 'forceQuit') await runForceQuit(record)
      else if (action === 'restartWeb') await runRestartWeb(record)
    } catch (error) {
      record.status = 'failed'
      record.summary = 'action-error'
      record.error = error instanceof Error ? error.message : String(error)
      record.hint = 'action-error'
      logger?.warn?.(`session-locks: ${action} failed`, error)
    } finally {
      if (record.endedAt === null) record.endedAt = Date.now()
      if (active === record) active = null
      cache = null
      cacheAt = 0
    }
  }

  /**
   * Start one action. The work begins shortly after this returns so the HTTP
   * response reaches the browser before a self-restart can cut the socket.
   * @param {string} action - action name.
   * @returns {{kind: 'accepted' | 'busy' | 'invalid', record?: object}} start result.
   */
  function start(action) {
    if (!ACTIONS.has(action)) return { kind: 'invalid' }
    if (active !== null) return { kind: 'busy', record: active }
    actionSequence += 1
    const record = {
      id: `${action}-${Date.now().toString(36)}-${actionSequence}`,
      action,
      status: 'running',
      summary: null,
      hint: null,
      error: null,
      startedAt: Date.now(),
      endedAt: null,
      steps: [],
      releasedLocks: null,
      before: null,
      after: null,
    }
    active = record
    lastAction = record
    cache = null
    cacheAt = 0
    const timer = setTimeout(() => {
      void execute(action, record)
    }, config.settleMs)
    timer.unref?.()
    return { kind: 'accepted', record }
  }

  return { state, start }
}
