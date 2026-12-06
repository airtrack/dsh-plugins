/**
 * Host half of the GitHub repositories panel.
 *
 * The browser half renders a GitHub-style workspace, but every GitHub request
 * runs here: the access token never leaves this process, never enters the
 * model's context, and is stored by `store.js` under DSH_HOME so a DSH restart
 * keeps the account signed in.
 *
 * Endpoints are same-origin under `/plugin-github` and answer loopback clients
 * only. GitHub failures are mapped to stable codes the client can localize:
 * `signed-out`, `unauthorized`, `rate-limited`, `not-found`, `network`.
 *
 * @module @local/dsh-github-panel
 */

import { authFile, clearAuth, patchAuth, readAuth, writeAuth } from './store.js'

export const name = 'github-panel'
export const inject = ['webServer']

const ROUTE_PREFIX = '/plugin-github'
const API_ORIGIN = 'https://api.github.com'
const DEVICE_CODE_URL = 'https://github.com/login/device/code'
const ACCESS_TOKEN_URL = 'https://github.com/login/oauth/access_token'
const REQUEST_SCOPE = 'repo read:user'
const REQUEST_TIMEOUT_MS = 20_000
const CACHE_TTL_MS = 60_000
const MAX_BODY_BYTES = 32 * 1024
const MAX_FILE_BYTES = 512 * 1024
const DEFAULT_BRANCH_REFS = 'HEAD'

/** One request-level failure with a status, a stable code, and extra fields. */
class RequestError extends Error {
  constructor(status, message, code, extra) {
    super(message)
    this.name = 'RequestError'
    this.status = status
    this.code = code
    this.extra = extra
  }
}

/** Repository cache: page lists and per-repository bundles expire quickly. */
const cache = new Map()

/**
 * Advances whenever a refresh invalidates the page lists. It is part of the
 * list cache key, so a page request that started before the refresh cannot
 * repopulate the cache with pre-refresh data when it finally resolves.
 */
let reposCacheEpoch = 0

/** The one device-flow attempt this process is currently tracking. */
let pendingDevice = null

function cacheGet(key) {
  const hit = cache.get(key)
  if (!hit) return undefined
  if (hit.expiresAt <= Date.now()) {
    cache.delete(key)
    return undefined
  }
  return hit.value
}

function cacheSet(key, value, ttlMs = CACHE_TTL_MS) {
  if (cache.size > 240) cache.clear()
  cache.set(key, { value, expiresAt: Date.now() + ttlMs })
}

function cacheClear(prefix) {
  for (const key of [...cache.keys()]) {
    if (prefix === undefined || key.startsWith(prefix)) cache.delete(key)
  }
}

function isLoopback(request) {
  const address = request.socket?.remoteAddress
  return address === undefined || address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value)
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.end(body)
}

async function readJsonBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) {
      throw new RequestError(413, 'Request body is too large', 'body-too-large')
    }
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    throw new RequestError(400, 'Request body must be JSON', 'invalid-json')
  }
}

function asString(value, field, maxLength = 400) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new RequestError(400, `Missing ${field}`, 'invalid-input')
  }
  return value.trim().slice(0, maxLength)
}

function asName(value, field) {
  const name = asString(value, field, 100)
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) {
    throw new RequestError(400, `Invalid ${field}`, 'invalid-input')
  }
  return name
}

function encodePath(path) {
  const segments = String(path ?? '')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment !== '')
  for (const segment of segments) {
    if (segment === '.' || segment === '..' || segment.includes('\\')) {
      throw new RequestError(400, 'Invalid repository path', 'invalid-input')
    }
  }
  return segments.map((segment) => encodeURIComponent(segment)).join('/')
}

function decodeBase64(content) {
  if (typeof content !== 'string') return ''
  return Buffer.from(content.replace(/\s+/g, ''), 'base64').toString('utf8')
}

function githubFailure(status, data, response) {
  const message = data && typeof data.message === 'string'
    ? data.message
    : `GitHub API responded ${status}`
  const remaining = response.headers.get('x-ratelimit-remaining')
  const reset = Number(response.headers.get('x-ratelimit-reset'))
  const retryAt = remaining === '0' && Number.isFinite(reset) && reset > 0 ? reset * 1000 : undefined
  let code = 'github-error'
  if (status === 401) code = 'unauthorized'
  else if (status === 404) code = 'not-found'
  else if (status === 403 && remaining === '0') code = 'rate-limited'
  else if (status === 429) code = 'rate-limited'
  return new RequestError(status, message, code, {
    ...(retryAt ? { retryAt } : {}),
    ...(data && typeof data.documentation_url === 'string' ? { documentation: data.documentation_url } : {}),
  })
}

