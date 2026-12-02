// ⟦ZUKO⟧ .vv — reveal a replied view-once (or ordinary) photo/video/voice note/document.
// Owner only: the media is sent to the account owner's own DM, never into the chat.
// Patched: logs the REAL download error, retries via WhatsApp media re-upload when the CDN link expired (404/410).
import { zukoQuoted, zukoCtx, zukoDownload, zukoUnwrap } from '../lib/zuko.admin.js'
import { zukoLog } from '../lib/zuko.utils.js'

const MEDIA_RE = /^(image|video|audio|sticker|document)Message$/

function payloadFor(type, content, buffer) {
  switch (type) {
    case 'imageMessage': return { image: buffer, caption: content.caption || '' }
    case 'videoMessage': return { video: buffer, caption: content.caption || '', mimetype: content.mimetype || 'video/mp4' }
    case 'audioMessage': return { audio: buffer, mimetype: content.mimetype || 'audio/ogg; codecs=opus', ptt: !!content.ptt }
    case 'stickerMessage': return { sticker: buffer }
    default: return { document: buffer, mimetype: content.mimetype || 'application/octet-stream', fileName: content.fileName || 'file' }
  }
}

// 1st try: plain download. 2nd try: ask WhatsApp to re-upload the media, then download again.
async function fetchMedia(z, q) {
  // 0th try: the ORIGINAL message from the handler's cache. WhatsApp strips url/mediaKey from the
  // quoted copy of a view-once, so downloading the quote alone fails — the cached original still has them.
  try {
    const sid = zukoCtx(z)?.stanzaId
    const cached = sid && globalThis.__zukoRecentMessages?.get(`${z.session.number}:${z.jid}:${sid}`)
    if (cached?.message) {
      const dl = await zukoDownload(zukoUnwrap(cached.message))
      if (dl?.buffer?.length) return dl
    }
  } catch (e0) { zukoLog.warn(`vv cache download failed: ${e0?.message || e0}`) }
  try {
    return await zukoDownload(q)
  } catch (e1) {
    zukoLog.warn(`vv download (plain) failed: ${e1?.message || e1}`)
    const type = Object.keys(q).find((k) => MEDIA_RE.test(k))
    const inner = type && q[type]
    if (!inner?.mediaKey) throw new Error('no mediaKey in quoted message (WhatsApp stripped it)')

    const ctx = zukoCtx(z) || {}
    const fake = {
      key: {
        remoteJid: z.jid,
        id: ctx.stanzaId,
        fromMe: !!ctx.participant && String(ctx.participant).split('@')[0].split(':')[0] === String(z.sock.user?.id || '').split(':')[0].split('@')[0],
        participant: ctx.participant
      },
      message: q
    }
    const { downloadMediaMessage } = await import('@rennzsync/baileys')
    const buffer = await downloadMediaMessage(
      fake, 'buffer', {},
      { logger: undefined, reuploadRequest: z.sock.updateMediaMessage }
    )
    return { buffer, type, content: inner }
  }
}

export default {
  name: 'vv',
  aliases: ['viewonce', 'reveal'],
  owner: true,
  desc: 'Reveal a view-once message (sent to your DM)',
  async run(z) {
    const q = zukoQuoted(z)
    if (!q) return z.reply('Reply to a view-once photo, video or voice note.\n(Tip: reply with just 🌚 to get it silently in your DM.)')

    let media
    try { media = await fetchMedia(z, q) }
    catch (e) {
      zukoLog.warn(`vv download: ${e?.stack || e?.message || e}`)
      return z.reply(`❌ Could not download that media.\nReason: ${e?.message || 'unknown'}`)
    }
    if (!media?.buffer?.length) return z.reply('❌ Reply to a photo, video, voice note or document.')

    // always to the linked account's own chat, resolved from the socket (works even when the sender shows as a LID)
    const me = String(z.sock.user?.id || '').split(':')[0].split('@')[0]
    const dest = /^\d+$/.test(me) ? `${me}@s.whatsapp.net` : z.jid
    try {
      await z.sock.sendMessage(dest, payloadFor(media.type, media.content, media.buffer))
      if (dest !== z.jid) await z.reply('✅ Sent to your DM.')
    } catch (e) {
      zukoLog.warn(`vv send: ${e.message}`)
      await z.reply(`❌ Failed: ${e.message || 'send error'}`)
    }
  }
}
