// Patches @rennzsync/baileys (based on Baileys 7.0.0-rc14) so it receives contacts' status updates.
//
// WhatsApp now delivers statuses as a top-level <status> stanza instead of a <message> to status@broadcast.
// Baileys <= 7.0.0 has no handler for it, so statuses never reach `messages.upsert` (auto view/like status
// can't work) and the stanza is never acked. Fixed upstream in Baileys 7.0.1 (WhiskeySockets/Baileys#2958);
// this script applies the same change to the installed fork. It is idempotent and never fails the install.
const fs = require('fs')
const path = require('path')

const file = path.join(__dirname, '..', 'node_modules', '@rennzsync', 'baileys', 'lib', 'Socket', 'messages-recv.js')

try {
  if (!fs.existsSync(file)) {
    console.log('[patch-baileys] messages-recv.js not found, skipping')
    process.exit(0)
  }

  const src = fs.readFileSync(file, 'utf8')
  if (src.includes("ws.on('CB:status'")) {
    console.log('[patch-baileys] already patched')
    process.exit(0)
  }

  const anchor = "    ws.on('CB:message', async (node) => {"
  if (!src.includes(anchor)) {
    console.log('[patch-baileys] anchor not found (library changed?), skipping')
    process.exit(0)
  }

  const patch =
`    // WhatsApp delivers contacts' status updates as a <status> stanza shaped like a status@broadcast <message>.
    // Until it is acked the server stops delivering the offline backlog and holds every live message queued behind it.
    ws.on('CB:status', async (node) => {
        await processNode('message', node, 'processing status', handleMessage);
    });
`
  fs.writeFileSync(file, src.replace(anchor, patch + anchor))
  console.log('[patch-baileys] added CB:status handler')
} catch (e) {
  console.log('[patch-baileys] failed (ignored):', e.message)
}
