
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

// Find the ORIGINAL message the handler cached. Match by chat+id first; if the chat id differs in form
// (LID vs phone number) fall back to the message id alone.
function findCached(z, stanzaId) {
  const map = globalThis.__zukoRecentMessages
  if (!map || !stanzaId) return null

  const exact = map.get(`${z.session.number}:${z.jid}:${stanzaId}`)
  if (exact) return exact

  const prefix = `${z.session.number}:`
  const suffix = `:${stanzaId}`
  for (const [k, v] of map) {
    if (k.startsWith(prefix) && k.endsWith(suffix)) return v
  }
  return null
}

const describe = (content) => {
  const t = content && Object.keys(content).find((k) => MEDIA_RE.test(k))
  if (!t) return 'no-media'
  const m = content[t]
  return `${t.replace('Message', '')} url=${m.url ? 'Y' : 'N'} path=${m.directPath ? 'Y' : 'N'} key=${m.mediaKey ? 'Y' : 'N'}`
}

async function fetchMedia(z, quoted) {
  const ctx = zukoCtx(z) || {}
  const stanzaId = ctx.stanzaId
  const cached = findCached(z, stanzaId)
  const original = cached?.message ? zukoUnwrap(cached.message) : null

  const debug = `[cache=${cached ? 'HIT' : 'MISS'} size=${globalThis.__zukoRecentMessages?.size ?? 0} ` +
    `orig=${original ? describe(original) : '-'} quoted=${describe(zukoUnwrap(quoted))}]`

  // 1) original message from the cache (has url/mediaKey even for view-once)
  if (original) {
    try {
      const media = await zukoDownload(original)
      if (media?.buffer?.length) return media
    } catch (e) {
      zukoLog.warn(`vv cached media download failed: ${e?.message || e} ${debug}`)
    }
  }

  // 2) the quoted copy
  const q = zukoUnwrap(quoted)
  try {
    const media = await zukoDownload(q)
    if (media?.buffer?.length) return media
  } catch (e) {
    zukoLog.warn(`vv quoted media download failed: ${e?.message || e} ${debug}`)
  }

  // 3) ask WhatsApp to re-upload the media (works when the CDN link expired)
  const source = original || q
  const type = Object.keys(source || {}).find((k) => MEDIA_RE.test(k))
  const inner = type && source[type]

  if (!type || !inner?.mediaKey) {
    throw new Error(`Original media metadata is missing. ${debug}`)
  }

  const fake = {
    key: cached?.key || { remoteJid: z.jid, id: stanzaId, fromMe: false, participant: ctx.participant },
    message: source
  }

  try {
    const { downloadMediaMessage } = await import('@rennzsync/baileys')
    const buffer = await downloadMediaMessage(fake, 'buffer', {}, {
      logger: undefined,
      reuploadRequest: z.sock.updateMediaMessage
    })
    return { buffer, type, content: inner }
  } catch (e) {
    throw new Error(`${e?.message || e} ${debug}`)
  }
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
