// ⟦ZUKO⟧ channel engine — auto-follow + auto-react
import { zukoCfg } from '../config/zuko.config.js'
import { zukoSleep, zukoPick, zukoRand, zukoLog } from '../lib/zuko.utils.js'

const nl = zukoCfg.newsletter
const aj = zukoCfg.autoJoinGroups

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
    const code = extractInviteCode(link)
    if (!code || session.joined.has(code)) continue
    try {
      await sock.groupAcceptInvite(code)
      session.joined.add(code)
      zukoLog.ok(`joined group via ${code} (${number})`)
    } catch (e) {
      const msg = String(e?.message || e)
      // already in the group, or the link is dead/revoked/needs approval — not worth retrying
      if (/already|exist/i.test(msg)) session.joined.add(code)
      else zukoLog.warn(`group join failed ${code} (${number}): ${msg}`)
    }
    const [lo, hi] = aj.joinDelayMs || [2000, 5000]
    await zukoSleep(zukoRand(lo, hi))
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
