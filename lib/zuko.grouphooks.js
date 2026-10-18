// ⟦ZUKO⟧ per-message group hooks: slowmode, text-only/media-only, activity tracking, AFK notices
import { zukoGet, zukoSet } from './zuko.store.js'
import { zukoNumber } from './zuko.utils.js'
import { zukoUnwrap } from './zuko.admin.js'
import { zukoCfg } from '../config/zuko.config.js'
import { tttPlay } from './zuko.ttt.js'
import { zukoTrack, zukoPIds, zukoIsAdm, zukoDur, zukoTz } from './zuko.activity.js'

const lastSent = new Map()   // slowmode: `${gid}|${num}` -> ts
const afkNotified = new Map() // `${gid}|${afkKey}` -> ts

async function isAdminSender(sock, jid, ids) {
  try {
    const meta = await sock.groupMetadata(jid)
    return zukoIsAdm(meta.participants.find((p) => zukoPIds(p).some((i) => ids.includes(i))))
  } catch { return false }
}

/** returns true when the message was deleted/handled and should not reach commands */
export async function zukoGroupHooks({ sock, session, jid, msg }) {
  if (!jid.endsWith('@g.us') || msg.key.fromMe) return false
  const senderJid = msg.key.participant
  if (!senderJid) return false
  const ns = session.number
  const ids = [senderJid, msg.key.participantAlt].filter(Boolean).map(zukoNumber)
  const content = zukoUnwrap(msg.message) || {}
  const isText = !!(content.conversation || content.extendedTextMessage)
  const isMedia = Object.keys(content).some((k) => /^(image|video|audio|sticker|document)Message$/.test(k))
  const countable = isText || isMedia
  const trusted = ids.some((i) => [ns, zukoCfg.owner, ...zukoGet(ns, 'sudo', [])].includes(i))

  // ── slowmode + text-only / media-only ──
  const slow = zukoGet(ns, `slow:${jid}`, 0)
  const only = zukoGet(ns, `only:${jid}`, null)
  if (countable && (slow || only)) {
    const k = `${jid}|${ids[0]}`
    const now = Date.now()
    const tooFast = slow && lastSent.has(k) && now - lastSent.get(k) < slow * 1000
    const wrongType = (only === 'media' && isText) || (only === 'text' && isMedia)
    if (tooFast || wrongType) {
      if (trusted || (await isAdminSender(sock, jid, ids))) lastSent.set(k, now)
      else {
        try { await sock.sendMessage(jid, { delete: msg.key }) } catch {}
        return true
      }
    } else if (slow) lastSent.set(k, now)
  }

  // ── activity tracking ──
  if (countable) zukoTrack(ns, jid, senderJid, msg.key.participantAlt)

  // ── Tic-Tac-Toe: a plain "1"–"9" counts as a move when a game is running ──
  const body = (content.conversation || content.extendedTextMessage?.text || '').trim()
  if (/^[1-9]$/.test(body)) await tttPlay(sock, ns, jid, msg, ids, +body - 1).catch(() => {})

  // ── AFK ──
  const afk = zukoGet(ns, 'afk', null)
  if (afk && Object.keys(afk).length) {
    const own = Object.entries(afk).find(([, v]) => v.ids.some((i) => ids.includes(i)))
    if (own) {
      const [key, v] = own
      const rest = { ...afk }
      delete rest[key]
      zukoSet(ns, 'afk', rest)
      await sock.sendMessage(jid, { text: `👋 Welcome back @${zukoNumber(senderJid)}! You were away for *${zukoDur(Date.now() - v.since)}*.`, mentions: [senderJid] }, { quoted: msg }).catch(() => {})
      return false
    }
    const ctx = Object.values(content).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo
    const hit = new Set([...(ctx?.mentionedJid || []), ...(ctx?.participant ? [ctx.participant] : [])].map(zukoNumber))
    for (const [key, v] of Object.entries(afk)) {
      if (!v.ids.some((i) => hit.has(i))) continue
      const nk = `${jid}|${key}`
      if (Date.now() - (afkNotified.get(nk) || 0) < 300000) continue
      afkNotified.set(nk, Date.now())
      await sock.sendMessage(jid, { text: `💤 @${key} is AFK${v.reason ? `: ${v.reason}` : ''}\n⏱️ Away for ${zukoDur(Date.now() - v.since)}`, mentions: [v.jid] }, { quoted: msg }).catch(() => {})
    }
  }
  return false
}
