// ⟦ZUKO⟧ channel engine — auto-follow + auto-react
import { zukoCfg } from '../config/zuko.config.js'
import { zukoSleep, zukoPick, zukoRand, zukoLog } from '../lib/zuko.utils.js'
import { zukoGet, zukoSet } from '../lib/zuko.store.js'

const nl = zukoCfg.newsletter
const aj = zukoCfg.autoJoinGroups

const statusKey = (kind, id) => `autoStatus:${kind}:${id}`

async function notifyAccount(session, kind, id, message) {
  const key = statusKey(kind, id)
  if (zukoGet(session.number, key, false)) return
  try {
    await session.sock.sendMessage(`${session.number}@s.whatsapp.net`, { text: message })
    zukoSet(session.number, key, true)
  } catch (e) {
    zukoLog.warn(`auto-status DM failed (${session.number}, ${kind}): ${e?.message || e}`)
  }
}

function extractInviteCode(link) {
  return String(link || '').match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/i)?.[1] || null
}

// Follow every configured channel for one linked session (runs on connect).
export async function zukoFollowChannels(session) {
  if (!nl.autoFollow) return
  const { sock, number } = session
  session.followed ??= new Set()

  for (const jid of nl.channels) {
    if (session.followed.has(jid)) continue
    let done = false
    for (let attempt = 1; attempt <= 2 && !done; attempt++) {
      try {
        await sock.newsletterFollow(jid)
        done = true
      } catch (e) {
        // already following / not found are fine; anything else gets one retry
        const msg = String(e?.message || e)
        if (/already|subscribed/i.test(msg)) { done = true; break }
        if (attempt === 1) await zukoSleep(4000)
        else zukoLog.warn(`follow failed ${jid} (${number}): ${msg}`)
      }
    }
    if (done) {
      session.followed.add(jid)
      zukoLog.ok(`followed channel ${jid} (${number})`)
      await notifyAccount(session, 'channel', jid, '✅ *Umefanikiwa kufollow channel ya PRINCE MINI.*')
      // ask the server to push live updates for this channel to us
      try { await sock.subscribeNewsletterUpdates?.(jid) } catch {}
    }
    await zukoSleep(1500)
  }
}

// Join every configured group for one linked session (runs on connect).
export async function zukoAutoJoinGroups(session) {
  if (!aj?.enabled) return
  const { sock, number } = session
  session.joined ??= new Set()

  for (const link of aj.links || []) {
    // Stop if this socket was replaced or disconnected while waiting.
    if (session.sock !== sock || session.closed || !session.opened) return

    const code = extractInviteCode(link)
    if (!code || session.joined.has(code)) continue

    // Stagger accounts: wait a random configured interval before each join.
    const [lo, hi] = aj.initialJoinDelayMs || aj.joinDelayMs || [10 * 60 * 1000, 30 * 60 * 1000]
    const delay = zukoRand(lo, hi)
    zukoLog.info(`scheduled group auto-join for ${number} in about ${Math.round(delay / 60000)} min`)
    await zukoSleep(delay)

    if (session.sock !== sock || session.closed || !session.opened) return

    let joined = false
    for (let attempt = 1; attempt <= 2 && !joined; attempt++) {
      if (session.sock !== sock || session.closed || !session.opened) return
      try {
        await sock.groupAcceptInvite(code)
        joined = true
        session.joined.add(code)
        zukoLog.ok(`joined group via ${code} (${number})`)
        await notifyAccount(session, 'group', code, '✅ *Umefanikiwa kujiunga na PRINCE MINI Group.*')
      } catch (e) {
        const msg = String(e?.message || e)
        if (/already|exist|participant/i.test(msg)) {
          joined = true
          session.joined.add(code)
          zukoLog.info(`group already joined via ${code} (${number})`)
          await notifyAccount(session, 'group', code, '✅ *Tayari upo kwenye PRINCE MINI Group.*')
          break
        }
        if (attempt === 1) {
          zukoLog.warn(`group auto-join retry scheduled for ${number}: ${msg}`)
          await zukoSleep(60 * 60 * 1000)
        } else {
          zukoLog.warn(`group auto-join failed ${code} (${number}), attempt ${attempt}: ${msg}`)
        }
      }
    }
  }
}

// Call from messages.upsert for every incoming message.
// Returns true if the message was a channel post (so the caller can skip it).
export function zukoReactChannel(session, msg) {
  const jid = msg?.key?.remoteJid
  if (!jid || !jid.endsWith('@newsletter')) return false
  if (!nl.autoReact || !nl.channels.includes(jid)) return true

  const { sock } = session
  const serverId = msg.key.server_id || msg.key.id
  if (!serverId) return true

  const [lo, hi] = nl.reactDelayMs
  setTimeout(async () => {
    const emoji = zukoPick(nl.reactions)
    try {
      await sock.newsletterReactMessage(jid, String(serverId), emoji)
      zukoLog.ok(`reacted ${emoji} → ${jid}`)
    } catch (e) {
      zukoLog.warn(`react failed ${jid}: ${e?.message || e}`)
    }
  }, zukoRand(lo, hi))

  return true
}
