// Applies the missing group-status stanza route to the installed RennZSync Baileys build.
// Fail loudly if upstream changes its receive-handler layout.
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
let entry
try {
  entry = require.resolve('@rennzsync/baileys')
} catch {
  console.log('[group-status patch] @rennzsync/baileys not installed; skipping.')
  process.exit(0)
}

const packageRoot = dirname(dirname(entry))
const target = join(packageRoot, 'lib', 'Socket', 'messages-recv.js')
let source
try {
  source = await readFile(target, 'utf8')
} catch (error) {
  throw new Error(`[group-status patch] Cannot read ${target}: ${error.message}`)
}

if (source.includes("ws.on('CB:status'")) {
  console.log('[group-status patch] status stanza handler already present.')
  process.exit(0)
}

const anchor = `    ws.on('CB:message', async (node) => {
        await processNode('message', node, 'processing message', handleMessage);
    });`

if (!source.includes(anchor)) {
  throw new Error('[group-status patch] Baileys receive handler changed; refusing to apply an unsafe patch.')
}

const insertion = `${anchor}
    // Group statuses arrive in a top-level <status> stanza, not <message>.
    // Route the encrypted payload through Baileys' normal decrypt/ack/upsert pipeline.
    ws.on('CB:status', async (node) => {
        const messageNode = { ...node, tag: 'message' };
        await processNode('message', messageNode, 'processing group status', handleMessage);
    });`

source = source.replace(anchor, insertion)
await writeFile(target, source, 'utf8')
console.log('[group-status patch] enabled CB:status -> messages.upsert routing.')
