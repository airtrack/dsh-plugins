/**
 * Safe Git subprocess runner, argument validators, and repository discovery.
 *
 * Every Git command executes via `execFile('git', ...)` with explicit argument
 * arrays (never a shell) and `-c core.quotepath=false` so UTF-8 / CJK paths
 * round-trip cleanly. Repository paths are always scoped to the session's
 * working directory (either its enclosing Git root or a nested sub-repository).
 *
 * @module @local/dsh-git-graph/lib/git
 */

import { execFile } from 'node:child_process'
import fsp from 'node:fs/promises'
import path from 'node:path'

export const DEFAULT_TIMEOUT_MS = 30_000
export const MAX_BUFFER_BYTES = 24 * 1024 * 1024

const SKIP_SCAN_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  '.tmp',
  '.cache',
  '.next',
  '.nuxt',
  '.turbo',
  '.venv',
  'venv',
  'dist',
  'build',
  'out',
  'target',
  'vendor',
  'coverage',
  '__pycache__',
])

/** One request or Git error carrying an HTTP status and stable code. */
export class ApiError extends Error {
  /**
   * @param {number} status - HTTP status code.
   * @param {string} message - Human-readable error detail.
   * @param {string} [code] - Stable machine-readable error code.
   */
  constructor(status, message, code = 'error') {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/**
 * Whether a value is a plain non-array object.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Run one git subprocess directly without a shell.
 * @param {string[]} args - Arguments passed to git.
 * @param {{ cwd: string, timeoutMs?: number, allowFailure?: boolean, env?: Record<string, string> }} options
 * @returns {Promise<{ code: number, stdout: string, stderr: string }>}
 */
export function runGit(args, options) {
  const { cwd, timeoutMs = DEFAULT_TIMEOUT_MS, allowFailure = false, env } = options
  const fullArgs = ['-c', 'core.quotepath=false', '-c', 'color.ui=never', ...args]
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      fullArgs,
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: MAX_BUFFER_BYTES,
        encoding: 'utf8',
        windowsHide: true,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
          GCM_INTERACTIVE: 'never',
          GIT_OPTIONAL_LOCKS: '0',
          ...(env ?? {}),
        },
      },
      (error, stdout, stderr) => {
        const out = typeof stdout === 'string' ? stdout : ''
        const err = typeof stderr === 'string' ? stderr : ''
        if (!error) {
          resolve({ code: 0, stdout: out, stderr: err })
          return
        }
        if (error.code === 'ENOENT') {
          reject(new ApiError(500, 'git binary was not found on PATH', 'git-missing'))
          return
        }
        if (error.killed || error.signal === 'SIGTERM') {
          reject(new ApiError(504, `git command timed out after ${timeoutMs}ms`, 'git-timeout'))
          return
        }
        const exitCode = typeof error.code === 'number' ? error.code : 1
        if (allowFailure) {
          resolve({ code: exitCode, stdout: out, stderr: err })
          return
        }
        const detail = (err || out || error.message || 'git command failed').trim()
        reject(new ApiError(400, detail, 'git-failed'))
      },
    )
  })
}

/**
 * Validate a non-empty absolute directory path and verify it exists on disk.
 * @param {unknown} value
 * @param {string} field
 * @returns {Promise<string>} real canonical directory path.
 */
export async function requireDirectory(value, field = 'cwd') {
  if (typeof value !== 'string' || value.trim() === '' || value.includes('\0')) {
    throw new ApiError(400, `${field} must be a non-empty directory path`, 'invalid-path')
  }
  const resolved = path.resolve(value)
  let stat
  try {
    stat = await fsp.stat(resolved)
  } catch {
    throw new ApiError(404, `Directory does not exist: ${resolved}`, 'dir-not-found')
  }
  if (!stat.isDirectory()) {
    throw new ApiError(400, `Path is not a directory: ${resolved}`, 'not-a-directory')
  }
  try {
    return await fsp.realpath(resolved)
  } catch {
    return resolved
  }
}

/**
 * Whether `child` is equal to or strictly inside `parent`.
 * @param {string} parent - Canonical path.
 * @param {string} child - Canonical path.
 * @returns {boolean}
 */
