/**
 * Mutating Git actions invoked from the Git Graph UI (checkout, branches, tags,
 * merge, rebase, cherry-pick, revert, reset, fetch/pull/push, staging, commit,
 * stash operations, and repository init).
 *
 * Every command uses validated arguments and `execFile('git', ...)` with `--`
 * separators; no shell interpolation is ever performed.
 *
 * @module @local/dsh-git-graph/lib/actions
 */

import fsp from 'node:fs/promises'
import path from 'node:path'
import {
  ApiError,
  isPathInside,
  requireDirectory,
  requireHash,
  requireNewRefName,
  requireRef,
  requireRemoteName,
  requireRepoRelativePath,
  requireStashSelector,
  runGit,
} from './git.js'

function formatOutput(res) {
  return [res.stdout.trim(), res.stderr.trim()].filter(Boolean).join('\n')
}

export async function checkout(repoPath, params, timeoutMs) {
  const args = ['checkout']
  if (params.kind === 'remote') {
    const remoteRef = requireRef(params.ref, 'remoteBranch')
    const localName = params.localBranch
      ? await requireNewRefName(repoPath, params.localBranch, 'branch')
      : await requireNewRefName(repoPath, remoteRef.replace(/^[^/]+\//, ''), 'branch')
    args.push('-b', localName, '--track', remoteRef)
  } else if (params.kind === 'commit') {
    const hash = requireHash(params.hash ?? params.ref, 'hash')
    args.push('--detach', hash)
  } else {
    const ref = requireRef(params.ref, 'ref')
    args.push(ref)
  }
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function createBranch(repoPath, params, timeoutMs) {
  const branch = await requireNewRefName(repoPath, params.name, 'branch')
  const startPoint = params.startPoint ? requireRef(params.startPoint, 'startPoint') : null
  const doCheckout = params.checkout === true
  const args = doCheckout ? ['checkout', '-b', branch] : ['branch', branch]
  if (startPoint) args.push(startPoint)
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function renameBranch(repoPath, params, timeoutMs) {
  const oldName = requireRef(params.oldName, 'oldName')
  const newName = await requireNewRefName(repoPath, params.newName, 'branch')
  const res = await runGit(['branch', '-m', oldName, newName], { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function deleteBranch(repoPath, params, timeoutMs) {
  if (params.remote) {
    const remote = requireRemoteName(params.remote)
    const branch = requireRef(params.name, 'name')
    const res = await runGit(['push', remote, '--delete', branch], { cwd: repoPath, timeoutMs })
    return { output: formatOutput(res) }
  }
  const branch = requireRef(params.name, 'name')
  const flag = params.force === true ? '-D' : '-d'
  const res = await runGit(['branch', flag, branch], { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function merge(repoPath, params, timeoutMs) {
  const target = requireRef(params.target, 'target')
  const args = ['merge']
  if (params.noFastForward === true) args.push('--no-ff')
  if (params.squash === true) args.push('--squash')
  if (params.noCommit === true) args.push('--no-commit')
  args.push(target)
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function rebase(repoPath, params, timeoutMs) {
  const target = requireRef(params.target, 'target')
  const res = await runGit(['rebase', target], { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function abortOperation(repoPath, params, timeoutMs) {
  const kind = params.operation
  const map = {
    merging: ['merge', '--abort'],
    rebasing: ['rebase', '--abort'],
    'cherry-picking': ['cherry-pick', '--abort'],
    reverting: ['revert', '--abort'],
  }
  const args = map[kind]
  if (!args) throw new ApiError(400, `Unsupported operation to abort: ${String(kind)}`, 'invalid-operation')
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function continueOperation(repoPath, params, timeoutMs) {
  const kind = params.operation
  const map = {
    merging: ['merge', '--continue'],
    rebasing: ['rebase', '--continue'],
    'cherry-picking': ['cherry-pick', '--continue'],
    reverting: ['revert', '--continue'],
  }
  const args = map[kind]
  if (!args) throw new ApiError(400, `Unsupported operation to continue: ${String(kind)}`, 'invalid-operation')
  const res = await runGit(args, { cwd: repoPath, timeoutMs, env: { GIT_EDITOR: 'true' } })
  return { output: formatOutput(res) }
}

export async function cherryPick(repoPath, params, timeoutMs) {
  const hash = requireHash(params.hash, 'hash')
  const args = ['cherry-pick']
  if (params.noCommit === true) args.push('--no-commit')
  if (params.recordOrigin === true) args.push('-x')
  if (typeof params.mainline === 'number' && Number.isInteger(params.mainline) && params.mainline >= 1) {
    args.push('-m', String(params.mainline))
  }
  args.push(hash)
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function revertCommit(repoPath, params, timeoutMs) {
  const hash = requireHash(params.hash, 'hash')
  const args = ['revert', '--no-edit']
  if (typeof params.mainline === 'number' && Number.isInteger(params.mainline) && params.mainline >= 1) {
    args.push('-m', String(params.mainline))
  }
  args.push(hash)
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function resetBranch(repoPath, params, timeoutMs) {
  const hash = requireHash(params.hash, 'hash')
  const mode = params.mode === 'soft' || params.mode === 'hard' ? params.mode : 'mixed'
  const res = await runGit(['reset', `--${mode}`, hash], { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function createTag(repoPath, params, timeoutMs) {
  const name = await requireNewRefName(repoPath, params.name, 'tag')
  const hash = requireHash(params.hash, 'hash')
  const message = typeof params.message === 'string' ? params.message.trim() : ''
  const args = message !== '' ? ['tag', '-a', name, '-m', message, hash] : ['tag', name, hash]
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  let output = formatOutput(res)
  if (params.pushToRemote) {
    const remote = requireRemoteName(params.pushToRemote)
    const pushRes = await runGit(['push', remote, `refs/tags/${name}`], { cwd: repoPath, timeoutMs })
    output = [output, formatOutput(pushRes)].filter(Boolean).join('\n')
  }
  return { output }
}

export async function deleteTag(repoPath, params, timeoutMs) {
  const name = requireRef(params.name, 'name')
  const res = await runGit(['tag', '-d', name], { cwd: repoPath, timeoutMs })
  let output = formatOutput(res)
  if (params.deleteFromRemote) {
    const remote = requireRemoteName(params.deleteFromRemote)
    const pushRes = await runGit(['push', remote, '--delete', `refs/tags/${name}`], { cwd: repoPath, timeoutMs })
    output = [output, formatOutput(pushRes)].filter(Boolean).join('\n')
  }
  return { output }
}

export async function pushTag(repoPath, params, timeoutMs) {
  const name = requireRef(params.name, 'name')
  const remote = requireRemoteName(params.remote || 'origin')
  const res = await runGit(['push', remote, `refs/tags/${name}`], { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function fetchRemote(repoPath, params, timeoutMs) {
  const args = ['fetch']
  if (params.prune !== false) args.push('--prune')
  if (params.remote) {
    args.push(requireRemoteName(params.remote))
  } else {
    args.push('--all')
  }
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function pullRemote(repoPath, params, timeoutMs) {
  const args = ['pull']
  if (params.rebase === true) args.push('--rebase')
  if (params.remote) {
    args.push(requireRemoteName(params.remote))
    if (params.branch) args.push(requireRef(params.branch, 'branch'))
  }
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function pushRemote(repoPath, params, timeoutMs) {
  const args = ['push']
  if (params.setUpstream === true) args.push('-u')
  if (params.forceWithLease === true) args.push('--force-with-lease')
  if (params.remote) {
    args.push(requireRemoteName(params.remote))
    if (params.branch) args.push(requireRef(params.branch, 'branch'))
  }
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function stageFiles(repoPath, params, timeoutMs) {
  if (params.all === true) {
    const res = await runGit(['add', '-A'], { cwd: repoPath, timeoutMs })
    return { output: formatOutput(res) }
  }
  const paths = Array.isArray(params.paths) ? params.paths : [params.filePath]
  const validated = paths.map(p => requireRepoRelativePath(p, 'path'))
  if (validated.length === 0) throw new ApiError(400, 'No paths provided to stage', 'invalid-file-path')
  const res = await runGit(['add', '--', ...validated], { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function unstageFiles(repoPath, params, timeoutMs) {
  const hasHead = (await runGit(['rev-parse', '--verify', 'HEAD'], { cwd: repoPath, timeoutMs, allowFailure: true })).code === 0
  if (params.all === true) {
    const args = hasHead ? ['reset', 'HEAD'] : ['rm', '--cached', '-r', '.']
    const res = await runGit(args, { cwd: repoPath, timeoutMs })
    return { output: formatOutput(res) }
  }
  const paths = Array.isArray(params.paths) ? params.paths : [params.filePath]
  const validated = paths.map(p => requireRepoRelativePath(p, 'path'))
  if (validated.length === 0) throw new ApiError(400, 'No paths provided to unstage', 'invalid-file-path')
  const args = hasHead ? ['reset', 'HEAD', '--', ...validated] : ['rm', '--cached', '--', ...validated]
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function discardFile(repoPath, params, timeoutMs) {
  const filePath = requireRepoRelativePath(params.filePath, 'filePath')
  if (params.untracked === true) {
    const realRepo = await fsp.realpath(repoPath)
    const target = path.resolve(realRepo, filePath)
    if (!isPathInside(realRepo, target) || target === realRepo) {
      throw new ApiError(403, 'Target path is outside the repository', 'file-out-of-scope')
    }
    await fsp.rm(target, { recursive: true, force: true })
    return { output: `Removed untracked path ${filePath}` }
  }
  const res = await runGit(['checkout', '--', filePath], { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function commitChanges(repoPath, params, timeoutMs) {
  const message = typeof params.message === 'string' ? params.message.trim() : ''
  const amend = params.amend === true
  if (message === '' && !amend) {
    throw new ApiError(400, 'Commit message must not be empty', 'empty-commit-message')
  }
  if (params.stageAll === true) {
    await runGit(['add', '-A'], { cwd: repoPath, timeoutMs })
  }
  const args = ['commit']
  if (amend) args.push('--amend')
  if (message !== '') args.push('-m', message)
  else args.push('--no-edit')
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function stashCreate(repoPath, params, timeoutMs) {
  const args = ['stash', 'push']
  if (params.includeUntracked === true) args.push('--include-untracked')
  const message = typeof params.message === 'string' ? params.message.trim() : ''
  if (message !== '') args.push('-m', message)
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function stashApply(repoPath, params, timeoutMs) {
  const selector = requireStashSelector(params.selector)
  const args = ['stash', 'apply']
  if (params.reinstateIndex === true) args.push('--index')
  args.push(selector)
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function stashPop(repoPath, params, timeoutMs) {
  const selector = requireStashSelector(params.selector)
  const args = ['stash', 'pop']
  if (params.reinstateIndex === true) args.push('--index')
  args.push(selector)
  const res = await runGit(args, { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function stashDrop(repoPath, params, timeoutMs) {
  const selector = requireStashSelector(params.selector)
  const res = await runGit(['stash', 'drop', selector], { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function stashBranch(repoPath, params, timeoutMs) {
  const selector = requireStashSelector(params.selector)
  const name = await requireNewRefName(repoPath, params.name, 'branch')
  const res = await runGit(['stash', 'branch', name, selector], { cwd: repoPath, timeoutMs })
  return { output: formatOutput(res) }
}

export async function initRepo(rawSessionCwd, timeoutMs) {
  const dir = await requireDirectory(rawSessionCwd, 'cwd')
  const res = await runGit(['init'], { cwd: dir, timeoutMs })
  return { repoPath: dir, output: formatOutput(res) }
}
