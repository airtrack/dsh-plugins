/**
 * Read-only Git query operations for the Git Graph panel:
 * repository status, refs/remotes/stashes, commit graph log, commit details,
 * two-commit comparison, unified/structured file diffs, and annotated tag info.
 *
 * @module @local/dsh-git-graph/lib/queries
 */

import fsp from 'node:fs/promises'
import path from 'node:path'
import {
  ApiError,
  clampInt,
  findGitDir,
  isPathInside,
  requireHash,
  requireRef,
  requireRepoRelativePath,
  runGit,
} from './git.js'

const RECORD_SEP = '\x1e'
const FIELD_SEP = '\x1f'
const DEFAULT_MAX_DIFF_BYTES = 256 * 1024
const FULL_MAX_DIFF_BYTES = 2 * 1024 * 1024
const FULL_CONTEXT_MAX_DIFF_BYTES = 8 * 1024 * 1024
const FULL_CONTEXT_LINES = 999_999

/**
 * Detect whether a multi-step Git operation (merge, rebase, cherry-pick, etc.)
 * is currently in progress in `repoPath`.
 * @param {string} repoPath
 * @param {number} [timeoutMs]
 * @returns {Promise<string | null>}
 */
async function detectGitOperation(repoPath, timeoutMs) {
  const gitDir = await findGitDir(repoPath, timeoutMs)
  if (gitDir === null) return null
  const checks = [
    ['rebase-merge', 'rebasing'],
    ['rebase-apply', 'rebasing'],
    ['MERGE_HEAD', 'merging'],
    ['CHERRY_PICK_HEAD', 'cherry-picking'],
    ['REVERT_HEAD', 'reverting'],
    ['BISECT_LOG', 'bisecting'],
  ]
  for (const [entry, label] of checks) {
    try {
      await fsp.access(path.join(gitDir, entry))
      return label
    } catch {
      // absent
    }
  }
  return null
}

/**
 * Parse `git status --porcelain=v2 --branch -z -uall` output into structured
 * branch metadata and staged / unstaged / untracked / conflict file lists.
 * @param {string} raw
 */
export function parsePorcelainV2(raw) {
  let headOid = null
  let headBranch = null
  let detached = false
  let unborn = false
  let upstream = null
  let ahead = 0
  let behind = 0
  const staged = []
  const unstaged = []
  const untracked = []
  const conflicts = []

  const tokens = raw.split('\0')
  let i = 0
  while (i < tokens.length) {
    const token = tokens[i]
    i += 1
    if (token === '') continue

    if (token.startsWith('# ')) {
      if (token.startsWith('# branch.oid ')) {
        const oid = token.slice('# branch.oid '.length)
        if (oid === '(initial)') {
          unborn = true
          headOid = null
        } else {
          headOid = oid
        }
      } else if (token.startsWith('# branch.head ')) {
        const head = token.slice('# branch.head '.length)
        if (head === '(detached)') {
          detached = true
          headBranch = null
        } else {
          headBranch = head
        }
      } else if (token.startsWith('# branch.upstream ')) {
        upstream = token.slice('# branch.upstream '.length)
      } else if (token.startsWith('# branch.ab ')) {
        const match = /\+(\d+)\s+-(\d+)/.exec(token.slice('# branch.ab '.length))
        if (match) {
          ahead = Number.parseInt(match[1], 10)
          behind = Number.parseInt(match[2], 10)
        }
      }
      continue
    }

    const type = token[0]
    if (type === '?') {
      const filePath = token.slice(2)
      untracked.push({ path: filePath, status: '?', code: '??' })
    } else if (type === '1') {
      // 1 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <path>
      const parts = token.split(' ')
      const xy = parts[1] ?? '..'
      const filePath = parts.slice(8).join(' ')
      const x = xy[0]
      const y = xy[1]
      if (x && x !== '.') staged.push({ path: filePath, status: x, code: xy })
      if (y && y !== '.') unstaged.push({ path: filePath, status: y, code: xy })
    } else if (type === '2') {
      // 2 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <X><score> <path>\0<origPath>
      const parts = token.split(' ')
      const xy = parts[1] ?? '..'
      const filePath = parts.slice(9).join(' ')
      const origPath = tokens[i] ?? ''
      i += 1
      const x = xy[0]
      const y = xy[1]
      if (x && x !== '.') staged.push({ path: filePath, oldPath: origPath, status: x, code: xy })
      if (y && y !== '.') unstaged.push({ path: filePath, oldPath: origPath, status: y, code: xy })
    } else if (type === 'u') {
      // u <XY> <sub> <m1> <m2> <m3> <mW> <h1> <h2> <h3> <path>
      const parts = token.split(' ')
      const xy = parts[1] ?? 'UU'
      const filePath = parts.slice(10).join(' ')
      conflicts.push({ path: filePath, status: 'U', code: xy })
    }
  }

  return {
    headOid,
    headBranch,
    detached,
    unborn,
    upstream,
    ahead,
    behind,
    staged,
    unstaged,
    untracked,
    conflicts,
    totalChanges: staged.length + unstaged.length + untracked.length + conflicts.length,
  }
}

