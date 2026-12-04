// Patch RennZSync Baileys' missing top-level <status> stanza support.
// Group status stanzas carry normal sender-key encrypted payloads and must pass
// through Baileys' decrypt/upsert pipeline. Other status stanzas are ACKed.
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

const packageRoot = dirname(dirname(entry))
const target = join(packageRoot, 'lib', 'Socket', 'messages-recv.js')
let source = await readFile(target, 'utf8')

// Baileys already imports isJidGroup and getBinaryNodeChild in this file.
const offlineAnchor = "        ['message', handleMessage],\n        ['call', handleCall],"
const offlineReplacement = "        ['message', handleMessage],\n        ['status', handleStatus],\n        ['call', handleCall],"

const statusHandler = `    // Top-level <status> can carry group-status messages encrypted with sender keys.
    // Route those through handleMessage; ACK other status stanzas without dropping the queue.
    const handleStatus = async (node) => {
        try {
            if (isJidGroup(node.attrs.from) && getBinaryNodeChild(node, 'enc')) {
                await handleMessage(node);
            }
            else {
                await sendMessageAck(node);
            }
        }
        catch (error) {
            onUnexpectedError(error, 'handling status stanza');
        }
    };
`

if (!source.includes('const handleStatus = async (node) =>')) {
  if (!source.includes(offlineAnchor)) {
    throw new Error('[baileys status patch] Offline processor anchor not found; refusing unsafe patch.')
  }
  // Define the handler immediately before the offline processor map.
  source = source.replace('    const offlineNodeProcessor = makeOfflineNodeProcessor(', statusHandler + '    const offlineNodeProcessor = makeOfflineNodeProcessor(')
  if (!source.includes(offlineReplacement)) {
    if (!source.includes(offlineAnchor)) {
      throw new Error('[baileys status patch] Offline status-map anchor not found.')
    }
    source = source.replace(offlineAnchor, offlineReplacement)
  }
}

const listenerAnchor = `    ws.on('CB:message', async (node) => {
        await processNode('message', node, 'processing message', handleMessage);
    });`
const listener = `${listenerAnchor}
    ws.on('CB:status', async (node) => {
        await processNode('status', node, 'handling status stanza', handleStatus);
    });`

if (!source.includes("ws.on('CB:status'")) {
  if (!source.includes(listenerAnchor)) {
    throw new Error('[baileys status patch] CB:message listener anchor not found; refusing unsafe patch.')
  }
  source = source.replace(listenerAnchor, listener)
}

if (!source.includes("['status', handleStatus]") || !source.includes("ws.on('CB:status'")) {
  throw new Error('[baileys status patch] Patch verification failed.')
}

await writeFile(target, source, 'utf8')
console.log('[baileys status patch] group-status decrypt/upsert and status ACK routing enabled.')