export function isPathInside(parent, child) {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

/**
 * Return the git top-level directory containing `dir`, or null if not in a repo.
 * @param {string} dir
 * @param {number} [timeoutMs]
 * @returns {Promise<string | null>}
 */
export async function findRepoRoot(dir, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const res = await runGit(['rev-parse', '--show-toplevel'], {
    cwd: dir,
    timeoutMs,
    allowFailure: true,
  })
  if (res.code !== 0) return null
  const raw = res.stdout.trim()
  if (raw === '') return null
  try {
    return await fsp.realpath(raw)
  } catch {
    return path.resolve(raw)
  }
}

/**
 * Return the git metadata directory (`.git` or worktree gitdir) for `repoPath`.
 * @param {string} repoPath
 * @param {number} [timeoutMs]
 * @returns {Promise<string | null>}
 */
export async function findGitDir(repoPath, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const res = await runGit(['rev-parse', '--git-dir'], {
    cwd: repoPath,
    timeoutMs,
    allowFailure: true,
  })
  if (res.code !== 0) return null
  const raw = res.stdout.trim()
  if (raw === '') return null
  return path.isAbsolute(raw) ? raw : path.resolve(repoPath, raw)
}

/**
 * Discover git repositories visible from a session working directory:
 * the enclosing repository (if any) plus nested sub-repositories up to depth 2.
 * @param {string} rawSessionCwd
 * @param {{ timeoutMs?: number, maxRepos?: number }} [options]
 */
export async function discoverRepos(rawSessionCwd, options = {}) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxRepos = options.maxRepos ?? 50
  const sessionCwd = await requireDirectory(rawSessionCwd, 'cwd')
  const seen = new Set()
  const repos = []

  const addRepo = (repoPath, isPrimary = false) => {
    if (seen.has(repoPath) || repos.length >= maxRepos) return
    seen.add(repoPath)
    const rel = path.relative(sessionCwd, repoPath)
    repos.push({
      path: repoPath,
      name: path.basename(repoPath) || repoPath,
      relative: rel === '' ? '.' : rel,
      isPrimary,
    })
  }

  const primaryRoot = await findRepoRoot(sessionCwd, timeoutMs)
  if (primaryRoot !== null) {
    addRepo(primaryRoot, true)
  }

  // Scan nested subdirectories (depth 1 and 2) for sub-repos / submodules.
  const queue = [{ dir: sessionCwd, depth: 0 }]
  while (queue.length > 0 && repos.length < maxRepos) {
    const { dir, depth } = queue.shift()
    if (depth >= 2) continue
    let entries
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (repos.length >= maxRepos) break
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('.') || SKIP_SCAN_DIRS.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      const gitMarker = path.join(full, '.git')
      let hasGit = false
      try {
        await fsp.lstat(gitMarker)
        hasGit = true
      } catch {
        hasGit = false
      }
      if (hasGit) {
        let canonical = full
        try {
          canonical = await fsp.realpath(full)
        } catch {
          // keep full
        }
        addRepo(canonical, repos.length === 0)
      } else if (depth + 1 < 2) {
        queue.push({ dir: full, depth: depth + 1 })
      }
    }
  }

  return {
    sessionCwd,
    primaryRepo: primaryRoot ?? (repos[0]?.path ?? null),
    repos,
  }
}

/**
 * Resolve and authorize a target git repository relative to `sessionCwd`.
 * Allows the enclosing git root of `sessionCwd` or any git repository nested
 * inside `sessionCwd`.
 * @param {unknown} rawSessionCwd
 * @param {unknown} [rawRepoPath]
 * @param {number} [timeoutMs]
 * @returns {Promise<{ sessionCwd: string, repoPath: string }>}
 */
export async function resolveScopedRepo(rawSessionCwd, rawRepoPath, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const sessionCwd = await requireDirectory(rawSessionCwd, 'cwd')
  const enclosingRoot = await findRepoRoot(sessionCwd, timeoutMs)

  if (rawRepoPath === undefined || rawRepoPath === null || rawRepoPath === '') {
    if (enclosingRoot === null) {
      throw new ApiError(404, 'Current working directory is not inside a Git repository', 'not-a-repo')
    }
    return { sessionCwd, repoPath: enclosingRoot }
  }

  const candidateDir = await requireDirectory(rawRepoPath, 'repoPath')
  const candidateRoot = await findRepoRoot(candidateDir, timeoutMs)
  if (candidateRoot === null) {
    throw new ApiError(404, `Not a Git repository: ${candidateDir}`, 'not-a-repo')
  }

  const allowed =
    (enclosingRoot !== null && candidateRoot === enclosingRoot) ||
    isPathInside(sessionCwd, candidateRoot)

  if (!allowed) {
    throw new ApiError(403, 'Repository path is outside the active session workspace', 'repo-out-of-scope')
  }

  return { sessionCwd, repoPath: candidateRoot }
}