/**
 * Read current repository status and in-progress operation.
 * @param {string} repoPath
 * @param {number} [timeoutMs]
 */
export async function getRepoStatus(repoPath, timeoutMs) {
  const [statusRes, operation] = await Promise.all([
    runGit(['status', '--porcelain=v2', '--branch', '-z', '-uall'], {
      cwd: repoPath,
      timeoutMs,
      allowFailure: true,
    }),
    detectGitOperation(repoPath, timeoutMs),
  ])
  if (statusRes.code !== 0) {
    throw new ApiError(400, statusRes.stderr.trim() || 'Failed to read git status', 'git-status-failed')
  }
  const parsed = parsePorcelainV2(statusRes.stdout)
  return { ...parsed, operation }
}

/**
 * Read all local branches, remote branches, tags, remotes, and stashes.
 * @param {string} repoPath
 * @param {number} [timeoutMs]
 */
export async function getRefsAndRemotes(repoPath, timeoutMs) {
  const refFormat = [
    '%(refname)',
    '%(objectname)',
    '%(*objectname)',
    '%(refname:short)',
    '%(HEAD)',
    '%(upstream:short)',
    '%(objecttype)',
    '%(subject)',
  ].join(FIELD_SEP) + RECORD_SEP

  const [refsRes, remotesRes, stashesRes] = await Promise.all([
    runGit(['for-each-ref', '--sort=-committerdate', `--format=${refFormat}`], {
      cwd: repoPath,
      timeoutMs,
      allowFailure: true,
    }),
    runGit(['remote', '-v'], {
      cwd: repoPath,
      timeoutMs,
      allowFailure: true,
    }),
    runGit(
      ['stash', 'list', `--format=${RECORD_SEP}%H${FIELD_SEP}%P${FIELD_SEP}%gd${FIELD_SEP}%gs${FIELD_SEP}%at${FIELD_SEP}%an${FIELD_SEP}%ae`],
      { cwd: repoPath, timeoutMs, allowFailure: true },
    ),
  ])

  const localBranches = []
  const remoteBranches = []
  const tags = []

  if (refsRes.code === 0 && refsRes.stdout !== '') {
    for (const rawRecord of refsRes.stdout.split(RECORD_SEP)) {
      const record = rawRecord.replace(/^\r?\n/, '')
      if (record === '') continue
      const [refname, objectname, peeled, shortName, headMark, upstream, objectType, subject] = record.split(FIELD_SEP)
      if (!refname || !objectname) continue
      if (refname.startsWith('refs/heads/')) {
        const name = refname.slice('refs/heads/'.length)
        localBranches.push({
          name,
          hash: objectname,
          current: headMark === '*',
          upstream: upstream || null,
        })
      } else if (refname.startsWith('refs/remotes/')) {
        const full = refname.slice('refs/remotes/'.length)
        // Skip symbolic HEAD pointers like origin/HEAD
        if (full.endsWith('/HEAD')) continue
        const slash = full.indexOf('/')
        const remote = slash > 0 ? full.slice(0, slash) : ''
        const branchName = slash > 0 ? full.slice(slash + 1) : full
        remoteBranches.push({
          name: full,
          remote,
          branchName,
          hash: objectname,
        })
      } else if (refname.startsWith('refs/tags/')) {
        const name = refname.slice('refs/tags/'.length)
        tags.push({
          name,
          hash: peeled || objectname,
          tagObjectHash: objectname,
          annotated: objectType === 'tag',
          subject: subject || '',
        })
      }
    }
  }

  const remoteMap = new Map()
  if (remotesRes.code === 0 && remotesRes.stdout !== '') {
    for (const line of remotesRes.stdout.split(/\r?\n/)) {
      const match = /^(\S+)\t(.+?)\s+\((fetch|push)\)$/.exec(line)
      if (!match) continue
      const [, name, url, kind] = match
      const entry = remoteMap.get(name) ?? { name, fetchUrl: '', pushUrl: '' }
      if (kind === 'fetch') entry.fetchUrl = url
      if (kind === 'push') entry.pushUrl = url
      remoteMap.set(name, entry)
    }
  }

  const stashes = []
  if (stashesRes.code === 0 && stashesRes.stdout !== '') {
    for (const rawRecord of stashesRes.stdout.split(RECORD_SEP)) {
      const record = rawRecord.trim()
      if (record === '') continue
      const [hash, parentsRaw, selector, message, tsRaw, author, email] = record.split(FIELD_SEP)
      if (!hash || !selector) continue
      const parents = (parentsRaw || '').trim().split(/\s+/).filter(Boolean)
      stashes.push({
        hash,
        baseHash: parents[0] ?? null,
        selector,
        message: message || selector,
        timestamp: Number.parseInt(tsRaw, 10) || 0,
        author: author || '',
        email: email || '',
      })
    }
  }

  return {
    localBranches,
    remoteBranches,
    tags,
    remotes: [...remoteMap.values()],
    stashes,
  }
}

