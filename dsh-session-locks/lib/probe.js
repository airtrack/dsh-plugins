/**
 * macOS probes behind the session write-lock panel.
 *
 * The panel must answer three questions from the Host process without any
 * native dependency: which sessions currently have a `session.lock` open (and
 * by which PID), whether launchd still supervises the web host, and whether
 * the desktop application is installed or running. `lsof` answers the first
 * and last; `launchctl print` answers the second. Every external command is
 * bounded by a timeout and parsed into plain data so the HTTP layer never
 * handles raw process output.
 *
 * @module @local/dsh-session-locks/probe
 */

import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'

export const LSOF = '/usr/sbin/lsof'
export const LAUNCHCTL = '/bin/launchctl'
export const OSASCRIPT = '/usr/bin/osascript'

/** Directory names this module expects under a DSH home. */
const SESSIONS_DIR = 'sessions'
const PROFILES_DIR = 'profiles'
const LOCK_FILE = 'session.lock'

/** Bound one probe so a wedged system tool cannot pin a request. */
const PROBE_TIMEOUT_MS = 12_000
/** Bound a single lsof invocation over this many lock paths. */
const LOCK_CHUNK = 120

/**
 * Resolve the DSH home directory the same way the Host does.
 * @param {Record<string, string | undefined>} [env] - process environment.
 * @returns {string} absolute DSH home.
 */
export function resolveDshHome(env = process.env) {
  const configured = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  return configured === '' ? path.join(os.homedir(), '.dsh') : path.resolve(configured)
}

/**
 * Normalize one config string.
 * @param {unknown} value - raw config value.
 * @param {string} fallback - value used when the input is missing or blank.
 * @returns {string} trimmed string.
 */
function configString(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

/**
 * Normalize one config path.
 * @param {unknown} value - raw config value.
 * @param {string} fallback - absolute path used when the input is missing.
 * @returns {string} absolute path.
 */
function configPath(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? path.resolve(value.trim()) : fallback
}

/**
 * Clamp one integer config value.
 * @param {unknown} value - raw config value.
 * @param {number} fallback - value used when the input is not a finite number.
 * @param {number} minimum - smallest accepted value.
 * @param {number} maximum - largest accepted value.
 * @returns {number} bounded integer.
 */
function configInteger(value, fallback, minimum, maximum) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(Math.max(Math.round(value), minimum), maximum)
}

/**
 * Resolve the complete plugin configuration once at activation.
 * @param {Record<string, unknown>} [raw] - patch row `config`.
 * @param {Record<string, string | undefined>} [env] - process environment.
 * @returns {object} resolved configuration and derived paths.
 */
export function resolveConfig(raw = {}, env = process.env) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) raw = {}
  const uid = typeof process.getuid === 'function' ? process.getuid() : 0
  const home = resolveDshHome(env)
  const desktopAppName = configString(raw.desktopAppName, 'DeepSeek Harness')
  const desktopAppPath = configPath(raw.desktopAppPath, '/Applications/DeepSeek Harness.app')
  const launchdLabel = configString(raw.launchdLabel, 'dsh')
  const launchdDomain = configString(raw.launchdDomain, `gui/${uid}`)
  return {
    env,
    home,
    sessionRoot: configPath(raw.sessionRoot, path.join(home, SESSIONS_DIR)),
    profilesDir: path.join(home, PROFILES_DIR),
    desktopAppName,
    desktopAppPath,
    desktopBinary: path.join(desktopAppPath, 'Contents', 'MacOS', desktopAppName),
    launchdLabel,
    launchdDomain,
    launchdTarget: `${launchdDomain}/${launchdLabel}`,
    launchdPlist: path.join(os.homedir(), 'Library', 'LaunchAgents', `${launchdLabel}.plist`),
    quitTimeoutMs: configInteger(raw.quitTimeoutMs, 15_000, 2_000, 90_000),
    restartTimeoutMs: configInteger(raw.restartTimeoutMs, 25_000, 4_000, 120_000),
    forceTimeoutMs: configInteger(raw.forceTimeoutMs, 12_000, 2_000, 90_000),
    execTimeoutMs: configInteger(raw.execTimeoutMs, 15_000, 2_000, 60_000),
    // The first osascript call can sit behind a macOS automation prompt.
    automationTimeoutMs: configInteger(raw.automationTimeoutMs, 60_000, 5_000, 180_000),
    stateCacheMs: configInteger(raw.stateCacheMs, 1_200, 0, 15_000),
    settleMs: configInteger(raw.settleMs, 350, 100, 3_000),
  }
}

/**
 * Create the bounded child_process runner used by every probe and action.
 * @param {typeof execFile} [execFileImpl] - injectable for tests.
 * @returns {(command: string, args: string[], options?: object) => Promise<object>} runner.
 */
