#!/usr/bin/env node
// Same recording test double, but it then hands the real argv to the real
// /usr/bin/osascript, so the AppleScript source is compiled and executed exactly
// as in production. Used for the injection test.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'

const args = process.argv.slice(2)
fs.appendFileSync(process.env.NOTIFY_RECORD, `${JSON.stringify(args)}\n`)
const result = spawnSync('/usr/bin/osascript', args, { stdio: 'inherit' })
process.exit(result.status ?? 0)