/**
 * Parse `git log` output emitted with RECORD_SEP / FIELD_SEP markers.
 * @param {string} raw
 */
export function parseGitLog(raw) {
  const commits = []
  if (!raw) return commits
  for (const chunk of raw.split(RECORD_SEP)) {
    if (chunk === '') continue
    const clean = chunk.replace(/^\r?\n/, '').replace(/\r?\n$/, '')
    if (clean === '') continue
    const parts = clean.split(FIELD_SEP)
    if (parts.length < 9) continue
    const [hash, parentsRaw, author, authorEmail, authorTs, committer, committerEmail, committerTs, ...subjectParts] = parts
    commits.push({
      hash,
      shortHash: hash.slice(0, 7),
      parents: parentsRaw ? parentsRaw.trim().split(/\s+/).filter(Boolean) : [],
      author,
      authorEmail,
      authorDate: Number.parseInt(authorTs, 10) || 0,
      committer,
      committerEmail,
      date: Number.parseInt(committerTs, 10) || Number.parseInt(authorTs, 10) || 0,
      subject: subjectParts.join(FIELD_SEP),
      isStash: false,
    })
  }
  return commits
}

/**
 * Build the complete Git Graph snapshot for a repository.
 * @param {string} repoPath
 * @param {object} [options]
 */
