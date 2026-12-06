/**
 * Durable GitHub credential store for the panel's Host half.
 *
 * The browser never receives the token: the Host exchanges it with GitHub and
 * keeps it in a 0600 JSON file under DSH_HOME, so the login survives a DSH
 * restart. Reads tolerate a missing or malformed file instead of failing the
 * plugin, and writes are atomic so a crash cannot leave a half-written token.
 *
 * @module @local/dsh-github-panel/store
 */

import { promises as fsp } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DIR_NAME = 'plugin-github'
const FILE_NAME = 'auth.json'

/** Resolve the DSH home directory the same way the profile launch does. */
export function dshHome() {
  const configured = process.env.DSH_HOME
  if (typeof configured === 'string' && configured.trim() !== '') {
    return configured.trim()
  }
  return path.join(os.homedir(), '.dsh')
}

/** Directory holding this plugin's durable state. */
export function authDir() {
  return path.join(dshHome(), DIR_NAME)
}

/** Absolute path of the durable auth file. */
export function authFile() {
  return path.join(authDir(), FILE_NAME)
}

/** Read the stored auth record, or null when nothing usable is persisted. */
export async function readAuth() {
  let raw
  try {
    raw = await fsp.readFile(authFile(), 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return null
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null
  if (typeof parsed.token === 'string' && parsed.token.trim() === '') return null
  return parsed
}

/** Atomically replace the stored auth record with private permissions. */
export async function writeAuth(value) {
  const directory = authDir()
  await fsp.mkdir(directory, { recursive: true, mode: 0o700 })
  const target = authFile()
  const temporary = path.join(directory, `${FILE_NAME}.${process.pid}.tmp`)
  await fsp.writeFile(temporary, JSON.stringify(value, null, 2), { mode: 0o600 })
  await fsp.rename(temporary, target)
  await fsp.chmod(target, 0o600)
}

/** Merge a patch into the stored record, creating it when absent. */
export async function patchAuth(patch) {
  const current = await readAuth()
  const next = { ...(current ?? { version: 1 }), ...patch }
  await writeAuth(next)
  return next
}

/** Forget the credential while keeping non-secret settings such as clientId. */
export async function clearAuth() {
  const current = await readAuth()
  const keep = current && typeof current.clientId === 'string' && current.clientId !== ''
    ? { version: 1, clientId: current.clientId }
    : { version: 1 }
  await writeAuth(keep)
  return keep
}
