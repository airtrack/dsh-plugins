/**
 * Host half of the Git Graph plugin (`@local/dsh-git-graph`).
 *
 * Exposes one authenticated JSON POST endpoint at `/plugin-git-graph/api` on
 * DSH's `webServer` (`auth: 'required'`), so Connection's Host/Origin fence and
 * browser credential check admit every request before this handler runs.
 *
 * All Git commands are executed directly via `execFile('git', ...)` without a
 * shell, and every repository path is scoped to the requesting session's
 * working directory (its enclosing Git root or nested sub-repositories).
 *
 * @module @local/dsh-git-graph
 */

import {
  ApiError,
  DEFAULT_TIMEOUT_MS,
  clampInt,
  discoverRepos,
  isPlainObject,
  resolveScopedRepo,
} from './lib/git.js'
import {
  getCommitComparison,
  getCommitDetails,
  getFileDiff,
  getGraph,
  getRepoStatus,
  getTagDetails,
} from './lib/queries.js'
import * as actions from './lib/actions.js'

export const name = 'git-graph'
export const inject = ['webServer', 'connection']

export const API_ROUTE = '/plugin-git-graph/api'
const MAX_BODY_BYTES = 256 * 1024

function sendJson(response, status, payload, headers = {}) {
  if (response.headersSent || response.writableEnded) {
    try {
      response.end()
    } catch {
      // Socket already closed.
    }
    return
  }
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': Buffer.byteLength(body),
    ...headers,
  })
  response.end(body)
}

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
      reject(new ApiError(400, `Could not read request body: ${error.message}`, 'read-error'))
    })
    request.on('end', () => {
      if (tooLarge) {
        reject(new ApiError(413, `Request body must be at most ${MAX_BODY_BYTES} bytes`, 'body-too-large'))
        return
      }
      const text = Buffer.concat(chunks).toString('utf8')
      if (text.trim() === '') {
        reject(new ApiError(400, 'Request body must be a JSON object', 'invalid-json'))
        return
      }
      let parsed
      try {
        parsed = JSON.parse(text)
      } catch {
        reject(new ApiError(400, 'Request body must be valid JSON', 'invalid-json'))
        return
      }
      if (!isPlainObject(parsed)) {
        reject(new ApiError(400, 'Request body must be a JSON object', 'invalid-json'))
        return
      }
      resolve(parsed)
    })
  })
}

/**
 * Create the operation dispatcher bound to plugin configuration.
 * Exported for unit and integration testing without starting a server.
 * @param {{ defaultLimit?: number, commandTimeoutMs?: number }} [rawConfig]
 */