export async function getGraph(repoPath, options = {}) {
  const timeoutMs = options.timeoutMs
  const limit = clampInt(options.limit, 200, 1, 2000)
  const skip = clampInt(options.skip, 0, 0, 100_000)
  const showRemoteBranches = options.showRemoteBranches !== false
  const showTags = options.showTags !== false
  const showStashes = options.showStashes !== false
  const order = options.order === 'topo' || options.order === 'author-date' ? options.order : 'date'
  const selectedBranches = Array.isArray(options.branches)
    ? options.branches.filter(b => typeof b === 'string' && b.trim() !== '').map(b => requireRef(b, 'branch'))
    : []

  const [status, refsData] = await Promise.all([
    getRepoStatus(repoPath, timeoutMs),
    getRefsAndRemotes(repoPath, timeoutMs),
  ])

  let commits = []
  let hasMore = false

  if (!status.unborn) {
    const logArgs = ['log']
    if (order === 'topo') logArgs.push('--topo-order')
    else if (order === 'author-date') logArgs.push('--author-date-order')
    else logArgs.push('--date-order')

    logArgs.push(`--max-count=${limit + 1}`)
    if (skip > 0) logArgs.push(`--skip=${skip}`)

    const format = `${RECORD_SEP}%H${FIELD_SEP}%P${FIELD_SEP}%an${FIELD_SEP}%ae${FIELD_SEP}%at${FIELD_SEP}%cn${FIELD_SEP}%ce${FIELD_SEP}%ct${FIELD_SEP}%s`
    logArgs.push(`--format=${format}`)

    if (selectedBranches.length > 0) {
      logArgs.push(...selectedBranches)
    } else {
      logArgs.push('--branches')
      if (showRemoteBranches) logArgs.push('--remotes')
      if (showTags) logArgs.push('--tags')
      // Always include HEAD so detached HEAD commits stay visible.
      logArgs.push('HEAD')
    }

    const logRes = await runGit(logArgs, { cwd: repoPath, timeoutMs, allowFailure: true })
    if (logRes.code === 0) {
      const parsed = parseGitLog(logRes.stdout)
      if (parsed.length > limit) {
        hasMore = true
        commits = parsed.slice(0, limit)
      } else {
        commits = parsed
      }
    } else if (!/does not have any commits yet|bad default revision/i.test(logRes.stderr)) {
      throw new ApiError(400, logRes.stderr.trim() || 'git log failed', 'git-log-failed')
    }
  }

  // Attach refs (local branches, remote branches, tags) keyed by commit hash.
  const refsByHash = new Map()
  const pushRef = (hash, ref) => {
    let list = refsByHash.get(hash)
    if (!list) {
      list = []
      refsByHash.set(hash, list)
    }
    list.push(ref)
  }

  for (const branch of refsData.localBranches) {
    pushRef(branch.hash, {
      type: 'head',
      name: branch.name,
      current: branch.current,
      upstream: branch.upstream,
    })
  }
  if (showRemoteBranches) {
    for (const remote of refsData.remoteBranches) {
      pushRef(remote.hash, {
        type: 'remote',
        name: remote.name,
        remote: remote.remote,
        branchName: remote.branchName,
      })
    }
  }
  if (showTags) {
    for (const tag of refsData.tags) {
      pushRef(tag.hash, {
        type: 'tag',
        name: tag.name,
        annotated: tag.annotated,
        subject: tag.subject,
      })
    }
  }

  // Insert stash nodes on the first page cleanly without walking internal index commits.
  if (showStashes && skip === 0 && refsData.stashes.length > 0 && selectedBranches.length === 0) {
    const commitHashes = new Set(commits.map(c => c.hash))
    const stashCommits = refsData.stashes
      .filter(s => s.baseHash !== null && (commitHashes.has(s.baseHash) || commits.length === 0))
      .map(s => ({
        hash: s.hash,
        shortHash: s.hash.slice(0, 7),
        parents: s.baseHash ? [s.baseHash] : [],
        author: s.author,
        authorEmail: s.email,
        authorDate: s.timestamp,
        committer: s.author,
        committerEmail: s.email,
        date: s.timestamp,
        subject: s.message,
        isStash: true,
        stashSelector: s.selector,
        refs: [{ type: 'stash', name: s.selector }],
      }))

    if (stashCommits.length > 0) {
      // Place each stash immediately before its base commit (or at top if newer),
      // ensuring a stash always appears above its parent in the DAG!
      const byBase = new Map()
      for (const sc of stashCommits) {
        const base = sc.parents[0] ?? ''
        const arr = byBase.get(base) ?? []
        arr.push(sc)
        byBase.set(base, arr)
      }
      const merged = []
      for (const commit of commits) {
        const attached = byBase.get(commit.hash)
        if (attached) {
          for (const sc of attached) merged.push(sc)
          byBase.delete(commit.hash)
        }
        merged.push(commit)
      }
      for (const leftover of byBase.values()) {
        for (const sc of leftover) merged.unshift(sc)
      }
      commits = merged
    }
  }

  for (const commit of commits) {
    if (!commit.refs) commit.refs = refsByHash.get(commit.hash) ?? []
  }

  return {
    repoPath,
    repoName: path.basename(repoPath) || repoPath,
    status,
    branches: refsData.localBranches,
    remoteBranches: refsData.remoteBranches,
    tags: refsData.tags,
    remotes: refsData.remotes,
    stashes: refsData.stashes,
    commits,
    hasMore,
    skip,
    limit,
    order,
  }
}

/**
 * Parse `-z` output of `--name-status` and `--numstat` into one file summary list.
 * @param {string} nameStatusRaw
 * @param {string} numstatRaw
 */
