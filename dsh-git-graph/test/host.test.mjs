import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { apply, API_ROUTE, createDispatcher } from '../index.js'

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Author',
      GIT_AUTHOR_EMAIL: 'author@example.com',
      GIT_COMMITTER_NAME: 'Test Committer',
      GIT_COMMITTER_EMAIL: 'committer@example.com',
    },
  }).trim()
}

describe('Host Git Graph API', () => {
  let rootTmp
  let bareRemote
  let repoDir
  let subRepoDir
  let nonRepoDir
  let emptyRepoDir
  let outsideRepoDir
  let dispatch

  before(async () => {
    rootTmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'dsh-git-graph-test-'))
    bareRemote = path.join(rootTmp, 'remote.git')
    repoDir = path.join(rootTmp, 'workspace')
    subRepoDir = path.join(repoDir, 'packages', 'subrepo')
    nonRepoDir = path.join(rootTmp, 'plain-dir')
    emptyRepoDir = path.join(rootTmp, 'empty-repo')
    outsideRepoDir = path.join(rootTmp, 'outside-repo')

    await fsp.mkdir(bareRemote, { recursive: true })
    await fsp.mkdir(repoDir, { recursive: true })
    await fsp.mkdir(subRepoDir, { recursive: true })
    await fsp.mkdir(nonRepoDir, { recursive: true })
    await fsp.mkdir(emptyRepoDir, { recursive: true })
    await fsp.mkdir(outsideRepoDir, { recursive: true })

    git(bareRemote, 'init', '--bare', '-b', 'main')

    // Main test repository with branches, merges, tags, rename, CJK filename, binary file, stash
    git(repoDir, 'init', '-b', 'main')
    git(repoDir, 'config', 'user.name', 'Test Author')
    git(repoDir, 'config', 'user.email', 'author@example.com')
    git(repoDir, 'remote', 'add', 'origin', bareRemote)

    await fsp.writeFile(path.join(repoDir, 'README.md'), '# Project\nLine 1\nLine 2\n')
    await fsp.writeFile(path.join(repoDir, '中文文件.txt'), '你好世界\n第一行\n')
    git(repoDir, 'add', '.')
    git(repoDir, 'commit', '-m', 'Initial commit\n\nBody paragraph here.')

    // Annotated & lightweight tags on initial commit
    git(repoDir, 'tag', '-a', 'v0.1.0', '-m', 'First release notes')
    git(repoDir, 'tag', 'light-tag')

    // Feature branch
    git(repoDir, 'checkout', '-b', 'feature/alpha')
    await fsp.writeFile(path.join(repoDir, 'alpha.js'), 'export const a = 1\n')
    await fsp.writeFile(path.join(repoDir, 'bin.dat'), Buffer.from([0x00, 0x01, 0x02, 0xff]))
    git(repoDir, 'add', '.')
    git(repoDir, 'commit', '-m', 'Add alpha module and binary')

    // Commit on main + merge feature/alpha with --no-ff
    git(repoDir, 'checkout', 'main')
    await fsp.writeFile(path.join(repoDir, 'README.md'), '# Project\nLine 1 updated\nLine 2\nLine 3\n')
    git(repoDir, 'add', 'README.md')
    git(repoDir, 'commit', '-m', 'Update README on main')
    git(repoDir, 'merge', '--no-ff', 'feature/alpha', '-m', 'Merge feature/alpha into main')

    // Rename commit
    git(repoDir, 'mv', 'alpha.js', 'alpha-renamed.js')
    git(repoDir, 'commit', '-m', 'Rename alpha.js')

    // Push main to bare remote so remote branches exist
    git(repoDir, 'push', '-u', 'origin', 'main')

    // Create a stash
    await fsp.writeFile(path.join(repoDir, 'README.md'), '# Project\nStashed line\n')
    git(repoDir, 'stash', 'push', '-m', 'WIP readme edit')

    // Nested sub-repo inside workspace
    git(subRepoDir, 'init', '-b', 'main')
    git(subRepoDir, 'config', 'user.name', 'Test Author')
    git(subRepoDir, 'config', 'user.email', 'author@example.com')
    await fsp.writeFile(path.join(subRepoDir, 'sub.txt'), 'subrepo\n')
    git(subRepoDir, 'add', '.')
    git(subRepoDir, 'commit', '-m', 'Subrepo initial')

    // Unborn empty git repo
    git(emptyRepoDir, 'init', '-b', 'main')

    // Unrelated repo outside workspace (for security scope test)
    git(outsideRepoDir, 'init', '-b', 'main')
    git(outsideRepoDir, 'config', 'user.name', 'Test Author')
    git(outsideRepoDir, 'config', 'user.email', 'author@example.com')
    await fsp.writeFile(path.join(outsideRepoDir, 'secret.txt'), 'secret\n')
    git(outsideRepoDir, 'add', '.')
    git(outsideRepoDir, 'commit', '-m', 'Outside commit')

    dispatch = createDispatcher({ defaultLimit: 50, commandTimeoutMs: 15_000 })
  })

  after(async () => {
    if (rootTmp) await fsp.rm(rootTmp, { recursive: true, force: true })
  })

  it('discovers enclosing repo and nested sub-repositories', async () => {
    const res = await dispatch({ op: 'discover', cwd: repoDir })
    assert.equal(res.repos.length, 2)
    assert.equal(res.repos[0].isPrimary, true)
    assert.ok(res.repos.some(r => r.relative === path.join('packages', 'subrepo')))

    const nonRes = await dispatch({ op: 'discover', cwd: nonRepoDir })
    assert.equal(nonRes.primaryRepo, null)
    assert.equal(nonRes.repos.length, 0)

    // Plain parent directory containing multiple independent git sub-repos, then adding a new one
    const multiDir = path.join(rootTmp, 'multi-projects')
    const projA = path.join(multiDir, 'proj-a')
    const projB = path.join(multiDir, 'proj-b')
    await fsp.mkdir(projA, { recursive: true })
    git(projA, 'init', '-b', 'main')
    git(projA, 'config', 'user.name', 'Test Author')
    git(projA, 'config', 'user.email', 'author@example.com')
    await fsp.writeFile(path.join(projA, 'a.txt'), 'a\n')
    git(projA, 'add', '.')
    git(projA, 'commit', '-m', 'Init proj-a')

    const d1 = await dispatch({ op: 'discover', cwd: multiDir })
    assert.deepEqual(d1.repos.map(r => r.name), ['proj-a'])

    await fsp.mkdir(projB, { recursive: true })
    git(projB, 'init', '-b', 'main')
    git(projB, 'config', 'user.name', 'Test Author')
    git(projB, 'config', 'user.email', 'author@example.com')
    await fsp.writeFile(path.join(projB, 'b.txt'), 'b\n')
    git(projB, 'add', '.')
    git(projB, 'commit', '-m', 'Init proj-b')

    const d2 = await dispatch({ op: 'discover', cwd: multiDir })
    assert.deepEqual(d2.repos.map(r => r.name), ['proj-a', 'proj-b'])
    const gB = await dispatch({ op: 'graph', cwd: multiDir, repoPath: d2.repos[1].path })
    assert.equal(gB.commits[0].subject, 'Init proj-b')
  })

  it('enforces workspace scope and rejects unsafe refs/hashes', async () => {
    await assert.rejects(
      () => dispatch({ op: 'graph', cwd: repoDir, repoPath: outsideRepoDir }),
      err => err.status === 403 && err.code === 'repo-out-of-scope',
    )
    await assert.rejects(
      () => dispatch({ op: 'commitDetails', cwd: repoDir, hash: '--exec=sh' }),
      err => err.status === 400 && err.code === 'invalid-hash',
    )
    await assert.rejects(
      () => dispatch({ op: 'checkout', cwd: repoDir, kind: 'local', ref: '--orphan' }),
      err => err.status === 400 && err.code === 'invalid-ref',
    )
  })

  it('returns graph commits, refs, peeled tags, remotes, and clean stash nodes', async () => {
    const graph = await dispatch({ op: 'graph', cwd: repoDir, showStashes: true })
    assert.equal(graph.status.headBranch, 'main')
    assert.equal(graph.status.unborn, false)
    assert.equal(graph.remotes.length, 1)
    assert.equal(graph.remotes[0].name, 'origin')

    // Stash should be inserted as a single stash node without internal git index commits
    const stashRows = graph.commits.filter(c => c.isStash)
    assert.equal(stashRows.length, 1)
    assert.equal(stashRows[0].stashSelector, 'stash@{0}')
    assert.ok(!graph.commits.some(c => /^index on /.test(c.subject)))

    // Annotated tag v0.1.0 must peel and attach to the initial commit
    const initial = graph.commits.find(c => c.subject === 'Initial commit')
    assert.ok(initial, 'initial commit found')
    assert.ok(initial.refs.some(r => r.type === 'tag' && r.name === 'v0.1.0' && r.annotated === true))
    assert.ok(initial.refs.some(r => r.type === 'tag' && r.name === 'light-tag' && r.annotated === false))

    // Pagination works
    const page1 = await dispatch({ op: 'graph', cwd: repoDir, limit: 2, skip: 0, showStashes: false })
    assert.equal(page1.commits.length, 2)
    assert.equal(page1.hasMore, true)
    const page2 = await dispatch({ op: 'graph', cwd: repoDir, limit: 2, skip: 2, showStashes: false })
    assert.equal(page2.commits.length, 2)
    assert.notEqual(page1.commits[0].hash, page2.commits[0].hash)
  })

  it('handles unborn repositories cleanly', async () => {
    const graph = await dispatch({ op: 'graph', cwd: emptyRepoDir })
    assert.equal(graph.status.unborn, true)
    assert.equal(graph.commits.length, 0)
  })

  it('reads commit details for ordinary, root, merge, renamed, CJK, binary, and stash commits', async () => {
    const graph = await dispatch({ op: 'graph', cwd: repoDir, showStashes: true })

    // Root commit with CJK filename
    const rootCommit = graph.commits.find(c => c.subject === 'Initial commit')
    const rootDetails = await dispatch({ op: 'commitDetails', cwd: repoDir, hash: rootCommit.hash })
    assert.equal(rootDetails.body, 'Body paragraph here.')
    assert.ok(rootDetails.files.some(f => f.path === '中文文件.txt' && f.status === 'A'))

    // Binary commit
    const binCommit = graph.commits.find(c => c.subject === 'Add alpha module and binary')
    const binDetails = await dispatch({ op: 'commitDetails', cwd: repoDir, hash: binCommit.hash })
    const binFile = binDetails.files.find(f => f.path === 'bin.dat')
    assert.ok(binFile && binFile.binary === true)
    const binDiff = await dispatch({ op: 'fileDiff', cwd: repoDir, hash: binCommit.hash, filePath: 'bin.dat' })
    assert.equal(binDiff.binary, true)

    // Merge commit
    const mergeCommit = graph.commits.find(c => c.subject === 'Merge feature/alpha into main')
    const mergeDetails = await dispatch({ op: 'commitDetails', cwd: repoDir, hash: mergeCommit.hash })
    assert.equal(mergeDetails.parents.length, 2)
    assert.ok(mergeDetails.files.length >= 1)

    // Rename commit
    const renCommit = graph.commits.find(c => c.subject === 'Rename alpha.js')
    const renDetails = await dispatch({ op: 'commitDetails', cwd: repoDir, hash: renCommit.hash })
    const renFile = renDetails.files.find(f => f.path === 'alpha-renamed.js')
    assert.ok(renFile && renFile.status === 'R' && renFile.oldPath === 'alpha.js')

    // Stash commit details + diff
    const stashCommit = graph.commits.find(c => c.isStash)
    const stashDetails = await dispatch({ op: 'commitDetails', cwd: repoDir, hash: stashCommit.hash, isStash: true })
    assert.ok(stashDetails.files.some(f => f.path === 'README.md'))
    const stashDiff = await dispatch({ op: 'fileDiff', cwd: repoDir, hash: stashCommit.hash, isStash: true, filePath: 'README.md' })
    assert.ok(stashDiff.hunks.length >= 1)

    // Commit comparison between initial and latest
    const latest = graph.commits.find(c => !c.isStash)
    const cmp = await dispatch({ op: 'compareCommits', cwd: repoDir, fromHash: rootCommit.hash, toHash: latest.hash })
    assert.ok(cmp.files.length >= 1)
    const cmpDiff = await dispatch({ op: 'fileDiff', cwd: repoDir, fromHash: rootCommit.hash, toHash: latest.hash, filePath: 'README.md' })
    assert.ok(cmpDiff.hunks.length >= 1)
  })

  it('reads tag details for annotated and lightweight tags', async () => {
    const ann = await dispatch({ op: 'tagDetails', cwd: repoDir, tag: 'v0.1.0' })
    assert.equal(ann.annotated, true)
    assert.equal(ann.message, 'First release notes')

    const light = await dispatch({ op: 'tagDetails', cwd: repoDir, tag: 'light-tag' })
    assert.equal(light.annotated, false)
  })

  it('supports working tree diffs, staging, unstaging, discarding, committing, branches, tags, cherry-pick, revert, reset, and stashes', async () => {
    // Ignore nested subrepo directory so git status tracks only our test files cleanly
    await fsp.writeFile(path.join(repoDir, '.git', 'info', 'exclude'), 'packages/\n')

    // Create modified + untracked files
    await fsp.writeFile(path.join(repoDir, 'README.md'), '# Project\nWorking edit\n')
    await fsp.writeFile(path.join(repoDir, 'new-untracked.txt'), 'hello\nworld\n')

    const st1 = await dispatch({ op: 'status', cwd: repoDir })
    assert.equal(st1.unstaged.length, 1)
    assert.equal(st1.untracked.length, 1)

    // Working tree diffs (unstaged + untracked + repeated edits + full-file context 'all')
    const unstagedDiff = await dispatch({ op: 'fileDiff', cwd: repoDir, working: 'unstaged', filePath: 'README.md' })
    assert.ok(unstagedDiff.hunks[0].lines.some(l => l.type === 'add' && l.text === 'Working edit'))
    await fsp.writeFile(path.join(repoDir, 'README.md'), '# Project\nWorking edit v2\n')
    const unstagedDiffV2 = await dispatch({ op: 'fileDiff', cwd: repoDir, working: 'unstaged', filePath: 'README.md' })
    assert.ok(unstagedDiffV2.hunks[0].lines.some(l => l.type === 'add' && l.text === 'Working edit v2'))
    assert.ok(!unstagedDiffV2.hunks[0].lines.some(l => l.text === 'Working edit'))
    const untrackedDiff = await dispatch({ op: 'fileDiff', cwd: repoDir, working: 'untracked', filePath: 'new-untracked.txt' })
    assert.equal(untrackedDiff.hunks[0].lines.length, 2)
    await fsp.writeFile(path.join(repoDir, 'new-untracked.txt'), 'hello\nworld\nthird\n')
    const untrackedDiffV2 = await dispatch({ op: 'fileDiff', cwd: repoDir, working: 'untracked', filePath: 'new-untracked.txt' })
    assert.equal(untrackedDiffV2.hunks[0].lines.length, 3)
    assert.equal(untrackedDiffV2.hunks[0].lines[2].text, 'third')

    // Full-file context ('all') returns all lines of a multi-line file in a single hunk
    const thirtyLines = Array.from({ length: 30 }, (_, i) => `line-${i + 1}`)
    await fsp.writeFile(path.join(repoDir, 'long.txt'), `${thirtyLines.join('\n')}\n`)
    await dispatch({ op: 'stage', cwd: repoDir, filePath: 'long.txt' })
    await dispatch({ op: 'commit', cwd: repoDir, message: 'Add 30-line file' })
    const editedThirty = [...thirtyLines]
    editedThirty[14] = 'line-15-changed'
    await fsp.writeFile(path.join(repoDir, 'long.txt'), `${editedThirty.join('\n')}\n`)
    const partialDiff = await dispatch({ op: 'fileDiff', cwd: repoDir, working: 'unstaged', filePath: 'long.txt', contextLines: 3 })
    assert.equal(partialDiff.fullContext, false)
    assert.ok(partialDiff.hunks[0].lines.length < 15, 'default context=3 returns only surrounding lines')
    const fullContextDiff = await dispatch({ op: 'fileDiff', cwd: repoDir, working: 'unstaged', filePath: 'long.txt', contextLines: 'all' })
    assert.equal(fullContextDiff.fullContext, true)
    assert.equal(fullContextDiff.hunks.length, 1)
    assert.equal(fullContextDiff.hunks[0].oldStart, 1)
    assert.equal(fullContextDiff.hunks[0].oldCount, 30)
    assert.equal(fullContextDiff.hunks[0].newStart, 1)
    assert.equal(fullContextDiff.hunks[0].newCount, 30)
    assert.equal(fullContextDiff.hunks[0].lines.length, 31, '29 context + 1 del + 1 add')
    await dispatch({ op: 'discard', cwd: repoDir, filePath: 'long.txt', untracked: false })

    // Stage -> inspect staged diff -> unstage -> discard untracked
    await dispatch({ op: 'stage', cwd: repoDir, filePath: 'README.md' })
    const stagedDiff = await dispatch({ op: 'fileDiff', cwd: repoDir, working: 'staged', filePath: 'README.md' })
    assert.ok(stagedDiff.hunks.length >= 1)
    await dispatch({ op: 'unstage', cwd: repoDir, filePath: 'README.md' })
    await dispatch({ op: 'discard', cwd: repoDir, filePath: 'new-untracked.txt', untracked: true })

    // Stage + commit + amend
    await dispatch({ op: 'stage', cwd: repoDir, all: true })
    await dispatch({ op: 'commit', cwd: repoDir, message: 'New feature commit' })
    await dispatch({ op: 'commit', cwd: repoDir, message: 'Amended feature commit', amend: true })

    const graphAfterCommit = await dispatch({ op: 'graph', cwd: repoDir, showStashes: false })
    assert.equal(graphAfterCommit.commits[0].subject, 'Amended feature commit')

    // Branch lifecycle: create -> commit on branch -> cherry-pick -> revert -> reset -> rename -> delete
    await dispatch({ op: 'createBranch', cwd: repoDir, name: 'tmp-branch', startPoint: graphAfterCommit.commits[1].hash, checkout: true })
    await fsp.writeFile(path.join(repoDir, 'cherry.txt'), 'cherry-content\n')
    await dispatch({ op: 'commit', cwd: repoDir, message: 'Cherry source commit', stageAll: true })
    const cherryGraph = await dispatch({ op: 'graph', cwd: repoDir, showStashes: false })
    const cherryHash = cherryGraph.commits.find(c => c.subject === 'Cherry source commit').hash

    await dispatch({ op: 'renameBranch', cwd: repoDir, oldName: 'tmp-branch', newName: 'tmp-renamed' })
    await dispatch({ op: 'checkout', cwd: repoDir, kind: 'local', ref: 'main' })
    await dispatch({ op: 'cherryPick', cwd: repoDir, hash: cherryHash, recordOrigin: true })
    const afterCherry = await dispatch({ op: 'graph', cwd: repoDir, showStashes: false })
    assert.equal(afterCherry.commits[0].subject, 'Cherry source commit')

    // Revert the cherry-picked commit, then soft-reset back before revert
    await dispatch({ op: 'revertCommit', cwd: repoDir, hash: afterCherry.commits[0].hash })
    const afterRevert = await dispatch({ op: 'graph', cwd: repoDir, showStashes: false })
    assert.match(afterRevert.commits[0].subject, /^Revert /)
    await dispatch({ op: 'resetBranch', cwd: repoDir, hash: afterCherry.commits[0].hash, mode: 'hard' })

    await dispatch({ op: 'deleteBranch', cwd: repoDir, name: 'tmp-renamed', force: true })

    // Tag create + pushTag + deleteTag
    const headNow = (await dispatch({ op: 'status', cwd: repoDir })).headOid
    await dispatch({ op: 'createTag', cwd: repoDir, name: 'v0.2.0', hash: headNow, message: 'Release 0.2' })
    await dispatch({ op: 'pushTag', cwd: repoDir, name: 'v0.2.0', remote: 'origin' })
    await dispatch({ op: 'deleteTag', cwd: repoDir, name: 'v0.2.0', deleteFromRemote: 'origin' })

    // Fetch + Push + Pull against local bare remote
    await dispatch({ op: 'fetch', cwd: repoDir, prune: true })
    await dispatch({ op: 'push', cwd: repoDir, remote: 'origin', branch: 'main' })
    await dispatch({ op: 'pull', cwd: repoDir, remote: 'origin', branch: 'main' })

    // Stash create + apply + drop
    await fsp.writeFile(path.join(repoDir, 'stash-me.txt'), 'stashed\n')
    await dispatch({ op: 'stashCreate', cwd: repoDir, message: 'Test stash', includeUntracked: true })
    const withNewStash = await dispatch({ op: 'graph', cwd: repoDir, showStashes: true })
    assert.equal(withNewStash.stashes.length, 2)
    await dispatch({ op: 'stashApply', cwd: repoDir, selector: 'stash@{0}' })
    await dispatch({ op: 'discard', cwd: repoDir, filePath: 'stash-me.txt', untracked: true })
    await dispatch({ op: 'stashDrop', cwd: repoDir, selector: 'stash@{0}' })
    await dispatch({ op: 'stashDrop', cwd: repoDir, selector: 'stash@{0}' })
    const afterDrop = await dispatch({ op: 'graph', cwd: repoDir, showStashes: true })
    assert.equal(afterDrop.stashes.length, 0)

    // Init repo in plain directory
    await dispatch({ op: 'initRepo', cwd: nonRepoDir })
    const initialized = await dispatch({ op: 'discover', cwd: nonRepoDir })
    assert.equal(initialized.repos.length, 1)
  })

  it('registers authenticated POST route via apply(ctx) and handles HTTP methods/errors', async () => {
    let registered = null
    const ctx = {
      effect(fn) { return fn() },
      webServer: {
        register(spec) {
          registered = spec
          return () => {}
        },
      },
      logger: { warn() {} },
    }
    apply(ctx, {})
    assert.ok(registered)
    assert.equal(registered.kind, 'exact')
    assert.equal(registered.path, API_ROUTE)
    assert.equal(registered.auth, 'required')

    const callHttp = (method, rawBody) => new Promise((resolve) => {
      const req = new EventEmitter()
      req.method = method
      let statusCode = 200
      let responseBody = ''
      const res = {
        headersSent: false,
        writableEnded: false,
        writeHead(code) { statusCode = code; this.headersSent = true },
        end(chunk = '') { responseBody += chunk; this.writableEnded = true; resolve({ statusCode, body: JSON.parse(responseBody) }) },
      }
      registered.handler(req, res)
      if (rawBody !== undefined) req.emit('data', Buffer.from(rawBody, 'utf8'))
      req.emit('end')
    })

    const getRes = await callHttp('GET')
    assert.equal(getRes.statusCode, 405)
    assert.equal(getRes.body.ok, false)

    const badJson = await callHttp('POST', '{not-json')
    assert.equal(badJson.statusCode, 400)

    const okRes = await callHttp('POST', JSON.stringify({ op: 'discover', cwd: repoDir }))
    assert.equal(okRes.statusCode, 200)
    assert.equal(okRes.body.ok, true)
    assert.ok(okRes.body.value.repos.length >= 1)
  })
})