export function createDispatcher(rawConfig = {}) {
  const config = isPlainObject(rawConfig) ? rawConfig : {}
  const defaultLimit = clampInt(config.defaultLimit, 200, 20, 2000)
  const timeoutMs = clampInt(config.commandTimeoutMs, DEFAULT_TIMEOUT_MS, 2000, 120_000)

  const repoOps = {
    async status(repoPath) {
      return getRepoStatus(repoPath, timeoutMs)
    },
    async graph(repoPath, body) {
      return getGraph(repoPath, {
        limit: body.limit ?? defaultLimit,
        skip: body.skip ?? 0,
        branches: body.branches,
        showRemoteBranches: body.showRemoteBranches,
        showTags: body.showTags,
        showStashes: body.showStashes,
        order: body.order,
        timeoutMs,
      })
    },
    async commitDetails(repoPath, body) {
      return getCommitDetails(repoPath, body.hash, {
        isStash: body.isStash === true,
        timeoutMs,
      })
    },
    async compareCommits(repoPath, body) {
      return getCommitComparison(repoPath, body.fromHash, body.toHash, { timeoutMs })
    },
    async fileDiff(repoPath, body) {
      return getFileDiff(repoPath, {
        hash: body.hash,
        fromHash: body.fromHash,
        toHash: body.toHash,
        filePath: body.filePath,
        oldPath: body.oldPath,
        working: body.working,
        isStash: body.isStash === true,
        contextLines: body.contextLines,
        full: body.full === true,
        timeoutMs,
      })
    },
    async tagDetails(repoPath, body) {
      return getTagDetails(repoPath, body.tag, timeoutMs)
    },
    checkout: (repoPath, body) => actions.checkout(repoPath, body, timeoutMs),
    createBranch: (repoPath, body) => actions.createBranch(repoPath, body, timeoutMs),
    renameBranch: (repoPath, body) => actions.renameBranch(repoPath, body, timeoutMs),
    deleteBranch: (repoPath, body) => actions.deleteBranch(repoPath, body, timeoutMs),
    merge: (repoPath, body) => actions.merge(repoPath, body, timeoutMs),
    rebase: (repoPath, body) => actions.rebase(repoPath, body, timeoutMs),
    abortOperation: (repoPath, body) => actions.abortOperation(repoPath, body, timeoutMs),
    continueOperation: (repoPath, body) => actions.continueOperation(repoPath, body, timeoutMs),
    cherryPick: (repoPath, body) => actions.cherryPick(repoPath, body, timeoutMs),
    revertCommit: (repoPath, body) => actions.revertCommit(repoPath, body, timeoutMs),
    resetBranch: (repoPath, body) => actions.resetBranch(repoPath, body, timeoutMs),
    createTag: (repoPath, body) => actions.createTag(repoPath, body, timeoutMs),
    deleteTag: (repoPath, body) => actions.deleteTag(repoPath, body, timeoutMs),
    pushTag: (repoPath, body) => actions.pushTag(repoPath, body, timeoutMs),
    fetch: (repoPath, body) => actions.fetchRemote(repoPath, body, timeoutMs),
    pull: (repoPath, body) => actions.pullRemote(repoPath, body, timeoutMs),
    push: (repoPath, body) => actions.pushRemote(repoPath, body, timeoutMs),
    stage: (repoPath, body) => actions.stageFiles(repoPath, body, timeoutMs),
    unstage: (repoPath, body) => actions.unstageFiles(repoPath, body, timeoutMs),
    discard: (repoPath, body) => actions.discardFile(repoPath, body, timeoutMs),
    commit: (repoPath, body) => actions.commitChanges(repoPath, body, timeoutMs),
    stashCreate: (repoPath, body) => actions.stashCreate(repoPath, body, timeoutMs),
    stashApply: (repoPath, body) => actions.stashApply(repoPath, body, timeoutMs),
    stashPop: (repoPath, body) => actions.stashPop(repoPath, body, timeoutMs),
    stashDrop: (repoPath, body) => actions.stashDrop(repoPath, body, timeoutMs),
    stashBranch: (repoPath, body) => actions.stashBranch(repoPath, body, timeoutMs),
  }

  return async function dispatch(body) {
    const op = body.op
    if (typeof op !== 'string' || op === '') {
      throw new ApiError(400, 'op must be a non-empty string', 'missing-op')
    }
    if (op === 'discover') {
      return discoverRepos(body.cwd, { timeoutMs })
    }
    if (op === 'initRepo') {
      return actions.initRepo(body.cwd, timeoutMs)
    }
    if (!Object.hasOwn(repoOps, op)) {
      throw new ApiError(400, `Unknown operation: ${op}`, 'unknown-op')
    }
    const { repoPath } = await resolveScopedRepo(body.cwd, body.repoPath, timeoutMs)
    return repoOps[op](repoPath, body)
  }
}

/**
 * Register the Git Graph Host API route on DSH's WebServer.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {object} [rawConfig]
 */
export function apply(ctx, rawConfig = {}) {
  const dispatch = createDispatcher(rawConfig)

  async function handleRequest(request, response) {
    if ((request.method ?? 'GET').toUpperCase() !== 'POST') {
      sendJson(response, 405, { ok: false, code: 'method-not-allowed', message: 'Only POST is supported' }, { allow: 'POST' })
      return
    }
    let body
    try {
      body = await readJsonObject(request)
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 400
      sendJson(response, status, {
        ok: false,
        code: error instanceof ApiError ? error.code : 'invalid-json',
        message: error instanceof Error ? error.message : String(error),
      })
      return
    }
    try {
      const value = await dispatch(body)
      sendJson(response, 200, { ok: true, value })
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 500
      if (!(error instanceof ApiError)) {
        ctx.logger?.warn?.('git-graph: request failed', error)
      }
      sendJson(response, status, {
        ok: false,
        code: error instanceof ApiError ? error.code : 'internal-error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: API_ROUTE,
    auth: 'required',
    handler: (request, response) => {
      handleRequest(request, response).catch((error) => {
        ctx.logger?.warn?.('git-graph: unhandled handler error', error)
        sendJson(response, 500, {
          ok: false,
          code: 'internal-error',
          message: error instanceof Error ? error.message : String(error),
        })
      })
    },
  }), 'git-graph: API route')
}