export function parseChangedFiles(nameStatusRaw, numstatRaw) {
  const files = []
  const byPath = new Map()

  // Parse --name-status -z:
  // Ordinary: <STATUS>\0<path>\0
  // Rename/Copy: <R100|C100>\0<oldPath>\0<newPath>\0
  const nsTokens = nameStatusRaw.split('\0')
  let i = 0
  while (i < nsTokens.length) {
    const code = nsTokens[i]
    i += 1
    if (!code) continue
    const letter = code[0]
    if (letter === 'R' || letter === 'C') {
      const oldPath = nsTokens[i] ?? ''
      const newPath = nsTokens[i + 1] ?? ''
      i += 2
      if (!newPath) continue
      const entry = {
        path: newPath,
        oldPath,
        status: letter,
        similarity: Number.parseInt(code.slice(1), 10) || undefined,
        insertions: 0,
        deletions: 0,
        binary: false,
      }
      files.push(entry)
      byPath.set(newPath, entry)
    } else {
      const filePath = nsTokens[i] ?? ''
      i += 1
      if (!filePath) continue
      const entry = {
        path: filePath,
        status: letter,
        insertions: 0,
        deletions: 0,
        binary: false,
      }
      files.push(entry)
      byPath.set(filePath, entry)
    }
  }

  // Parse --numstat -z:
  // Ordinary: <add>\t<del>\t<path>\0
  // Rename/Copy: <add>\t<del>\t\0<oldPath>\0<newPath>\0
  const statTokens = numstatRaw.split('\0')
  let j = 0
  while (j < statTokens.length) {
    const token = statTokens[j]
    j += 1
    if (!token) continue
    const firstTab = token.indexOf('\t')
    const secondTab = firstTab >= 0 ? token.indexOf('\t', firstTab + 1) : -1
    if (firstTab < 0 || secondTab < 0) continue
    const addRaw = token.slice(0, firstTab)
    const delRaw = token.slice(firstTab + 1, secondTab)
    const rest = token.slice(secondTab + 1)
    let filePath = rest
    let oldPath
    if (rest === '') {
      oldPath = statTokens[j] ?? ''
      filePath = statTokens[j + 1] ?? ''
      j += 2
    }
    const binary = addRaw === '-' && delRaw === '-'
    const insertions = binary ? 0 : (Number.parseInt(addRaw, 10) || 0)
    const deletions = binary ? 0 : (Number.parseInt(delRaw, 10) || 0)
    const existing = byPath.get(filePath)
    if (existing) {
      existing.insertions = insertions
      existing.deletions = deletions
      existing.binary = binary
    } else if (filePath) {
      const entry = {
        path: filePath,
        ...(oldPath ? { oldPath } : {}),
        status: 'M',
        insertions,
        deletions,
        binary,
      }
      files.push(entry)
      byPath.set(filePath, entry)
    }
  }

  let totalInsertions = 0
  let totalDeletions = 0
  for (const file of files) {
    totalInsertions += file.insertions
    totalDeletions += file.deletions
  }

  return {
    files,
    stats: {
      filesChanged: files.length,
      insertions: totalInsertions,
      deletions: totalDeletions,
    },
  }
}

/**
 * Read detailed metadata and changed file stats for a single commit (or stash).
 * @param {string} repoPath
 * @param {string} rawHash
 * @param {{ isStash?: boolean, timeoutMs?: number }} [options]
 */
