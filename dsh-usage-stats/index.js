/**
 * Host half of the Usage & Resources dashboard.
 *
 * It folds the real, durable Session logs into token/cost statistics and
 * samples host CPU/memory. The browser half only renders the served snapshot.
 *
 * @module @local/dsh-usage-stats
 */

import os from 'node:os'

export const name = 'usage-stats'
export const inject = ['sessionQuery', 'webServer']

const ROUTE_PATH = '/plugin-usage-stats'
// Retained session folds make a rebuild cheap; a short TTL keeps a reopened
// dashboard from showing a snapshot frozen by an earlier visit.
const STATS_TTL_MS = 10_000
const CPU_INTERVAL_MS = 5_000
const CPU_HISTORY_LIMIT = 120

/**
 * Official DeepSeek API prices in CNY per 1M tokens, taken directly from the
 * Chinese price page on 2026-11-03. Peak / off-peak. Unknown models are
 * estimated with the flash table.
 */
const PRICING = {
  'deepseek-flash': {
    cacheHit: [0.04, 0.02],
    cacheMiss: [2.00, 1.00],
    output: [8.00, 4.00],
  },
  'deepseek-v4-pro': {
    cacheHit: [0.30, 0.15],
    cacheMiss: [9.00, 4.50],
    output: [27.00, 13.50],
  },
  'openrouter/free': {
    cacheHit: [0, 0],
    cacheMiss: [0, 0],
    output: [0, 0],
  },
}

/** The Chinese price table states peak hours in Beijing time. */
const PEAK_TIME_ZONE = 'Asia/Shanghai'

const MODEL_ALIASES = new Map([
  ['deepseek-flash', 'deepseek-flash'],
  ['deepseek-v4-flash', 'deepseek-flash'],
  ['deepseek-v4-flash-vision-exp', 'deepseek-flash'],
  ['deepseek-chat', 'deepseek-flash'],
  ['deepseek-v4-pro', 'deepseek-v4-pro'],
  ['deepseek-reasoner', 'deepseek-v4-pro'],
  ['openrouter/free', 'openrouter/free'],
])

const KNOWN_MODELS = new Set(MODEL_ALIASES.keys())

/** Return a non-negative integer from an untrusted usage field. */
function tokenCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0
}

/** Read the last provider usage sample embedded in an assistant stream. */
function streamUsage(stream) {
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (!record || typeof record !== 'object') continue
    if (record.type === 'chunk' && record.chunk?.type === 'usage') return record.chunk.usage
    if (record.type === 'usage' && record.usage) return record.usage
  }
  return undefined
}

/** Flatten a message's visible text, for a title fallback. */
function messageText(message) {
  if (!message || !Array.isArray(message.content)) return ''
  let text = ''
  for (const block of message.content) {
    if (block?.type === 'text' && typeof block.text === 'string') text += block.text
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, 92)
}

/** Price one provider usage sample under the official peak/off-peak table. */
function priceUsage(usage, model, time) {
  const canonical = MODEL_ALIASES.get(model) ?? 'deepseek-flash'
  const table = PRICING[canonical]
  const peak = isPeakHours(time)
  const tier = peak ? 0 : 1
  const cost = (
    usage.inputTokens * table.cacheMiss[tier]
    + usage.cacheReadTokens * table.cacheHit[tier]
    + usage.cacheWriteTokens * table.cacheMiss[tier]
    + usage.outputTokens * table.output[tier]
  ) / 1_000_000
  return { cost, peak, canonical }
}

/**
 * Whether a timestamp falls in DeepSeek's published Beijing-time peak window:
 * weekdays 09:00-12:00 and 14:00-18:00, excluding statutory holidays.
 */
function isPeakHours(time) {
  if (!Number.isFinite(time)) return false
  const date = new Date(time + 8 * 60 * 60 * 1000)
  const weekday = date.getUTCDay()
  if (weekday === 0 || weekday === 6) return false
  const hour = date.getUTCHours()
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)
}

/** Local calendar day key, matching the user's calendar rather than UTC. */
function dayKey(time) {
  const date = new Date(time)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Round a cost enough to preserve sub-cent estimates in the JSON payload. */
function costValue(value) {
  return Math.round(value * 1_000_000) / 1_000_000
}

/** Create a zeroed aggregation bucket. */
function emptyBucket() {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    totalTokens: 0,
    cost: 0,
    steps: 0,
  }
}

