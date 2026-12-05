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
    // Group statuses are top-level <status from="...@g.us"> stanzas with
    // sender-key ciphertext. They must use handleMessage to decrypt and emit
    // messages.upsert; ACK-only handling silently drops moderation events.
    ws.on('CB:status', async (node) => {
        try {
            if (isJidGroup(node.attrs?.from) && getBinaryNodeChild(node, 'enc')) {
                await processNode('message', node, 'processing group status', handleMessage);
            } else {
                // Do not misclassify a personal status as a group chat message.
                await sendMessageAck(node);
            }
        } catch (error) {
            onUnexpectedError(error, 'handling group status stanza');
        }
    });`

if (!source.includes(anchor)) {
  throw new Error('[baileys status patch] CB:message listener anchor not found; refusing unsafe patch.')
}
source = source.replace(anchor, handler)

const expected = [
  "ws.on('CB:status', async (node) =>",
  "isJidGroup(node.attrs?.from)",
  "getBinaryNodeChild(node, 'enc')",
  "processNode('message', node, 'processing group status', handleMessage)",
  'sendMessageAck(node)'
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