export async function getCommitDetails(repoPath, rawHash, options = {}) {
  const hash = requireHash(rawHash, 'hash')
  const timeoutMs = options.timeoutMs
  const format = ['%H', '%P', '%an', '%ae', '%at', '%cn', '%ce', '%ct', '%s', '%b'].join(FIELD_SEP)
  const metaRes = await runGit(['show', '--no-patch', `--format=${format}`, hash], {
    cwd: repoPath,
    timeoutMs,
  })
  const parts = metaRes.stdout.split(FIELD_SEP)
  const [fullHash, parentsRaw, author, authorEmail, authorTs, committer, committerEmail, committerTs, subject, ...bodyParts] = parts
  const parents = parentsRaw ? parentsRaw.trim().split(/\s+/).filter(Boolean) : []

  let nameStatusRes
  let numstatRes

  if (options.isStash === true && parents.length > 0) {
    // Compare stash against its base commit (first parent).
    ;[nameStatusRes, numstatRes] = await Promise.all([
      runGit(['diff', '-M', '-C', '--name-status', '-z', parents[0], fullHash], { cwd: repoPath, timeoutMs }),
      runGit(['diff', '-M', '-C', '--numstat', '-z', parents[0], fullHash], { cwd: repoPath, timeoutMs }),
    ])
  } else {
    // `--root` handles initial commits; `-m --first-parent` shows the merge diff cleanly.
    ;[nameStatusRes, numstatRes] = await Promise.all([
      runGit(['diff-tree', '--no-commit-id', '-r', '--root', '-m', '--first-parent', '-M', '-C', '--name-status', '-z', fullHash], {
        cwd: repoPath,
        timeoutMs,
      }),
      runGit(['diff-tree', '--no-commit-id', '-r', '--root', '-m', '--first-parent', '-M', '-C', '--numstat', '-z', fullHash], {
        cwd: repoPath,
        timeoutMs,
      }),
    ])
  }

  const { files, stats } = parseChangedFiles(nameStatusRes.stdout, numstatRes.stdout)

  return {
    hash: fullHash,
    shortHash: fullHash.slice(0, 7),
    parents,
    author,
    authorEmail,
    authorDate: Number.parseInt(authorTs, 10) || 0,
    committer,
    committerEmail,
    date: Number.parseInt(committerTs, 10) || 0,
    subject,
    body: bodyParts.join(FIELD_SEP).trim(),
    isStash: options.isStash === true,
    files,
    stats,
  }
}

/**
 * Compare two arbitrary commits and return changed files + metadata for both.
 * @param {string} repoPath
 * @param {string} rawFrom
 * @param {string} rawTo
 * @param {{ timeoutMs?: number }} [options]
 */
export async function getCommitComparison(repoPath, rawFrom, rawTo, options = {}) {
  const fromHash = requireHash(rawFrom, 'fromHash')
  const toHash = requireHash(rawTo, 'toHash')
  const timeoutMs = options.timeoutMs
  const format = ['%H', '%an', '%ae', '%at', '%s'].join(FIELD_SEP)

  const [fromMeta, toMeta, nameStatusRes, numstatRes] = await Promise.all([
    runGit(['show', '--no-patch', `--format=${format}`, fromHash], { cwd: repoPath, timeoutMs }),
    runGit(['show', '--no-patch', `--format=${format}`, toHash], { cwd: repoPath, timeoutMs }),
    runGit(['diff', '-M', '-C', '--name-status', '-z', fromHash, toHash], { cwd: repoPath, timeoutMs }),
    runGit(['diff', '-M', '-C', '--numstat', '-z', fromHash, toHash], { cwd: repoPath, timeoutMs }),
  ])

  const parseSummary = (raw) => {
    const [hash, author, authorEmail, ts, ...subjectParts] = raw.trim().split(FIELD_SEP)
    return {
      hash,
      shortHash: hash.slice(0, 7),
      author,
      authorEmail,
      date: Number.parseInt(ts, 10) || 0,
      subject: subjectParts.join(FIELD_SEP),
    }
  }

  const { files, stats } = parseChangedFiles(nameStatusRes.stdout, numstatRes.stdout)

  return {
    from: parseSummary(fromMeta.stdout),
    to: parseSummary(toMeta.stdout),
    files,
    stats,
  }
}

/**
 * Parse a unified git diff text into structured hunks with old/new line numbers.
 * @param {string} rawDiff
 */
