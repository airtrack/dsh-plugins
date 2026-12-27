#!/usr/bin/env node
// Test double for /usr/bin/osascript: records the exact argv it was given and
// exits without touching macOS. One JSON line per invocation, written with a
// single append, so concurrent deliveries never interleave.
import fs from 'node:fs'

fs.appendFileSync(process.env.NOTIFY_RECORD, `${JSON.stringify(process.argv.slice(2))}\n`)
process.exit(0)