export function createRunner(execFileImpl = execFile) {
  return function run(command, args, options = {}) {
    const timeout = typeof options.timeoutMs === 'number' ? options.timeoutMs : 15_000
    return new Promise((resolve) => {
      execFileImpl(command, args, {
        timeout,
        maxBuffer: 4 * 1024 * 1024,
        encoding: 'utf8',
        env: options.env ?? process.env,
      }, (error, stdout, stderr) => {
        const out = typeof stdout === 'string' ? stdout : ''
        const err = typeof stderr === 'string' ? stderr : ''
        resolve({
          ok: !error,
          code: error !== null && error !== undefined ? (error.code ?? null) : 0,
          timedOut: Boolean(error && (error.killed === true || error.code === 'ETIMEDOUT')),
          stdout: out,
          stderr: err,
          error: error instanceof Error ? error.message : (error === null || error === undefined ? null : String(error)),
        })
      })
    })
  }
}

/**
 * Parse `lsof -F pcn` output into holder records.
 * @param {string} text - lsof field output.
 * @returns {Array<{pid: number, command: string, paths: string[]}>} holders.
 */
export function parseLsofOutput(text) {
  const holders = new Map()
  let current = null
  for (const line of String(text).split('\n')) {
    if (line === '') continue
    const tag = line[0]
    const value = line.slice(1)
    if (tag === 'p') {
      const pid = Number(value)
      if (!Number.isInteger(pid) || pid <= 0) {
        current = null
        continue
      }
      current = holders.get(pid)
      if (current === undefined) {
        current = { pid, command: '', paths: [] }
        holders.set(pid, current)
      }
    } else if (tag === 'c' && current !== null) {
      current.command = value
    } else if (tag === 'n' && current !== null) {
      current.paths.push(value)
    }
  }
  for (const holder of holders.values()) {
    holder.paths = [...new Set(holder.paths)]
  }
  return [...holders.values()]
}

/**
 * Read the single path out of `lsof -F n` output.
 * @param {string} text - lsof field output.
 * @returns {string | null} the path, or null.
 */
export function parseLsofCwd(text) {
  for (const line of String(text).split('\n')) {
    if (line.startsWith('n') && line.length > 1) return line.slice(1)
  }
  return null
}

/**
 * PIDs that map a readable/executable file as text, ignoring processes that
 * merely opened the file. `lsof` reports both; only `ftxt` identifies a
 * running application whose executable is that binary.
 * @param {string} text - `lsof -F pcfn` output.
 * @returns {number[]} PIDs with a text mapping.
 */
export function parseLsofExecutablePids(text) {
  const pids = new Set()
  let current = null
  let textMapping = false
  for (const line of String(text).split('\n')) {
    if (line === '') continue
    const tag = line[0]
    const value = line.slice(1)
    if (tag === 'p') {
      const pid = Number(value)
      current = Number.isInteger(pid) && pid > 0 ? pid : null
      textMapping = false
    } else if (tag === 'f') {
      textMapping = value === 'txt'
    } else if (tag === 'n' && current !== null && textMapping) {
      pids.add(current)
    }
  }
  return [...pids]
}

/**
 * Parse the stable fields of `launchctl print <target>`.
 * @param {string} text - command output.
 * @returns {{loaded: boolean, state: string | null, pid: number | null, lastExitCode: number | null, lastExitRaw: string | null}} job facts.
 */
export function parseLaunchctlPrint(text) {
  const body = String(text)
  const state = /^\s*state = (.+)$/m.exec(body)?.[1]?.trim() ?? null
  const pidText = /^\s*pid = (\d+)$/m.exec(body)?.[1]
  const pid = pidText === undefined ? null : Number(pidText)
  const lastExitRaw = /^\s*last exit code = (.+)$/m.exec(body)?.[1]?.trim() ?? null
  let lastExitCode = null
  if (lastExitRaw !== null && /^-?\d+$/.test(lastExitRaw)) lastExitCode = Number(lastExitRaw)
  return { loaded: true, state, pid: Number.isInteger(pid) ? pid : null, lastExitCode, lastExitRaw }
}

/**
 * Iterate a list in fixed-size chunks.
 * @template T
 * @param {readonly T[]} items - the list.
 * @param {number} size - chunk size.
 * @returns {Generator<T[]>} chunks.
 */
function* chunked(items, size) {
  for (let index = 0; index < items.length; index += size) {
    yield items.slice(index, index + size)
  }
}

/**
 * Discover every existing `session.lock` under the shared session corpus.
 * @param {string} sessionRoot - `<DSH_HOME>/sessions`.
 * @returns {Promise<string[]>} absolute lock paths.
 */
export async function discoverLockPaths(sessionRoot) {
  const paths = []
  let workspaces
  try {
    workspaces = await fsp.readdir(sessionRoot, { withFileTypes: true })
  } catch {
    return paths
  }
  for (const workspace of workspaces) {
    if (!workspace.isDirectory()) continue
    let sessions
    try {
      sessions = await fsp.readdir(path.join(sessionRoot, workspace.name), { withFileTypes: true })
    } catch {
      continue
    }
    for (const session of sessions) {
      if (!session.isDirectory()) continue
      const lockPath = path.join(sessionRoot, workspace.name, session.name, LOCK_FILE)
      try {
        const stat = await fsp.stat(lockPath)
        if (stat.isFile()) paths.push(lockPath)
      } catch {
        // A session directory without a lock file carries no write authority.
      }
    }
  }
  return paths
}

