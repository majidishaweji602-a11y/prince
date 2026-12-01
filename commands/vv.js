// ⟦ZUKO⟧ .vv — reveal a replied view-once (or ordinary) photo/video/voice note/document.
// Owner only: the media is sent to the account owner's own DM, never into the chat.
import { zukoQuoted, zukoDownload } from '../lib/zuko.admin.js'
import { zukoLog } from '../lib/zuko.utils.js'

function payloadFor(type, content, buffer) {
  switch (type) {
    case 'imageMessage': return { image: buffer, caption: content.caption || '' }
    case 'videoMessage': return { video: buffer, caption: content.caption || '', mimetype: content.mimetype || 'video/mp4' }
    case 'audioMessage': return { audio: buffer, mimetype: content.mimetype || 'audio/ogg; codecs=opus', ptt: !!content.ptt }
    case 'stickerMessage': return { sticker: buffer }
    default: return { document: buffer, mimetype: content.mimetype || 'application/octet-stream', fileName: content.fileName || 'file' }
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
    try { media = await zukoDownload(q) }
    catch (e) {
      zukoLog.warn(`vv download: ${e.message}`)
      return z.reply('❌ Could not download that media (it may have expired or already been opened).')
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