/** Call the GitHub REST API with the panel's headers and one shared timeout. */
async function githubRequest(token, path, options = {}) {
  const url = /^https:\/\//.test(path) ? path : `${API_ORIGIN}${path}`
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'dsh-github-panel',
    ...(options.headers ?? {}),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  let response
  try {
    response = await fetch(url, {
      ...options,
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new RequestError(502, `Cannot reach GitHub: ${detail}`, 'network')
  }
  const text = await response.text()
  let data = null
  if (text !== '') {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }
  if (!response.ok) throw githubFailure(response.status, data, response)
  return { data, response }
}

/** POST a form to github.com's OAuth endpoints and parse its JSON reply. */
async function githubForm(url, fields) {
  let response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'dsh-github-panel',
      },
      body: new URLSearchParams(fields).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new RequestError(502, `Cannot reach github.com: ${detail}`, 'network')
  }
  const text = await response.text()
  let data = null
  try {
    data = text === '' ? null : JSON.parse(text)
  } catch {
    data = null
  }
  if (!response.ok) {
    const description = data && typeof data.error_description === 'string'
      ? data.error_description
      : `github.com responded ${response.status}`
    throw new RequestError(502, description, 'device-failed')
  }
  if (!data || typeof data !== 'object') {
    throw new RequestError(502, 'github.com returned an unexpected response', 'device-failed')
  }
  return data
}

/** Keep one optional call from failing an otherwise useful repository bundle. */
async function optional(run) {
  try {
    return await run()
  } catch {
    return null
  }
}

function summarizeUser(user) {
  return {
    login: user.login,
    id: user.id,
    name: typeof user.name === 'string' && user.name !== '' ? user.name : user.login,
    avatarUrl: user.avatar_url,
    htmlUrl: user.html_url,
    publicRepos: user.public_repos ?? 0,
    privateRepos: user.total_private_repos ?? 0,
    followers: user.followers ?? 0,
    following: user.following ?? 0,
  }
}

function summarizeRepo(repo) {
  return {
    id: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    owner: {
      login: repo.owner?.login ?? '',
      avatarUrl: repo.owner?.avatar_url ?? '',
    },
    private: Boolean(repo.private),
    fork: Boolean(repo.fork),
    archived: Boolean(repo.archived),
    visibility: repo.visibility ?? (repo.private ? 'private' : 'public'),
    description: repo.description ?? '',
    htmlUrl: repo.html_url,
    language: repo.language ?? null,
    stars: repo.stargazers_count ?? 0,
    forks: repo.forks_count ?? 0,
    watchers: repo.subscribers_count ?? 0,
    openIssues: repo.open_issues_count ?? 0,
    defaultBranch: repo.default_branch ?? 'main',
    updatedAt: repo.updated_at ?? null,
    pushedAt: repo.pushed_at ?? null,
    topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 20) : [],
  }
}

function summarizeCommit(commit) {
  if (!commit) return null
  const message = typeof commit.commit?.message === 'string' ? commit.commit.message : ''
  return {
    sha: commit.sha,
    shortSha: String(commit.sha ?? '').slice(0, 7),
    message: message.split('\n')[0],
    authorName: commit.commit?.author?.name ?? commit.author?.login ?? '',
    authorLogin: commit.author?.login ?? '',
    authorAvatarUrl: commit.author?.avatar_url ?? '',
    date: commit.commit?.author?.date ?? null,
    htmlUrl: commit.html_url ?? '',
  }
}

function summarizeIssue(issue) {
  return {
    number: issue.number,
    title: issue.title,
    state: issue.state,
    user: {
      login: issue.user?.login ?? '',
      avatarUrl: issue.user?.avatar_url ?? '',
    },
    labels: Array.isArray(issue.labels)
      ? issue.labels
        .filter((label) => label && typeof label === 'object')
        .map((label) => ({ name: label.name ?? '', color: label.color ?? '8b949e' }))
      : [],
    comments: issue.comments ?? 0,
    createdAt: issue.created_at ?? null,
    updatedAt: issue.updated_at ?? null,
    htmlUrl: issue.html_url ?? '',
    pullRequest: Boolean(issue.pull_request),
  }
}

