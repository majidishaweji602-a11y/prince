// Applies the missing group-status stanza route to the installed RennZSync Baileys build.
// This is deliberately strict: if upstream changes its handler layout, fail installation
// instead of silently running antigroupstatus without receiving those status posts.
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
let packageJson
try {
  packageJson = require.resolve('@rennzsync/baileys/package.json')
} catch {
  console.log('[group-status patch] @rennzsync/baileys not installed; skipping.')
  process.exit(0)
}

const target = packageJson.replace(/package\.json$/, 'lib/Socket/messages-recv.js')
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
