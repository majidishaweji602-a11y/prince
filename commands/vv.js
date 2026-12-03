
// ⟦PRINCE MINI⟧ .vv — send replied media to the linked account owner's DM.
import { zukoQuoted, zukoCtx, zukoDownload, zukoUnwrap } from '../lib/zuko.admin.js'
import { zukoLog } from '../lib/zuko.utils.js'

const MEDIA_RE = /^(image|video|audio|sticker|document)Message$/

function payloadFor(type, content, buffer) {
  switch (type) {
    case 'imageMessage':
      return content.caption
        ? { image: buffer, caption: content.caption }
        : { image: buffer }

    case 'videoMessage':
      return {
        video: buffer,
        ...(content.caption ? { caption: content.caption } : {}),
        mimetype: content.mimetype || 'video/mp4'
      }

    case 'audioMessage':
      return {
        audio: buffer,
        mimetype: content.mimetype || 'audio/ogg; codecs=opus',
        ptt: !!content.ptt
      }

    case 'stickerMessage':
      return { sticker: buffer }

    default:
      return {
        document: buffer,
        mimetype: content.mimetype || 'application/octet-stream',
        fileName: content.fileName || 'file'
      }
  }
}

async function fetchMedia(z, quoted) {
  const ctx = zukoCtx(z) || {}
  const stanzaId = ctx.stanzaId

  // First try the original message cached by the handler.
  const cacheKey = stanzaId
    ? `${z.session.number}:${z.jid}:${stanzaId}`
    : null

  const cached = cacheKey &&
    globalThis.__zukoRecentMessages?.get(cacheKey)

  if (cached?.message) {
    try {
      const original = zukoUnwrap(cached.message)
      const media = await zukoDownload(original)

      if (media?.buffer?.length) return media
    } catch (e) {
      zukoLog.warn(`vv cached media download failed: ${e?.message || e}`)
    }
  }

  // Second try: download the quoted message.
  try {
    const media = await zukoDownload(quoted)
    if (media?.buffer?.length) return media
  } catch (e) {
    zukoLog.warn(`vv quoted media download failed: ${e?.message || e}`)
  }

  // Last attempt: use WhatsApp's re-upload mechanism.
  const type = Object.keys(quoted || {}).find((k) => MEDIA_RE.test(k))
  const inner = type && quoted[type]

  if (!type || !inner?.mediaKey || !stanzaId) {
    throw new Error(
      'Original media metadata is missing. Reply directly to the original media message.'
    )
  }

  const fake = {
    key: {
      remoteJid: z.jid,
      id: stanzaId,
      fromMe: false,
      participant: ctx.participant
    },
    message: quoted
  }

  const { downloadMediaMessage } = await import('@rennzsync/baileys')

  const buffer = await downloadMediaMessage(
    fake,
    'buffer',
    {},
    {
      logger: undefined,
      reuploadRequest: z.sock.updateMediaMessage
    }
  )

  return { buffer, type, content: inner }
}

export default {
  name: 'vv',
  aliases: ['viewonce', 'reveal'],
  owner: true,
  desc: 'Send replied media to the linked account owner DM',

  async run(z) {
    const quoted = zukoQuoted(z)

    if (!quoted) {
      return z.reply(
        'Reply to a photo, video, voice note or document, then use .vv.'
      )
    }

    let media

    try {
      media = await fetchMedia(z, quoted)
    } catch (e) {
      zukoLog.warn(`vv download failed: ${e?.stack || e?.message || e}`)

      return z.reply(
        `❌ Could not download media.\nReason: ${e?.message || 'unknown'}`
      )
    }

    if (!media?.buffer?.length) {
      return z.reply('❌ No downloadable media found in that message.')
    }

    // Use the linked session's phone number as the DM destination.
    const number = String(z.session?.number || '').replace(/\D/g, '')

    if (!number) {
      return z.reply('❌ Could not identify this bot session phone number.')
    }

    const destination = `${number}@s.whatsapp.net`

    try {
      await z.sock.sendMessage(
        destination,
        payloadFor(media.type, media.content, media.buffer)
      )

      if (destination !== z.jid) {
        await z.reply('✅ Media sent to your WhatsApp DM.')
      }
    } catch (e) {
      zukoLog.warn(`vv send failed: ${e?.stack || e?.message || e}`)

      await z.reply(
        `❌ Failed to send media.\nReason: ${e?.message || 'send error'}`
      )
    }
  }
}