function summarizePull(pull) {
  return {
    number: pull.number,
    title: pull.title,
    state: pull.state,
    draft: Boolean(pull.draft),
    user: {
      login: pull.user?.login ?? '',
      avatarUrl: pull.user?.avatar_url ?? '',
    },
    head: pull.head?.ref ?? '',
    base: pull.base?.ref ?? '',
    comments: pull.comments ?? 0,
    reviewComments: pull.review_comments ?? 0,
    createdAt: pull.created_at ?? null,
    updatedAt: pull.updated_at ?? null,
    htmlUrl: pull.html_url ?? '',
  }
}

async function fetchUser(token) {
  const { data } = await githubRequest(token, '/user')
  return summarizeUser(data)
}

function requireAuth(auth) {
  if (!auth || typeof auth.token !== 'string' || auth.token === '') {
    throw new RequestError(401, 'Not signed in to GitHub', 'signed-out')
  }
  return auth
}

async function lookupStarred(token, owner, repo) {
  try {
    await githubRequest(token, `/user/starred/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`)
    return true
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) return false
    return null
  }
}

function parsePage(value, fallback = 1) {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  if (!Number.isFinite(parsed) || parsed < 1) return fallback
  return Math.min(parsed, 100)
}

/** `fresh=1` marks a user-initiated refresh that must skip the response cache. */
function isFreshRequest(url) {
  return url.searchParams.get('fresh') === '1'
}

async function apiState(response) {
  const auth = await readAuth()
  sendJson(response, 200, {
    authenticated: Boolean(auth && auth.token),
    user: auth?.user ?? null,
    clientId: typeof auth?.clientId === 'string' ? auth.clientId : '',
    signedInAt: typeof auth?.signedInAt === 'number' ? auth.signedInAt : null,
  })
}

async function apiLogin(request, response) {
  const body = await readJsonBody(request)
  const token = asString(body.token, 'token', 400)
  if (!/^[A-Za-z0-9_]{20,}$/.test(token)) {
    throw new RequestError(
      400,
      'That value is not a GitHub access token. Copy the token GitHub generated for you.',
      'invalid-token',
    )
  }
  const user = await fetchUser(token)
  const current = await readAuth()
  await writeAuth({
    version: 1,
    token,
    user,
    clientId: typeof current?.clientId === 'string' ? current.clientId : '',
    signedInAt: Date.now(),
  })
  pendingDevice = null
  cacheClear()
  sendJson(response, 200, { authenticated: true, user })
}

async function apiLogout(response) {
  await clearAuth()
  pendingDevice = null
  cacheClear()
  sendJson(response, 200, { authenticated: false })
}

async function apiDeviceStart(request, response) {
  const body = await readJsonBody(request)
  const current = await readAuth()
  const clientId = asString(
    typeof body.clientId === 'string' && body.clientId.trim() !== '' ? body.clientId : current?.clientId,
    'clientId',
    64,
  )
  if (!/^[A-Za-z0-9._-]{8,128}$/.test(clientId)) {
    throw new RequestError(400, 'That does not look like a GitHub OAuth App client ID', 'invalid-client-id')
  }
  const data = await githubForm(DEVICE_CODE_URL, {
    client_id: clientId,
    scope: REQUEST_SCOPE,
  })
  if (typeof data.device_code !== 'string' || typeof data.user_code !== 'string') {
    throw new RequestError(502, 'GitHub did not return a device code', 'device-failed')
  }
  const interval = Math.max(5, Number(data.interval) || 5)
  pendingDevice = {
    deviceCode: data.device_code,
    clientId,
    interval,
    nextPollAt: 0,
    expiresAt: Date.now() + (Number(data.expires_in) || 900) * 1000,
  }
  await patchAuth({ clientId })
  sendJson(response, 200, {
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    expiresIn: Number(data.expires_in) || 900,
    interval,
  })
}

