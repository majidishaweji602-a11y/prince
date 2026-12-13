// ⟦ZUKO⟧ shared helpers for group/admin/media commands
import { zukoNumber, zukoLog } from './zuko.utils.js'

const pIds = (p) => [p.id, p.phoneNumber, p.lid].filter(Boolean).map(zukoNumber)
const isAdm = (p) => p?.admin === 'admin' || p?.admin === 'superadmin'

// peel ephemeral / view-once wrappers
export function zukoUnwrap(m) {
  let cur = m
  for (let i = 0; i < 5 && cur; i++) {
    const inner = cur.ephemeralMessage?.message || cur.viewOnceMessage?.message ||
      cur.viewOnceMessageV2?.message || cur.viewOnceMessageV2Extension?.message ||
      cur.documentWithCaptionMessage?.message
    if (!inner) break
    cur = inner
  }
  return cur
}

// contextInfo of the command message (works for text, image captions, etc.)
export function zukoCtx(z) {
  const m = zukoUnwrap(z.msg.message) || {}
  return Object.values(m).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo
}

// the message the command replied to (unwrapped), or null
export function zukoQuoted(z) {
  const q = zukoCtx(z)?.quotedMessage
  return q ? zukoUnwrap(q) : null
}

// members mentioned in the command or replied to
export function zukoTargets(z) {
  const c = zukoCtx(z)
  return [...new Set([...(c?.mentionedJid || []), ...(c?.participant ? [c.participant] : [])])]
}

// group metadata + whether the sender is an admin (z.isAdmin / z.groupMeta are filled in by the handler before each command)
export async function zukoGroup(z) {
  const meta = z.groupMeta || await z.sock.groupMetadata(z.jid)
  if (typeof z.isAdmin === 'boolean') return { meta, senderAdmin: z.isAdmin, isAdm }
  const sender = zukoNumber(z.sender)
  const senderP = meta.participants.find((p) => pIds(p).includes(sender))
  return { meta, senderAdmin: z.isOwner || isAdm(senderP), isAdm }
}

// standard guard: group only + sender admin. The bot's own admin status is NOT pre-checked — WhatsApp decides. Returns the group info or null.
export async function zukoGuard(z) {
  if (!z.isGroup) { await z.reply('👥 Groups only.'); return null }
  const g = await zukoGroup(z)
  if (!g.senderAdmin) { await z.reply('⛔ Group admins only.'); return null }
  return g
}

// download any media message → { buffer, type, content }
export async function zukoDownload(content) {
  const type = content && Object.keys(content).find((k) => /^(image|video|audio|sticker|document)Message$/.test(k))
  if (!type) {
    zukoLog.info?.('[vv-debug] no supported media message found after unwrap')
    return null
  }
  const media = content[type]
  zukoLog.info?.(`[vv-debug] download start type=${type} url=${!!media?.url} directPath=${!!media?.directPath} mediaKey=${!!media?.mediaKey}`)
  try {
    const { downloadContentFromMessage } = await import('@rennzsync/baileys')
    const stream = await downloadContentFromMessage(media, type.replace('Message', '').toLowerCase())
    const chunks = []
    for await (const c of stream) chunks.push(c)
    const buffer = Buffer.concat(chunks)
    zukoLog.info?.(`[vv-debug] download success type=${type} bytes=${buffer.length}`)
    return { buffer, type, content: media }
  } catch (e) {
    zukoLog.warn(`[vv-debug] download failed type=${type} url=${!!media?.url} directPath=${!!media?.directPath} error=${e?.name || 'Error'}`)
    throw e
  }
}

// media from the replied message, or from the command message itself (image + caption)
export async function zukoGetMedia(z) {
  const quoted = zukoQuoted(z)
  const src = quoted || zukoUnwrap(z.msg.message)
  const keys = src && Object.keys(src).filter((k) => /^(image|video|audio|sticker|document)Message$/.test(k))
  zukoLog.info?.(`[vv-debug] source=${quoted ? 'quoted' : 'command'} messageKeys=${keys?.join(',') || 'none'}`)
  return zukoDownload(src)
}

export const zukoHttp = async (url, opts = {}) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), ...opts })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r
}
