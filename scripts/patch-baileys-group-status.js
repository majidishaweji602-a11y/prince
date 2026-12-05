// Route every WhatsApp top-level status stanza through Baileys' normal message
// decrypt/upsert pipeline. Personal statuses are required by auto-view/auto-like;
// group statuses use the same path so group-status moderation keeps working.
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

// Remove any previous CB:status listener before installing the known-good
// upstream-style handler. This makes postinstall safe to run more than once.
source = source.replace(
  /\\n\\s*ws\\.on\\('CB:status',[\\s\\S]*?\\n\\s*\\}\\);(?=\\n)/g,
  ''
)

const anchor = `    ws.on('CB:message', async (node) => {
        await processNode('message', node, 'processing message', handleMessage);
    });`

const handler = `${anchor}
    // WhatsApp personal and group statuses arrive as top-level <status> stanzas.
    // Process both as messages so Baileys decrypts them and emits messages.upsert.
    ws.on('CB:status', async (node) => {
        await processNode('message', node, 'processing status', handleMessage);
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
if ((source.match(/ws\\.on\\('CB:status'/g) || []).length !== 1) {
  throw new Error('[baileys status patch] Expected exactly one CB:status listener.')
}

await writeFile(target, source, 'utf8')
console.log('[baileys status patch] personal + group status decrypt/upsert handler enabled.')