/** Add a priced provider sample to a bucket. */
function addUsage(bucket, usage, cost) {
  bucket.inputTokens += usage.inputTokens
  bucket.outputTokens += usage.outputTokens
  bucket.cacheReadTokens += usage.cacheReadTokens
  bucket.cacheWriteTokens += usage.cacheWriteTokens
  bucket.totalTokens += usage.inputTokens + usage.outputTokens
    + usage.cacheReadTokens + usage.cacheWriteTokens
  bucket.cost += cost
}

/** Run a bounded number of asynchronous session reads concurrently. */
async function mapConcurrent(items, limit, operation) {
  const results = new Array(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (true) {
      const index = cursor
      cursor += 1
      if (index >= items.length) return
      results[index] = await operation(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

/** Create mutable per-session fold state, retained in the plugin's cache. */
function createSessionFold(header, inheritedCount) {
  return {
    header,
    nextSeq: inheritedCount,
    title: null,
    fallbackTitle: null,
    updatedAt: Number(header.createdAt) || Date.now(),
    lastProvider: 'unknown',
    lastModel: 'unknown',
    turns: new Set(),
    steps: 0,
    usageByStep: new Map(),
    attemptsByStep: new Map(),
  }
}

/** Record one priced provider sample, replacing the sample for the same attempt. */
function registerFoldUsage(state, key, time, usage, provider, model) {
  const inputTokens = tokenCount(usage.inputTokens)
  const outputTokens = tokenCount(usage.outputTokens)
  const cacheReadTokens = tokenCount(usage.cacheReadTokens)
  const cacheWriteTokens = tokenCount(usage.cacheWriteTokens)
  if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens === 0) return
  state.usageByStep.set(key, {
    time,
    provider,
    model,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
  })
}

/** Fold one durable Session event into the retained incremental state. */
function applyFoldEvent(state, event) {
  const time = Number(event.time) || 0
  if (time > state.updatedAt) state.updatedAt = time
  switch (event.type) {
    case 'session/title': {
      const next = event.data?.title
      if (typeof next === 'string' && next.trim() !== '') state.title = next.trim()
      break
    }
    case 'user/message': {
      if (state.fallbackTitle === null) state.fallbackTitle = messageText(event.data) || null
      break
    }
    case 'turn/start': {
      if (typeof event.data?.turn === 'number') state.turns.add(event.data.turn)
      break
    }
    case 'step/end': {
      state.steps += 1
      break
    }
    case 'request/header': {
      const config = event.data?.header?.config
      if (typeof config?.provider === 'string' && config.provider !== '') state.lastProvider = config.provider
      if (typeof config?.model === 'string' && config.model !== '') state.lastModel = config.model
      break
    }
    case 'llm/retry-started': {
      const { turn, step } = event.data
      const stepKey = `${turn}:${step}`
      state.attemptsByStep.set(stepKey, (state.attemptsByStep.get(stepKey) ?? 0) + 1)
      break
    }
    case 'assistant/attempt': {
      const usage = streamUsage(event.data?.stream)
      if (usage !== undefined) {
        const { turn, step } = event.data
        const stepKey = `${turn}:${step}`
        registerFoldUsage(
          state,
          `${stepKey}:${state.attemptsByStep.get(stepKey) ?? 0}`,
          time,
          usage,
          state.lastProvider,
          state.lastModel,
        )
      }
      break
    }
    case 'assistant/message': {
      const source = event.data?.message?.source
      if (typeof source?.provider === 'string' && source.provider !== '') state.lastProvider = source.provider
      if (typeof source?.model === 'string' && source.model !== '') state.lastModel = source.model
      const usage = event.data?.usage ?? streamUsage(event.data?.stream)
      const { turn, step } = event.data
      const stepKey = `${turn}:${step}`
      const key = `${stepKey}:${state.attemptsByStep.get(stepKey) ?? 0}`
      if (usage !== undefined) {
        registerFoldUsage(
          state,
          key,
          time,
          usage,
          state.lastProvider,
          state.lastModel,
        )
      } else {
        const previous = state.usageByStep.get(key)
        if (previous !== undefined) {
          state.usageByStep.set(key, {
            ...previous,
            provider: source?.provider ?? previous.provider,
            model: source?.model ?? previous.model,
          })
        }
      }
      break
    }
    default:
      break
  }
}

/** Apply only events at or beyond the fold's consumed sequence. */
function foldEvents(state, events) {
  for (const event of events) {
    if (!event) continue
    const seq = Number(event.seq)
    if (!Number.isFinite(seq) || seq < state.nextSeq) continue
    applyFoldEvent(state, event)
    state.nextSeq = seq + 1
  }
}

/** Apply the live in-memory Session's new events without re-reading persistence. */
function foldLiveEvents(state, live) {
  const target = Number(live.seq) || 0
  while (state.nextSeq < target) {
    const event = live.eventAt(state.nextSeq)
    if (!event) break
    applyFoldEvent(state, event)
    state.nextSeq += 1
  }
}

/** Turn retained fold state into the compact row and aggregates served to the UI. */
function finalizeSession(record, state) {
  const header = state.header
  const totals = emptyBucket()
  const days = new Map()
  const modelTotals = new Map()
  for (const sample of state.usageByStep.values()) {
    const priced = priceUsage(sample, sample.model, sample.time)
    addUsage(totals, sample, priced.cost)
    const key = dayKey(sample.time)
    let day = days.get(key)
    if (day === undefined) {
      day = emptyBucket()
      days.set(key, day)
    }
    addUsage(day, sample, priced.cost)
    const modelKey = `${sample.provider}::${sample.model}`
    let model = modelTotals.get(modelKey)
    if (model === undefined) {
      model = { provider: sample.provider, model: sample.model, tokens: 0, cost: 0, samples: 0 }
      modelTotals.set(modelKey, model)
    }
    model.tokens += sample.inputTokens + sample.outputTokens
      + sample.cacheReadTokens + sample.cacheWriteTokens
    model.cost += priced.cost
    model.samples += 1
  }

  const models = [...modelTotals.values()]
    .sort((left, right) => right.tokens - left.tokens)
    .map((model) => ({
      provider: model.provider,
      model: model.model,
      tokens: model.tokens,
      cost: costValue(model.cost),
      usageSamples: model.samples,
    }))

  const peakSamples = state.usageByStep.size > 0
    ? [...state.usageByStep.values()].filter((sample) => isPeakHours(sample.time)).length
    : 0

  return {
    id: String(header.id),
    title: state.title ?? state.fallbackTitle,
    createdAt: Number(header.createdAt) || 0,
    updatedAt: state.updatedAt,
    cwd: typeof header.cwd === 'string' ? header.cwd : null,
    isSubagent: header.origin === 'subagent',
    parentSessionId: typeof header.parentSession === 'string' ? header.parentSession : null,
    live: record.live === true,
    persisted: record.persisted === true,
    inputTokens: totals.inputTokens,
    outputTokens: totals.outputTokens,
    cacheReadTokens: totals.cacheReadTokens,
    cacheWriteTokens: totals.cacheWriteTokens,
    totalTokens: totals.totalTokens,
    cost: costValue(totals.cost),
    turns: state.turns.size,
    steps: state.steps,
    usageSamples: state.usageByStep.size,
    peakSamples,
    models,
    topModel: models[0]?.model ?? null,
    topProvider: models[0]?.provider ?? null,
    days: [...days.entries()].map(([day, bucket]) => ({
      day,
      totalTokens: bucket.totalTokens,
      inputTokens: bucket.inputTokens,
      outputTokens: bucket.outputTokens,
      cacheReadTokens: bucket.cacheReadTokens,
      cacheWriteTokens: bucket.cacheWriteTokens,
      cost: costValue(bucket.cost),
    })),
  }
}

/**
 * Fold one Session using retained state. Persisted sessions are served from
 * cache; a live Session contributes only its new in-memory events. A missing
 * cache entry falls back to one cold read of the persisted log.
 */
async function foldSessionCached(sessionQuery, sessionsService, record, cache, counters) {
  const id = String(record.header.id)
  const createdAt = Number(record.header.createdAt) || 0
  const entry = cache.get(id)
  const live = sessionsService?.get?.(record.header.id)

  if (live !== undefined && live !== null) {
    let state = entry?.state
    const target = Number(live.seq) || 0
    const inherited = Number(live.inheritedEventCount) || 0
    const stale = state !== undefined && state !== null && (
      state.header.id !== record.header.id
      || state.nextSeq < inherited
      || state.nextSeq > target
    )
    if (state === undefined || state === null || stale) {
      // A compact persisted entry has no fold state, and a stale fold cannot
      // be trusted after a resume. Rebuild the historical part from the
      // durable log once, then layer the in-memory tail on top; folding only
      // the tail would drop everything the Session already had.
      try {
        const snapshot = await sessionQuery.readSession(record.header.id)
        const baseInherited = Number(snapshot.inheritedEventCount) || 0
        state = createSessionFold(snapshot.session, baseInherited)
        foldEvents(state, snapshot.events)
      } catch {
        state = createSessionFold(live.header ?? record.header, inherited)
      }
    }
    foldLiveEvents(state, live)
    const result = finalizeSession({ ...record, live: true }, state)
    cache.set(id, {
      headerCreatedAt: createdAt,
      state,
      result,
      wasLive: true,
      failed: false,
    })
    counters.liveFolded += 1
    return result
  }

  if (entry !== undefined
    && entry.wasLive === false
    && entry.result !== undefined
    && record.live !== true) {
    counters.reused += 1
    return entry.result
  }

  try {
    const snapshot = await sessionQuery.readSession(record.header.id)
    const header = snapshot.session
    const inherited = Number(snapshot.inheritedEventCount) || 0
    const maxSeq = snapshot.events.reduce(
      (maximum, event) => Math.max(maximum, Number(event.seq) || -1),
      -1,
    )
    let state = entry?.state
    if (state === undefined
      || state === null
      || state.header.id !== header.id
      || state.nextSeq < inherited
      || state.nextSeq > maxSeq + 1) {
      state = createSessionFold(header, inherited)
    }
    foldEvents(state, snapshot.events)
    const result = finalizeSession(record, state)
    cache.set(id, {
      headerCreatedAt: Number(header.createdAt) || 0,
      // Keep the fold so a later resume can append its in-memory events
      // without replaying the persisted log from scratch.
      state,
      result,
      wasLive: record.live === true,
      failed: false,
    })
    counters.coldRead += 1
    return result
  } catch (error) {
    const result = unreadableSession(record, error)
    cache.set(id, {
      headerCreatedAt: createdAt,
      state: null,
      result,
      wasLive: record.live === true,
      failed: true,
    })
    counters.unreadable += 1
    return result
  }
}

/** Normalize one Platform wallet for the browser without losing precision. */
function walletView(wallet) {
  if (wallet === null || typeof wallet !== 'object') return null
  if (wallet.currency !== 'CNY' && wallet.currency !== 'USD') return null
  const balance = typeof wallet.balance === 'string'
    ? wallet.balance
    : typeof wallet.balance === 'number' ? String(wallet.balance) : ''
  if (balance === '') return null
  return { currency: wallet.currency, balance }
}

/** Read the balance exposed by the official API key wallet endpoint. */
async function readApiKeyBalance(credentials) {
  if (credentials === undefined || credentials === null || typeof credentials.resolve !== 'function') {
    return { status: 'unavailable' }
  }
  let resolved
  try {
    resolved = await credentials.resolve('DEEPSEEK_API_KEY')
  } catch (error) {
    return { status: 'failed', message: error instanceof Error ? error.message.slice(0, 160) : '' }
  }
  if (resolved === undefined || resolved.value === '') return { status: 'unavailable' }
  try {
    const response = await fetch('https://api.deepseek.com/user/balance', {
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer ' + resolved.value,
      },
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) {
      return { status: 'failed', message: 'balance API HTTP ' + response.status }
    }
    const payload = await response.json()
    const infos = Array.isArray(payload?.balance_infos) ? payload.balance_infos : []
    const wallets = infos.map((info) => walletView({
      currency: info?.currency,
      balance: info?.total_balance,
    })).filter((wallet) => wallet !== null)
    const bonusWallets = infos.map((info) => walletView({
      currency: info?.currency,
      balance: info?.granted_balance,
    })).filter((wallet) => wallet !== null)
    return {
      status: 'ready',
      source: 'api-key',
      fetchedAt: Date.now(),
      wallets,
      bonusWallets,
    }
  } catch (error) {
    return {
      status: 'failed',
      message: error instanceof Error ? error.message.slice(0, 160) : String(error).slice(0, 160),
    }
  }
}

/** Read a wallet balance from OAuth first, then from the configured API key. */
async function readAccount(account, credentials) {
  let oauthStatus = 'unavailable'
  let oauthFailure = null
  if (account !== undefined && account !== null) {
    try {
      const state = await account.getState()
      oauthStatus = state?.status ?? 'unavailable'
      if (state?.status === 'credential-stored') {
        const balance = await account.getBalance({
          version: '1.0.0',
          locale: Intl.DateTimeFormat().resolvedOptions().locale || 'zh-CN',
          timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
        })
        if (balance === null) {
          oauthStatus = 'signed-out'
        } else if (balance.status === 'ready') {
          return {
            status: 'ready',
            source: 'oauth',
            fetchedAt: Date.now(),
            wallets: (Array.isArray(balance.value) ? balance.value : [])
              .map(walletView).filter((wallet) => wallet !== null),
            bonusWallets: (Array.isArray(balance.bonusWallets) ? balance.bonusWallets : [])
              .map(walletView).filter((wallet) => wallet !== null),
          }
        } else {
          oauthStatus = 'failed'
          oauthFailure = 'OAuth balance query failed'
        }
      }
    } catch (error) {
      oauthStatus = 'failed'
      oauthFailure = error instanceof Error ? error.message.slice(0, 160) : String(error).slice(0, 160)
    }
  }

  const apiKey = await readApiKeyBalance(credentials)
  if (apiKey.status === 'ready') return apiKey
  if (oauthStatus === 'failed' || apiKey.status === 'failed') {
    return {
      status: 'failed',
      message: oauthFailure || apiKey.message || '',
    }
  }
  if (oauthStatus === 'credential-stored') return { status: 'signed-out' }
  return { status: oauthStatus === 'signed-out' ? 'signed-out' : 'unavailable' }
}

/** Build a zero-usage row for a Session whose log cannot be replayed. */
function unreadableSession(record, error) {
  const header = record.header
  const createdAt = Number(header.createdAt) || 0
  const message = error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200)
  return {
    id: String(header.id),
    title: null,
    createdAt,
    updatedAt: createdAt,
    cwd: typeof header.cwd === 'string' ? header.cwd : null,
    isSubagent: header.origin === 'subagent',
    parentSessionId: typeof header.parentSession === 'string' ? header.parentSession : null,
    live: record.live === true,
    persisted: record.persisted === true,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    totalTokens: 0,
    cost: 0,
    turns: 0,
    steps: 0,
    usageSamples: 0,
    peakSamples: 0,
    models: [],
    topModel: null,
    topProvider: null,
    days: [],
    unreadable: true,
    warning: message,
  }
}

/** Whether one record currently has a live in-memory Session behind it. */
function isLiveSession(record, sessionsService) {
  if (record.live === true) return true
  try {
    const live = sessionsService?.get?.(record.header.id)
    return live !== undefined && live !== null
  } catch {
    return false
  }
}

/** Build the complete dashboard snapshot from the durable Session corpus. */
async function buildStats(
  sessionQuery,
  sessionsService,
  accountLoader,
  sessionCache,
  fresh = false,
  dirtySessions = null,
) {
  const startedAt = Date.now()
  const generatedAt = startedAt
  let records = []
  let listingError = null
  try {
    records = await sessionQuery.listSessions()
  } catch (error) {
    listingError = error
  }

  // Events that committed before this listing are covered by this build. New
  // events keep arriving in the Set and trigger a later reconciliation.
  let settledDirty = null
  if (listingError === null && dirtySessions !== null) {
    settledDirty = new Set(dirtySessions)
    dirtySessions.clear()
  }

  if (listingError === null && (fresh || (settledDirty !== null && settledDirty.size > 0))) {
    // A user-requested refresh means "read the logs again", not "reuse the
    // snapshot from the last visit". Keep active folds (their in-memory tail
    // is authoritative) and drop settled ones so new events are visible.
    const activeIds = new Set(
      records
        .filter((record) => isLiveSession(record, sessionsService))
        .map((record) => String(record.header.id)),
    )
    if (fresh) {
      for (const id of sessionCache.keys()) {
        if (!activeIds.has(id)) sessionCache.delete(id)
      }
    } else {
      for (const id of settledDirty) {
        if (!activeIds.has(id)) sessionCache.delete(id)
      }
    }
  }

  const counters = { reused: 0, liveFolded: 0, coldRead: 0, unreadable: 0 }
  const accountPromise = accountLoader()
  const foldResults = await mapConcurrent(records, 5, async (record) => {
    try {
      return await foldSessionCached(sessionQuery, sessionsService, record, sessionCache, counters)
    } catch (error) {
      return unreadableSession(record, error)
    }
  })
  const sessions = foldResults
  const accountResult = await accountPromise

  const knownIds = new Set(records.map((record) => String(record.header.id)))
  for (const id of sessionCache.keys()) {
    if (!knownIds.has(id)) sessionCache.delete(id)
  }

  const warnings = sessions
    .filter((session) => session.unreadable === true)
    .map((session) => ({ sessionId: session.id, message: session.warning }))

  sessions.sort((left, right) => right.updatedAt - left.updatedAt)

  const summary = emptyBucket()
  const days = new Map()
  const models = new Map()
  let rootSessions = 0
  let subagentSessions = 0
  let liveSessions = 0
  let usageSamples = 0
  let peakSamples = 0

  for (const session of sessions) {
    if (session.isSubagent) subagentSessions += 1
    else rootSessions += 1
    if (session.live) liveSessions += 1
    summary.inputTokens += session.inputTokens
    summary.outputTokens += session.outputTokens
    summary.cacheReadTokens += session.cacheReadTokens
    summary.cacheWriteTokens += session.cacheWriteTokens
    summary.totalTokens += session.totalTokens
    summary.cost += session.cost
    summary.steps += session.steps
    usageSamples += session.usageSamples
    peakSamples += session.peakSamples
    for (const point of session.days) {
      let day = days.get(point.day)
      if (day === undefined) {
        day = emptyBucket()
        days.set(point.day, day)
      }
      day.inputTokens += point.inputTokens
      day.outputTokens += point.outputTokens
      day.cacheReadTokens += point.cacheReadTokens
      day.cacheWriteTokens += point.cacheWriteTokens
      day.totalTokens += point.totalTokens
      day.cost += point.cost
    }
    for (const model of session.models) {
      const key = `${model.provider}::${model.model}`
      let aggregate = models.get(key)
      if (aggregate === undefined) {
        aggregate = { provider: model.provider, model: model.model, tokens: 0, cost: 0, sessions: 0 }
        models.set(key, aggregate)
      }
      aggregate.tokens += model.tokens
      aggregate.cost += model.cost
      aggregate.sessions += 1
    }
  }

  const now = generatedAt
  const today = dayKey(now)
  const month = today.slice(0, 7)
  let todayTokens = 0
  let todayCost = 0
  let monthTokens = 0
  let monthCost = 0
  for (const [day, bucket] of days) {
    if (day === today) {
      todayTokens += bucket.totalTokens
      todayCost += bucket.cost
    }
    if (day.startsWith(month)) {
      monthTokens += bucket.totalTokens
      monthCost += bucket.cost
    }
  }

  const unknownPricing = [...models.values()]
    .map((model) => model.model)
    .filter((model) => !KNOWN_MODELS.has(model))

  return {
    generatedAt,
    source: 'session-log',
    account: accountResult,
    summary: {
      ...summary,
      cost: costValue(summary.cost),
      sessionCount: sessions.length,
      rootSessionCount: rootSessions,
      subagentSessionCount: subagentSessions,
      liveSessionCount: liveSessions,
      usageSamples,
      peakSamples,
      todayTokens,
      todayCost: costValue(todayCost),
      monthTokens,
      monthCost: costValue(monthCost),
    },
    timeline: [...days.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([day, bucket]) => ({
        day,
        inputTokens: bucket.inputTokens,
        outputTokens: bucket.outputTokens,
        cacheReadTokens: bucket.cacheReadTokens,
        cacheWriteTokens: bucket.cacheWriteTokens,
        totalTokens: bucket.totalTokens,
        cost: costValue(bucket.cost),
      })),
    models: [...models.values()]
      .sort((left, right) => right.tokens - left.tokens)
      .map((model) => ({ ...model, cost: costValue(model.cost) })),
    sessions,
    warnings,
    cache: {
      entries: sessionCache.size,
      reused: counters.reused,
      liveFolded: counters.liveFolded,
      coldRead: counters.coldRead,
      unreadable: counters.unreadable,
      buildMs: Date.now() - startedAt,
    },
    pricing: {
      currency: 'CNY',
      table: 'DeepSeek official CNY price table, checked 2026-11-03',
      peakWindowsLocal: ['09:00-12:00', '14:00-18:00'],
      peakTimeZone: PEAK_TIME_ZONE,
      unknownPricingModels: unknownPricing,
      holidayCalendarApplied: false,
    },
    error: listingError === null ? null : (listingError instanceof Error ? listingError.message : String(listingError)),
  }
}

/** Loopback-only response gate for a local-only stats endpoint. */
function isLoopback(request) {
  const address = request.socket?.remoteAddress
  return address === undefined || address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/** Write one JSON response with no-store caching. */
function sendJson(response, status, value) {
  const body = JSON.stringify(value)
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.end(body)
}

/** Sample total CPU ticks across all cores. */
function cpuTicks() {
  let idle = 0
  let total = 0
  for (const cpu of os.cpus()) {
    const times = cpu.times
    idle += times.idle
    total += times.user + times.nice + times.sys + times.idle + times.irq
  }
  return { idle, total }
}

/** Format a percentage with one decimal place. */
function percent(value) {
  return Math.round(Math.max(0, Math.min(100, value)) * 10) / 10
}

/**
 * Create the CPU/memory sampler. A baseline is taken at activation; each later
 * sample turns tick deltas into a utilization percentage and keeps a rolling
 * 10-minute history for the sparkline.
 */
function createResourceMonitor() {
  const cores = Math.max(1, os.cpus().length)
  const cpuModel = (os.cpus()[0]?.model ?? 'Unknown CPU').trim()
  let previousTicks = cpuTicks()
  let previousProcess = process.cpuUsage()
  let previousHr = process.hrtime.bigint()
  let latest = null
  let lastSampleAt = 0
  const history = []

  function sample(force = false) {
    const now = Date.now()
    if (!force && now - lastSampleAt < 1_000) return latest
    const ticks = cpuTicks()
    const processNow = process.cpuUsage()
    const hrNow = process.hrtime.bigint()
    const totalDelta = ticks.total - previousTicks.total
    const idleDelta = ticks.idle - previousTicks.idle
    const elapsedMs = Number(hrNow - previousHr) / 1e6
    const processDelta = (processNow.user + processNow.system)
      - (previousProcess.user + previousProcess.system)
    const utilization = totalDelta > 0 ? percent(100 * (1 - idleDelta / totalDelta)) : null
    const processCpu = elapsedMs > 0 && cores > 0
      ? percent((processDelta / 1_000) / (elapsedMs * cores) * 100)
      : null
    const memory = process.memoryUsage()
    const totalMemory = os.totalmem()
    const freeMemory = os.freemem()
    latest = {
      sampledAt: now,
      utilization,
      processCpu,
      history: history.slice(),
      cores,
      model: cpuModel,
      load: os.loadavg().map((value) => Math.round(value * 100) / 100),
      hostname: os.hostname(),
      platform: os.platform(),
      systemUptime: os.uptime(),
      processUptime: process.uptime(),
      memory: {
        total: totalMemory,
        free: freeMemory,
        usedPct: percent((totalMemory - freeMemory) / totalMemory * 100),
        rss: memory.rss,
        heapUsed: memory.heapUsed,
      },
    }
    if (utilization !== null) {
      history.push({ t: now, u: utilization })
      if (history.length > CPU_HISTORY_LIMIT) history.splice(0, history.length - CPU_HISTORY_LIMIT)
      latest.history = history.slice()
    }
    previousTicks = ticks
    previousProcess = processNow
    previousHr = hrNow
    lastSampleAt = now
    return latest
  }

  return {
    sample,
    snapshot() {
      if (latest === null) {
        return {
          sampledAt: null,
          utilization: null,
          processCpu: null,
          history: [],
          cores,
          model: cpuModel,
          load: os.loadavg().map((value) => Math.round(value * 100) / 100),
          hostname: os.hostname(),
          platform: os.platform(),
          systemUptime: os.uptime(),
          processUptime: process.uptime(),
          memory: {
            total: os.totalmem(),
            free: os.freemem(),
            usedPct: percent((os.totalmem() - os.freemem()) / os.totalmem() * 100),
            rss: process.memoryUsage().rss,
            heapUsed: process.memoryUsage().heapUsed,
          },
        }
      }
      return latest
    },
  }
}

/**
 * Register the local stats route and resource sampler.
 *
 * @param ctx - Host plugin context with Session query and Web server services.
 */
export function apply(ctx) {
  let statsCache = null
  let statsCachedAt = 0
  let statsTask = null
  let statsTaskForce = false
  let accountCache = null
  let accountCachedAt = 0
  let accountTask = null
  const sessionCache = new Map()
  const dirtySessions = new Set()
  const monitor = createResourceMonitor()

  // The append feed is the cheap change signal between dashboard builds. A
  // Session that runs and finishes between two visits still leaves its id
  // here, so the next build cold-reads its final log instead of trusting a
  // fold that predates the whole turn.
  ctx.effect(() => ctx.on('session/event', (session) => {
    const id = session?.id
    if (id !== undefined && id !== null) dirtySessions.add(String(id))
  }), 'usage-stats: session event tracking')

  const loadAccount = () => {
    const now = Date.now()
    if (accountCache !== null && now - accountCachedAt < 300_000) {
      return Promise.resolve(accountCache)
    }
    if (accountTask === null) {
      accountTask = readAccount(ctx.get('deepseekAccount'), ctx.get('credentials'))
        .then((result) => {
          if (result.status !== 'failed' || accountCache === null) {
            accountCache = result
          }
          accountCachedAt = Date.now()
          return accountCache
        })
        .catch(() => accountCache)
        .finally(() => {
          accountTask = null
        })
    }
    // Serve a known balance immediately while a stale value refreshes in the
    // background, so an external wallet request never delays the dashboard.
    return accountCache !== null ? Promise.resolve(accountCache) : accountTask
  }

  const collect = async (force) => {
    if (!force
      && dirtySessions.size === 0
      && statsCache !== null
      && Date.now() - statsCachedAt < STATS_TTL_MS) {
      return statsCache
    }
    if (statsTask !== null) {
      if (!force) return statsTask
      // A manual refresh that lands while an automatic build is running must
      // not be satisfied by that older snapshot; wait it out, then rebuild.
      const running = statsTask
      const runningForce = statsTaskForce
      const result = await running.catch(() => null)
      if (runningForce && result !== null) return result
      if (statsTask !== null) return statsTask
    }
    const task = buildStats(
      ctx.sessionQuery,
      ctx.get('sessions'),
      loadAccount,
      sessionCache,
      force,
      dirtySessions,
    )
      .then((result) => {
        statsCache = result
        statsCachedAt = Date.now()
        return result
      })
      .finally(() => {
        if (statsTask === task) {
          statsTask = null
          statsTaskForce = false
        }
      })
    statsTask = task
    statsTaskForce = force
    return task
  }

  ctx.effect(() => {
    const timer = setInterval(() => monitor.sample(), CPU_INTERVAL_MS)
    timer.unref?.()
    return () => clearInterval(timer)
  }, 'usage-stats: cpu sampler')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE_PATH,
    async handler(request, response) {
      try {
        if (!isLoopback(request)) {
          sendJson(response, 403, { error: 'loopback access only' })
          return
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          response.setHeader('Allow', 'GET, HEAD')
          sendJson(response, 405, { error: 'method not allowed' })
          return
        }
        monitor.sample()
        const url = new URL(request.url ?? ROUTE_PATH, 'http://localhost')
        if (url.searchParams.get('scope') === 'cpu') {
          sendJson(response, 200, {
            cpu: monitor.snapshot(),
            generatedAt: Date.now(),
          })
          return
        }
        const stats = await collect(url.searchParams.get('refresh') === '1')
        sendJson(response, 200, {
          stats,
          cpu: monitor.snapshot(),
          generatedAt: Date.now(),
        })
      } catch (error) {
        sendJson(response, 500, {
          error: error instanceof Error ? error.message : String(error),
        })
      }
    },
  }), 'usage-stats: route')

  monitor.sample(true)
}