async function apiDevicePoll(request, response) {
  await readJsonBody(request)
  if (!pendingDevice) {
    sendJson(response, 200, { status: 'none' })
    return
  }
  if (Date.now() >= pendingDevice.expiresAt) {
    pendingDevice = null
    sendJson(response, 200, { status: 'expired' })
    return
  }
  if (Date.now() < pendingDevice.nextPollAt) {
    sendJson(response, 200, { status: 'pending', interval: pendingDevice.interval })
    return
  }
  pendingDevice.nextPollAt = Date.now() + pendingDevice.interval * 1000
  const data = await githubForm(ACCESS_TOKEN_URL, {
    client_id: pendingDevice.clientId,
    device_code: pendingDevice.deviceCode,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  })
  if (data.error === 'authorization_pending') {
    sendJson(response, 200, { status: 'pending', interval: pendingDevice.interval })
    return
  }
  if (data.error === 'slow_down') {
    pendingDevice.interval += 5
    sendJson(response, 200, { status: 'pending', interval: pendingDevice.interval })
    return
  }
  if (data.error === 'expired_token') {
    pendingDevice = null
    sendJson(response, 200, { status: 'expired' })
    return
  }
  if (data.error === 'access_denied') {
    pendingDevice = null
    sendJson(response, 200, { status: 'denied' })
    return
  }
  if (typeof data.access_token !== 'string' || data.access_token === '') {
    throw new RequestError(502, data.error_description || 'GitHub did not return an access token', 'device-failed')
  }
  const user = await fetchUser(data.access_token)
  await writeAuth({
    version: 1,
    token: data.access_token,
    user,
    clientId: pendingDevice.clientId,
    scope: typeof data.scope === 'string' ? data.scope : REQUEST_SCOPE,
    signedInAt: Date.now(),
  })
  pendingDevice = null
  cacheClear()
  sendJson(response, 200, { status: 'authorized', user })
}

async function apiRepos(response, url) {
  const auth = requireAuth(await readAuth())
  const page = parsePage(url.searchParams.get('page'))
  // A user refresh drops every cached page list, so a later "load more" cannot
  // append pages that were cached before the repository list changed.
  if (isFreshRequest(url)) {
    reposCacheEpoch += 1
    cacheClear('repos:')
  }
  const cacheKey = `repos:${reposCacheEpoch}:${auth.user?.login ?? 'user'}:${page}`
  const cached = cacheGet(cacheKey)
  if (cached) {
    sendJson(response, 200, cached)
    return
  }
  const search = new URLSearchParams({
    affiliation: 'owner,collaborator,organization_member',
    // `pushed` follows the last commit. `updated` also moves for repository
    // record edits (description, topics, settings), so it can sit weeks behind
    // a fresh push and would order and paginate the list by the wrong time.
    sort: 'pushed',
    direction: 'desc',
    per_page: '100',
    page: String(page),
  })
  const { data, response: upstream } = await githubRequest(auth.token, `/user/repos?${search.toString()}`)
  const items = Array.isArray(data) ? data.map(summarizeRepo) : []
  const link = upstream.headers.get('link') ?? ''
  const hasMore = items.length === 100 || /rel="next"/.test(link)
  const payload = {
    items,
    page,
    hasMore,
    authenticated: true,
    user: auth.user ?? null,
  }
  cacheSet(cacheKey, payload)
  sendJson(response, 200, payload)
}

async function apiRepo(response, url) {
  const auth = requireAuth(await readAuth())
  const owner = asName(url.searchParams.get('owner'), 'owner')
  const repo = asName(url.searchParams.get('repo'), 'repo')
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  const cacheKey = `repo:${owner.toLowerCase()}/${repo.toLowerCase()}`
  const cached = cacheGet(cacheKey)
  if (cached) {
    sendJson(response, 200, cached)
    return
  }

  const { data: repoData } = await githubRequest(auth.token, base)
  const defaultBranch = repoData.default_branch ?? 'main'

  const [languages, readme, rootEntries, latestCommit, starred] = await Promise.all([
    optional(async () => {
      const { data } = await githubRequest(auth.token, `${base}/languages`)
      return data && typeof data === 'object' ? data : {}
    }),
    optional(async () => {
      const { data } = await githubRequest(auth.token, `${base}/readme`)
      const text = decodeBase64(data?.content)
      if (text === '') return null
      return {
        path: data?.path ?? 'README.md',
        text,
        htmlUrl: data?.html_url ?? '',
      }
    }),
    optional(async () => {
      const { data } = await githubRequest(auth.token, `${base}/contents`)
      return Array.isArray(data)
        ? data.map((entry) => ({
          name: entry.name,
          path: entry.path,
          type: entry.type,
          size: entry.size ?? 0,
          sha: entry.sha ?? '',
        }))
        : []
    }),
    optional(async () => {
      const { data } = await githubRequest(auth.token, `${base}/commits?per_page=1`)
      return summarizeCommit(Array.isArray(data) ? data[0] : null)
    }),
    lookupStarred(auth.token, owner, repo),
  ])

  const payload = {
    repo: {
      ...summarizeRepo(repoData),
      homepage: typeof repoData.homepage === 'string' ? repoData.homepage : '',
      license: repoData.license
        ? { key: repoData.license.spdx_id ?? '', name: repoData.license.name ?? '' }
        : null,
      sizeKb: repoData.size ?? 0,
      createdAt: repoData.created_at ?? null,
      subscribers: repoData.subscribers_count ?? 0,
      defaultBranch,
    },
    languages: languages ?? {},
    readme: readme ?? null,
    entries: rootEntries ?? [],
    latestCommit: latestCommit ?? null,
    starred: starred ?? false,
    empty: Array.isArray(rootEntries) && rootEntries.length === 0,
  }
  cacheSet(cacheKey, payload)
  sendJson(response, 200, payload)
}