export function parseUnifiedDiff(rawDiff) {
  const hunks = []
  let binary = false
  if (!rawDiff) return { binary, hunks }

  const lines = rawDiff.split(/\r?\n/)
  let currentHunk = null
  let oldLine = 0
  let newLine = 0

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx]
    if (line.startsWith('diff --git ')) {
      currentHunk = null
      continue
    }
    if (/^Binary files .* differ$/.test(line) || line === 'GIT binary patch') {
      binary = true
      continue
    }
    const hunkMatch = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line)
    if (hunkMatch) {
      oldLine = Number.parseInt(hunkMatch[1], 10)
      const oldCount = hunkMatch[2] === undefined ? 1 : Number.parseInt(hunkMatch[2], 10)
      newLine = Number.parseInt(hunkMatch[3], 10)
      const newCount = hunkMatch[4] === undefined ? 1 : Number.parseInt(hunkMatch[4], 10)
      currentHunk = {
        header: line,
        contextHeader: (hunkMatch[5] || '').trim(),
        oldStart: oldLine,
        oldCount,
        newStart: newLine,
        newCount,
        lines: [],
      }
      hunks.push(currentHunk)
      continue
    }
    if (!currentHunk) continue
    if (line.startsWith('+')) {
      currentHunk.lines.push({ type: 'add', oldNum: null, newNum: newLine, text: line.slice(1) })
      newLine += 1
    } else if (line.startsWith('-')) {
      currentHunk.lines.push({ type: 'del', oldNum: oldLine, newNum: null, text: line.slice(1) })
      oldLine += 1
    } else if (line.startsWith(' ')) {
      currentHunk.lines.push({ type: 'context', oldNum: oldLine, newNum: newLine, text: line.slice(1) })
      oldLine += 1
      newLine += 1
    } else if (line.startsWith('\\')) {
      currentHunk.lines.push({ type: 'meta', oldNum: null, newNum: null, text: line })
    }
  }

  return { binary, hunks }
}

/**
 * Format an untracked file on disk as a synthetic added-file unified diff.
 * @param {string} repoPath
 * @param {string} filePath
 * @param {number} maxBytes
 */
async function readUntrackedFileDiff(repoPath, filePath, maxBytes) {
  const fullPath = path.resolve(repoPath, filePath)
  const realRepo = await fsp.realpath(repoPath).catch(() => repoPath)
  const realTarget = await fsp.realpath(fullPath).catch(() => fullPath)
  if (!isPathInside(realRepo, realTarget)) {
    throw new ApiError(403, 'Target file is outside the repository', 'file-out-of-scope')
  }
  let stat
  try {
    stat = await fsp.stat(fullPath)
  } catch {
    throw new ApiError(404, `File not found: ${filePath}`, 'file-not-found')
  }
  if (!stat.isFile()) {
    return { binary: false, truncated: false, hunks: [], raw: '' }
  }
  const truncated = stat.size > maxBytes
  const handle = await fsp.open(fullPath, 'r')
  try {
    const readLen = Math.min(stat.size, maxBytes)
    const buf = Buffer.alloc(readLen)
    if (readLen > 0) await handle.read(buf, 0, readLen, 0)
    // Detect binary via NUL byte in prefix
    const probeLen = Math.min(readLen, 8192)
    for (let i = 0; i < probeLen; i += 1) {
      if (buf[i] === 0) {
        return { binary: true, truncated: false, hunks: [], raw: '' }
      }
    }
    const text = buf.toString('utf8')
    const trimmedText = text.endsWith('\r\n') ? text.slice(0, -2) : text.endsWith('\n') ? text.slice(0, -1) : text
    const fileLines = text === '' ? [] : trimmedText.split(/\r?\n/)
    const lines = fileLines.map((line, index) => ({
      type: 'add',
      oldNum: null,
      newNum: index + 1,
      text: line,
    }))
    return {
      binary: false,
      truncated,
      hunks: lines.length === 0 ? [] : [{
        header: `@@ -0,0 +1,${lines.length} @@`,
        contextHeader: '(untracked file)',
        oldStart: 0,
        oldCount: 0,
        newStart: 1,
        newCount: lines.length,
        lines,
      }],
    }
  } finally {
    await handle.close()
  }
}

/**
 * Load a file diff for:
 * - a single commit (`hash`),
 * - a commit comparison (`fromHash` + `toHash`), or
 * - working tree (`working: 'staged' | 'unstaged' | 'untracked'`).
 * @param {string} repoPath
 * @param {object} options
 */