/**
 * Validate a Git commit SHA (short or full hex).
 * @param {unknown} value
 * @param {string} [field]
 * @returns {string}
 */
export function requireHash(value, field = 'hash') {
  if (typeof value !== 'string' || !/^[0-9a-f]{4,64}$/i.test(value.trim())) {
    throw new ApiError(400, `${field} must be a valid Git commit hash`, 'invalid-hash')
  }
  return value.trim()
}

/**
 * Validate a safe Git reference (branch, remote branch, tag, or hash) that
 * cannot be interpreted as a command-line option.
 * @param {unknown} value
 * @param {string} [field]
 * @returns {string}
 */
export function requireRef(value, field = 'ref') {
  if (typeof value !== 'string') {
    throw new ApiError(400, `${field} must be a string`, 'invalid-ref')
  }
  const ref = value.trim()
  if (ref === '' || ref.length > 256) {
    throw new ApiError(400, `${field} must be a non-empty Git ref`, 'invalid-ref')
  }
  if (
    ref.startsWith('-') ||
    /[\0\r\n\t\s~^:?*[\]\\]/.test(ref) ||
    ref.includes('..') ||
    ref.includes('@{') ||
    ref.endsWith('/') ||
    ref.endsWith('.lock')
  ) {
    throw new ApiError(400, `Invalid Git ref: ${ref}`, 'invalid-ref')
  }
  return ref
}

/**
 * Validate a new branch or tag name using `git check-ref-format`.
 * @param {string} repoPath
 * @param {unknown} value
 * @param {'branch' | 'tag'} kind
 * @returns {Promise<string>}
 */
export async function requireNewRefName(repoPath, value, kind = 'branch') {
  const name = requireRef(value, kind)
  const checkArgs = kind === 'branch'
    ? ['check-ref-format', '--branch', name]
    : ['check-ref-format', `refs/tags/${name}`]
  const res = await runGit(checkArgs, { cwd: repoPath, allowFailure: true })
  if (res.code !== 0) {
    throw new ApiError(400, `Invalid ${kind} name: ${name}`, 'invalid-ref-name')
  }
  return name
}

/**
 * Validate a git remote name (e.g. `origin`, `upstream`).
 * @param {unknown} value
 * @returns {string}
 */
export function requireRemoteName(value) {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'remote must be a string', 'invalid-remote')
  }
  const remote = value.trim()
  if (remote === '' || remote.startsWith('-') || !/^[A-Za-z0-9._-]+$/.test(remote)) {
    throw new ApiError(400, `Invalid remote name: ${remote}`, 'invalid-remote')
  }
  return remote
}

/**
 * Validate a stash selector such as `stash@{0}`.
 * @param {unknown} value
 * @returns {string}
 */
export function requireStashSelector(value) {
  if (typeof value !== 'string' || !/^stash@\{\d+\}$/.test(value.trim())) {
    throw new ApiError(400, `Invalid stash selector: ${String(value)}`, 'invalid-stash')
  }
  return value.trim()
}

/**
 * Validate a repository-relative file path.
 * @param {unknown} value
 * @param {string} [field]
 * @returns {string}
 */
export function requireRepoRelativePath(value, field = 'filePath') {
  if (typeof value !== 'string' || value === '' || value.includes('\0')) {
    throw new ApiError(400, `${field} must be a non-empty relative path`, 'invalid-file-path')
  }
  const normalized = value.replace(/\\/g, '/')
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    throw new ApiError(400, `${field} must be relative to the repository root`, 'invalid-file-path')
  }
  const segments = normalized.split('/')
  if (segments.some(seg => seg === '..')) {
    throw new ApiError(400, `${field} must not traverse outside the repository`, 'invalid-file-path')
  }
  return normalized
}

/**
 * Validate a bounded integer parameter.
 * @param {unknown} value
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clampInt(value, fallback, min, max) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(Math.max(Math.trunc(num), min), max)
}