async function apiContents(response, url) {
  const auth = requireAuth(await readAuth())
  const owner = asName(url.searchParams.get('owner'), 'owner')
  const repo = asName(url.searchParams.get('repo'), 'repo')
  const rawPath = url.searchParams.get('path') ?? ''
  const path = encodePath(rawPath)
  const ref = url.searchParams.get('ref')
  const suffix = path === '' ? '' : `/${path}`
  const query = ref ? `?ref=${encodeURIComponent(ref)}` : ''
  const cacheKey = `contents:${owner.toLowerCase()}/${repo.toLowerCase()}:${path}:${ref ?? ''}`
  const cached = cacheGet(cacheKey)
  if (cached) {
    sendJson(response, 200, cached)
    return
  }
  const { data } = await githubRequest(
    auth.token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${suffix}${query}`,
  )
  let payload
  if (Array.isArray(data)) {
    payload = {
      type: 'dir',
      path: rawPath,
      entries: data.map((entry) => ({
        name: entry.name,
        path: entry.path,
        type: entry.type,
        size: entry.size ?? 0,
        sha: entry.sha ?? '',
      })),
    }
  } else {
    const size = data?.size ?? 0
    const binary = data?.encoding !== 'base64' || size > MAX_FILE_BYTES
    const text = binary ? '' : decodeBase64(data?.content)
    payload = {
      type: 'file',
      path: data?.path ?? rawPath,
      name: data?.name ?? rawPath.split('/').pop() ?? rawPath,
      size,
      htmlUrl: data?.html_url ?? '',
      downloadUrl: data?.download_url ?? '',
      truncated: binary,
      text,
    }
  }
  cacheSet(cacheKey, payload)
  sendJson(response, 200, payload)
}

async function apiIssues(response, url) {
  const auth = requireAuth(await readAuth())
  const owner = asName(url.searchParams.get('owner'), 'owner')
  const repo = asName(url.searchParams.get('repo'), 'repo')
  const state = url.searchParams.get('state') === 'closed' ? 'closed' : 'open'
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  const cacheKey = `issues:${owner.toLowerCase()}/${repo.toLowerCase()}:${state}`
  const cached = cacheGet(cacheKey)
  if (cached) {
    sendJson(response, 200, cached)
    return
  }
  const { data } = await githubRequest(
    auth.token,
    `${base}/issues?state=${state}&sort=updated&direction=desc&per_page=40`,
  )
  const payload = {
    state,
    items: Array.isArray(data) ? data.filter((item) => !item.pull_request).map(summarizeIssue) : [],
  }
  cacheSet(cacheKey, payload)
  sendJson(response, 200, payload)
}

async function apiPulls(response, url) {
  const auth = requireAuth(await readAuth())
  const owner = asName(url.searchParams.get('owner'), 'owner')
  const repo = asName(url.searchParams.get('repo'), 'repo')
  const state = url.searchParams.get('state') === 'closed' ? 'closed' : 'open'
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  const cacheKey = `pulls:${owner.toLowerCase()}/${repo.toLowerCase()}:${state}`
  const cached = cacheGet(cacheKey)
  if (cached) {
    sendJson(response, 200, cached)
    return
  }
  const { data } = await githubRequest(
    auth.token,
    `${base}/pulls?state=${state}&sort=updated&direction=desc&per_page=40`,
  )
  const payload = { state, items: Array.isArray(data) ? data.map(summarizePull) : [] }
  cacheSet(cacheKey, payload)
  sendJson(response, 200, payload)
}

async function apiCommits(response, url) {
  const auth = requireAuth(await readAuth())
  const owner = asName(url.searchParams.get('owner'), 'owner')
  const repo = asName(url.searchParams.get('repo'), 'repo')
  const ref = url.searchParams.get('ref')
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  const query = ref ? `&sha=${encodeURIComponent(ref)}` : ''
  const cacheKey = `commits:${owner.toLowerCase()}/${repo.toLowerCase()}:${ref ?? DEFAULT_BRANCH_REFS}`
  const cached = cacheGet(cacheKey)
  if (cached) {
    sendJson(response, 200, cached)
    return
  }
  const { data } = await githubRequest(auth.token, `${base}/commits?per_page=30${query}`)
  const payload = { items: Array.isArray(data) ? data.map(summarizeCommit) : [] }
  cacheSet(cacheKey, payload)
  sendJson(response, 200, payload)
}

async function apiStar(request, response) {
  const auth = requireAuth(await readAuth())
  const body = await readJsonBody(request)
  const owner = asName(body.owner, 'owner')
  const repo = asName(body.repo, 'repo')
  const star = body.star === true
  await githubRequest(auth.token, `/user/starred/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
    method: star ? 'PUT' : 'DELETE',
    headers: { 'Content-Length': '0' },
  })
  cacheClear('repo:')
  sendJson(response, 200, { starred: star })
}

