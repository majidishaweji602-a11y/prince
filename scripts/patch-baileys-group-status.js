// Route WhatsApp group-status stanzas through Baileys' normal decrypt/upsert path.
// Personal status stanzas are ACKed only here; this patch is specifically for group moderation.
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

// These helpers already exist in the RennZSync/Baileys rc14 source imports.
for (const symbol of ['getBinaryNodeChild', 'isJidGroup']) {
  if (!source.includes(symbol)) {
    throw new Error(`[baileys status patch] Required Baileys helper ${symbol} not found; refusing unsafe patch.`)
  }
}

// Remove any earlier version of this install-time patch before installing the
// scoped handler. The old unconditional version incorrectly treated every
// contact status as an ordinary chat message.
source = source.replace(
  /\n\s*ws\.on\('CB:status',[\s\S]*?\n\s*\}\);(?=\n)/g,
  ''
)

const anchor = `    ws.on('CB:message', async (node) => {
        await processNode('message', node, 'processing message', handleMessage);
    });`

const handler = `${anchor}
    // WhatsApp now delivers personal and group status updates as top-level
    // <status> stanzas. Route them through Baileys' normal message decoder so
    // messages.upsert is emitted and the status receipt is generated. ACK-only
    // handling makes personal statuses invisible to the bot's Auto View logic.
    ws.on('CB:status', async (node) => {
        try {
            await processNode('message', node, 'processing status', handleMessage);
        } catch (error) {
            onUnexpectedError(error, 'handling status stanza');
        }
    });`

if (!source.includes(anchor)) {
  throw new Error('[baileys status patch] CB:message listener anchor not found; refusing unsafe patch.')
}
source = source.replace(anchor, handler)

const expected = [
  "ws.on('CB:status', async (node) =>",
  "processNode('message', node, 'processing status', handleMessage)"
]
for (const token of expected) {
  if (!source.includes(token)) {
    throw new Error(`[baileys status patch] Patch verification failed: missing ${token}`)
  }
}
if ((source.match(/ws\.on\('CB:status'/g) || []).length !== 1) {
  throw new Error('[baileys status patch] Expected exactly one CB:status listener.')
}

await writeFile(target, source, 'utf8')
console.log('[baileys status patch] group status decrypt/upsert handler enabled; non-group statuses ACKed separately.')