export async function getFileDiff(repoPath, options = {}) {
  const filePath = requireRepoRelativePath(options.filePath, 'filePath')
  const oldPath = typeof options.oldPath === 'string' && options.oldPath !== ''
    ? requireRepoRelativePath(options.oldPath, 'oldPath')
    : null
  const isAllContext = options.contextLines === 'all' || options.fullContext === true
  const contextLines = isAllContext ? FULL_CONTEXT_LINES : clampInt(options.contextLines, 3, 0, 50)
  const maxBytes = options.full === true
    ? (isAllContext ? FULL_CONTEXT_MAX_DIFF_BYTES : FULL_MAX_DIFF_BYTES)
    : (isAllContext ? FULL_MAX_DIFF_BYTES : DEFAULT_MAX_DIFF_BYTES)
  const timeoutMs = options.timeoutMs

  if (options.working === 'untracked') {
    const result = await readUntrackedFileDiff(repoPath, filePath, maxBytes)
    return { filePath, oldPath, fullContext: isAllContext, ...result }
  }

  let args
  const pathSpecs = oldPath && oldPath !== filePath ? [oldPath, filePath] : [filePath]

  if (options.working === 'staged') {
    args = ['diff', '--cached', '-M', '-C', `-U${contextLines}`, '--', ...pathSpecs]
  } else if (options.working === 'unstaged') {
    args = ['diff', '-M', '-C', `-U${contextLines}`, '--', ...pathSpecs]
  } else if (options.fromHash && options.toHash) {
    const fromHash = requireHash(options.fromHash, 'fromHash')
    const toHash = requireHash(options.toHash, 'toHash')
    args = ['diff', '-M', '-C', `-U${contextLines}`, fromHash, toHash, '--', ...pathSpecs]
  } else if (options.hash) {
    const hash = requireHash(options.hash, 'hash')
    if (options.isStash === true) {
      const parentRes = await runGit(['rev-parse', `${hash}^1`], { cwd: repoPath, timeoutMs, allowFailure: true })
      const base = parentRes.code === 0 ? parentRes.stdout.trim() : null
      args = base
        ? ['diff', '-M', '-C', `-U${contextLines}`, base, hash, '--', ...pathSpecs]
        : ['diff-tree', '-p', '--root', '-M', '-C', `-U${contextLines}`, hash, '--', ...pathSpecs]
    } else {
      args = ['diff-tree', '-p', '--no-commit-id', '--root', '-m', '--first-parent', '-M', '-C', `-U${contextLines}`, hash, '--', ...pathSpecs]
    }
  } else {
    throw new ApiError(400, 'Specify working, hash, or fromHash+toHash for diff', 'invalid-diff-target')
  }

  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  let raw = res.stdout
  let truncated = false
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    truncated = true
    raw = Buffer.from(raw, 'utf8').subarray(0, maxBytes).toString('utf8')
    const lastNewline = raw.lastIndexOf('\n')
    if (lastNewline > 0) raw = raw.slice(0, lastNewline)
  }

  const parsed = parseUnifiedDiff(raw)
  return {
    filePath,
    oldPath,
    binary: parsed.binary,
    truncated,
    fullContext: isAllContext,
    hunks: parsed.hunks,
  }
}

/**
 * Read metadata and annotation message for a Git tag.
 * @param {string} repoPath
 * @param {string} rawTagName
 * @param {number} [timeoutMs]
 */
export async function getTagDetails(repoPath, rawTagName, timeoutMs) {
  const name = requireRef(rawTagName, 'tag')
  const format = [
    '%(objecttype)',
    '%(objectname)',
    '%(*objectname)',
    '%(taggername)',
    '%(taggeremail)',
    '%(taggerdate:unix)',
    '%(contents)',
  ].join(FIELD_SEP)
  const res = await runGit(['for-each-ref', `--format=${format}`, `refs/tags/${name}`], {
    cwd: repoPath,
    timeoutMs,
  })
  const raw = res.stdout.trim()
  if (raw === '') {
    throw new ApiError(404, `Tag not found: ${name}`, 'tag-not-found')
  }
  const [objectType, objectHash, targetHash, taggerName, taggerEmail, taggerDate, ...contents] = raw.split(FIELD_SEP)
  return {
    name,
    annotated: objectType === 'tag',
    hash: targetHash || objectHash,
    tagObjectHash: objectHash,
    taggerName: taggerName || '',
    taggerEmail: (taggerEmail || '').replace(/^<|>$/g, ''),
    taggerDate: Number.parseInt(taggerDate, 10) || 0,
    message: contents.join(FIELD_SEP).trim(),
  }
}