/** Bounded, loopback-only browser diagnostics; never contains repository data. */
const debugEvents = []

function debugValue(value, depth = 0) {
  if (depth > 3) return '[deep]'
  if (typeof value === 'string') return value.slice(0, 4000)
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => debugValue(item, depth + 1))
  if (value && typeof value === 'object') {
    const result = {}
    for (const [key, item] of Object.entries(value).slice(0, 30)) result[key] = debugValue(item, depth + 1)
    return result
  }
  return String(value)
}

async function apiDebugLog(request, response) {
  const body = await readJsonBody(request)
  debugEvents.push({
    at: Date.now(),
    event: typeof body.event === 'string' ? body.event.slice(0, 200) : 'unknown',
    detail: debugValue(body.detail),
  })
  if (debugEvents.length > 200) debugEvents.shift()
  sendJson(response, 200, { ok: true })
}

function apiDebugEvents(response) {
  sendJson(response, 200, { events: debugEvents })
}

function dispatch(request, response, pathname, url) {
  const method = request.method ?? 'GET'
  if (pathname === '/state' && method === 'GET') return apiState(response)
  if (pathname === '/login' && method === 'POST') return apiLogin(request, response)
  if (pathname === '/logout' && method === 'POST') return apiLogout(response)
  if (pathname === '/device/start' && method === 'POST') return apiDeviceStart(request, response)
  if (pathname === '/device/poll' && method === 'POST') return apiDevicePoll(request, response)
  if (pathname === '/repos' && method === 'GET') return apiRepos(response, url)
  if (pathname === '/repo' && method === 'GET') return apiRepo(response, url)
  if (pathname === '/contents' && method === 'GET') return apiContents(response, url)
  if (pathname === '/issues' && method === 'GET') return apiIssues(response, url)
  if (pathname === '/pulls' && method === 'GET') return apiPulls(response, url)
  if (pathname === '/commits' && method === 'GET') return apiCommits(response, url)
  if (pathname === '/star' && method === 'POST') return apiStar(request, response)
  if (pathname === '/debug/log' && method === 'POST') return apiDebugLog(request, response)
  if (pathname === '/debug/log' && method === 'GET') return apiDebugEvents(response)
  throw new RequestError(404, `Unknown GitHub panel endpoint: ${pathname}`, 'unknown-endpoint')
}

/** Register the panel's same-origin API for the browser half. */
export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    async handler(request, response) {
      try {
        if (!isLoopback(request)) {
          sendJson(response, 403, {
            error: 'The GitHub panel API is available to loopback clients only',
            code: 'local-only',
          })
          return
        }
        const url = new URL(request.url ?? '/', 'http://localhost')
        const pathname = url.pathname.slice(ROUTE_PREFIX.length) || '/'
        await dispatch(request, response, pathname, url)
      } catch (error) {
        const status = error instanceof RequestError ? error.status : 500
        const payload = {
          error: error instanceof Error ? error.message : String(error),
          code: error instanceof RequestError ? error.code : 'internal',
          ...(error instanceof RequestError ? error.extra ?? {} : {}),
        }
        if (!(error instanceof RequestError)) {
          ctx.logger?.warn?.('github-panel: request failed', error)
        }
        if (!response.headersSent) sendJson(response, status, payload)
        else response.end()
      }
    },
  }), 'github-panel: GitHub API routes')

  ctx.logger?.debug?.(`github-panel: credentials persist at ${authFile()}`)
}
