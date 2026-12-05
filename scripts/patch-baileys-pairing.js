// Patch the installed RennZSync Baileys fork so Pair Code is only returned
// after WhatsApp confirms companion_hello. Safe to run repeatedly at postinstall.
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
const start = source.indexOf('const requestPairingCode = async (phoneNumber, customPairingCode) =>')
const end = source.indexOf('async function generatePairingKey()', start)
if (start < 0 || end < 0) {
  throw new Error('[baileys pairing patch] requestPairingCode block not found; refusing unsafe patch.')
}

let block = source.slice(start, end)
if (block.includes('const pairingResponse = await query({') &&
    block.includes('content: Buffer.from([0])') &&
    block.includes('WhatsApp did not confirm the pairing-code request')) {
  console.log('[baileys pairing patch] already applied.')
  process.exit(0)
}

if (!block.includes('await sendNode({')) {
  throw new Error('[baileys pairing patch] expected sendNode pairing request not found; refusing unsafe patch.')
}
block = block.replace('await sendNode({', 'const pairingResponse = await query({')
block = block.replace(
  "content: '0'",
  'content: Buffer.from([0])'
)
const returnAnchor = '        });\n        return authState.creds.pairingCode;'
if (!block.includes(returnAnchor)) {
  throw new Error('[baileys pairing patch] response insertion point not found; refusing unsafe patch.')
}
block = block.replace(
  returnAnchor,
  "        });\n        if (!pairingResponse || pairingResponse.attrs?.type !== 'result') {\n            throw new Error('WhatsApp did not confirm the pairing-code request. Please retry.');\n        }\n        return authState.creds.pairingCode;"
)

if (!block.includes('const pairingResponse = await query({') ||
    !block.includes('content: Buffer.from([0])') ||
    !block.includes("pairingResponse.attrs?.type !== 'result'")) {
  throw new Error('[baileys pairing patch] verification failed; refusing to write patched file.')
}
source = source.slice(0, start) + block + source.slice(end)
await writeFile(target, source, 'utf8')
console.log('[baileys pairing patch] server-confirmed companion_hello + binary zero nonce enabled.')