/**
 * Read one session identity out of its lock path.
 * @param {string} lockPath - absolute `session.lock` path.
 * @param {string} sessionRoot - `<DSH_HOME>/sessions`.
 * @returns {{id: string, dir: string, workspace: string} | null} session identity.
 */
export function sessionFromLockPath(lockPath, sessionRoot) {
  const relative = path.relative(sessionRoot, lockPath)
  const parts = relative.split(path.sep)
  if (parts.length !== 3) return null
  const [workspace, dir] = parts
  const match = /^(?:session-)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(dir)
  return {
    id: match === null ? dir : match[1],
    dir,
    workspace,
  }
}

/**
 * The profile directory name that contains a holder's working directory.
 * @param {string | null} cwd - holder working directory.
 * @param {string} profilesDir - `<DSH_HOME>/profiles`.
 * @returns {string | null} profile name.
 */
export function profileOfCwd(cwd, profilesDir) {
  if (typeof cwd !== 'string' || cwd === '') return null
  const relative = path.relative(profilesDir, cwd)
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return null
  return relative.split(path.sep)[0] || null
}

/**
 * Create the system probes.
 * @param {object} options - probe dependencies and resolved config.
 * @param {object} options.config - resolved configuration.
 * @param {Function} [options.run] - command runner; defaults to the real one.
 * @param {number} [options.selfPid] - this Host's PID.
 * @returns {object} probe methods.
 */
export function createProbe({ config, run = createRunner(), selfPid = process.pid }) {
  /**
   * Read the current lock holders and each holder's working directory.
   * @param {readonly string[]} lockPaths - discovered lock paths.
   * @returns {Promise<Array<{pid: number, command: string, cwd: string | null, paths: string[]}>>} holders.
   */
  async function holders(lockPaths) {
    const merged = new Map()
    for (const chunk of chunked(lockPaths, LOCK_CHUNK)) {
      const result = await run(LSOF, ['-n', '-F', 'pcn', ...chunk], { timeoutMs: PROBE_TIMEOUT_MS })
      if (!result.ok && result.code !== 1) {
        throw new Error(`lsof failed: ${trimOutput(result) || 'no output'}`)
      }
      for (const holder of parseLsofOutput(result.stdout)) {
        const existing = merged.get(holder.pid)
        if (existing === undefined) {
          merged.set(holder.pid, holder)
        } else {
          existing.paths = [...new Set([...existing.paths, ...holder.paths])]
          if (holder.command !== '') existing.command = holder.command
        }
      }
    }
    const list = [...merged.values()]
    await Promise.all(list.map(async (holder) => {
      const result = await run(LSOF, ['-a', '-n', '-p', String(holder.pid), '-d', 'cwd', '-F', 'n'], { timeoutMs: 5_000 })
      holder.cwd = result.ok ? parseLsofCwd(result.stdout) : null
    }))
    return list
  }

  /**
   * Read the launchd job that supervises the web host.
   * @returns {Promise<object>} job facts.
   */
  async function launchd() {
    const result = await run(LAUNCHCTL, ['print', config.launchdTarget], { timeoutMs: 5_000 })
    if (!result.ok) {
      return {
        loaded: false,
        state: null,
        pid: null,
        lastExitCode: null,
        lastExitRaw: null,
        target: config.launchdTarget,
        plistPath: config.launchdPlist,
        error: trimOutput(result) || 'launchctl print failed',
      }
    }
    return {
      ...parseLaunchctlPrint(result.stdout),
      target: config.launchdTarget,
      plistPath: config.launchdPlist,
      error: null,
    }
  }

  /**
   * Whether the desktop application is installed and which of its processes
   * currently map the application binary.
   * @returns {Promise<{installed: boolean, binary: string, pids: number[], error: string | null}>} app facts.
   */
  async function desktop() {
    let installed = false
    try {
      const stat = await fsp.stat(config.desktopBinary)
      installed = stat.isFile()
    } catch {
      installed = false
    }
    if (!installed) {
      return { installed, binary: config.desktopBinary, pids: [], error: null }
    }
    const result = await run(LSOF, ['-n', '-F', 'pcfn', config.desktopBinary], { timeoutMs: 8_000 })
    const pids = result.ok ? parseLsofExecutablePids(result.stdout) : []
    return {
      installed,
      binary: config.desktopBinary,
      pids,
      error: result.ok ? null : (trimOutput(result) || null),
    }
  }

  return { config, selfPid, lockPaths: () => discoverLockPaths(config.sessionRoot), holders, launchd, desktop }
}

/**
 * Trim command output to one readable line for an error or step detail.
 * @param {{stdout?: string, stderr?: string, error?: string | null, timedOut?: boolean}} result - runner result.
 * @returns {string} trimmed output.
 */
export function trimOutput(result) {
  if (result === null || result === undefined) return ''
  if (result.timedOut === true) return 'timed out'
  const text = [result.stderr, result.stdout, result.error]
    .filter((part) => typeof part === 'string' && part.trim() !== '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 300 ? `${text.slice(0, 297)}…` : text
}
