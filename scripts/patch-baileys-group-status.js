// Port the upstream WhiskeySockets/Baileys top-level <status> stanza handler
// to the RennZSync fork used by Prince Mini Bot.
// Group-status stanzas must enter handleMessage so Baileys decrypts them and
// emits messages.upsert; treating them as ACK-only drops moderation events.
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
let entry
try {
  entry = require.resolve('@rennzsync/baileys')
} catch {
  console.log('[baileys status patch] @rennzsync/baileys not installed; skipping.')
  process.exit(0)
}

const target = join(dirname(dirname(entry)), 'lib', 'Socket', 'messages-recv.js')
let source = await readFile(target, 'utf8')

// Clean up the earlier custom status processor if this package directory was
// reused. Upstream routes status as type "message"; no separate offline type
// or custom ACK handler is needed.
source = source.replace(
  /\n    \/\/ Top-level <status> can carry group-status messages encrypted with sender keys\.[\s\S]*?\n    };\n(?=    const offlineNodeProcessor)/,
  '\n'
)
source = source.replace("        ['status', handleStatus],\n", '')
source = source.replace(
  /\n    ws\.on\('CB:status', async \(node\) => \{\n        await processNode\('status', node, 'handling status stanza', handleStatus\);\n    \}\);/,
  ''
)

const anchor = `    ws.on('CB:message', async (node) => {
        await processNode('message', node, 'processing message', handleMessage);
    });`
const upstreamHandler = `${anchor}
    // WhatsApp sends status updates as top-level <status> stanzas.
    // Process them as messages to decrypt, emit messages.upsert, and ACK them.
    ws.on('CB:status', async (node) => {
        await processNode('message', node, 'processing status', handleMessage);
    });`

if (!source.includes("ws.on('CB:status'")) {
  if (!source.includes(anchor)) {
    throw new Error('[baileys status patch] CB:message listener anchor not found; refusing unsafe patch.')
  }
  source = source.replace(anchor, upstreamHandler)
}

if (!source.includes("ws.on('CB:status', async (node) =>") ||
    !source.includes("processNode('message', node, 'processing status', handleMessage)")) {
  throw new Error('[baileys status patch] Patch verification failed.')
}

await writeFile(target, source, 'utf8')
console.log('[baileys status patch] upstream status stanza decrypt/upsert/ACK handler enabled.')
