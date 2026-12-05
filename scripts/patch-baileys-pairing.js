// Make pairing-code generation wait for WhatsApp's IQ acknowledgement.
// The fork previously used sendNode(), which only confirms local socket send;
// query() waits for the matching WhatsApp response before exposing the code.
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
let entry
try {
  entry = require.resolve('@rennzsync/baileys')
} catch {
  console.log('[baileys pairing patch] @rennzsync/baileys not installed; skipping.')
  process.exit(0)
}

const target = join(dirname(dirname(entry)), 'lib', 'Socket', 'socket.js')
let source = await readFile(target, 'utf8')
const start = source.indexOf('const requestPairingCode = async (phoneNumber, customPairingCode) => {')
if (start < 0) throw new Error('[baileys pairing patch] requestPairingCode anchor not found; refusing unsafe patch.')
const end = source.indexOf('\n    };', start)
if (end < 0) throw new Error('[baileys pairing patch] requestPairingCode end not found; refusing unsafe patch.')

const block = source.slice(start, end)
if (block.includes('await query({')) {
  console.log('[baileys pairing patch] server-acknowledged pairing request already enabled.')
} else {
  const sendCount = (block.match(/await sendNode\(\{/g) || []).length
  if (sendCount !== 1) throw new Error('[baileys pairing patch] Expected exactly one sendNode call in pairing request.')
  const patched = block.replace('await sendNode({', 'await query({')
  source = source.slice(0, start) + patched + source.slice(end)
  await writeFile(target, source, 'utf8')
  console.log('[baileys pairing patch] pairing code now waits for WhatsApp IQ acknowledgement.')
}

const verify = source.slice(source.indexOf('const requestPairingCode = async (phoneNumber, customPairingCode) => {'))
if (!verify.slice(0, verify.indexOf('\n    };')).includes('await query({')) {
  throw new Error('[baileys pairing patch] verification failed.')
}
