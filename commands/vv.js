// ⟦PRINCE MINI⟧ .vv — recover replied media and deliver it to the linked account owner's DM.
import { zukoCtx, zukoDownload, zukoUnwrap } from '../lib/zuko.admin.js'
import { zukoLog } from '../lib/zuko.utils.js'

const MEDIA_RE = /^(image|video|audio|sticker|document)Message$/

function payloadFor(type, content, buffer) {
  switch (type) {
    case 'imageMessage':
      return { image: buffer, ...(content.caption ? { caption: content.caption } : {}) }
    case 'videoMessage':
      return { video: buffer, ...(content.caption ? { caption: content.caption } : {}), mimetype: content.mimetype || 'video/mp4' }
    case 'audioMessage':
      return { audio: buffer, mimetype: content.mimetype || 'audio/ogg; codecs=opus', ptt: !!content.ptt }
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

// Preserve the original WebMessageInfo and its view-once wrapper for re-upload.
function findCached(z, stanzaId) {
  const map = globalThis.__zukoRecentMessages
  if (!map || !stanzaId) return null
  const exact = map.get(String(z.session.number) + ':' + z.jid + ':' + stanzaId)
  if (exact) return exact
  const prefix = String(z.session.number) + ':'
  const suffix = ':' + stanzaId
  for (const [key, value] of map) {
    if (key.startsWith(prefix) && key.endsWith(suffix)) return value
  }
  return null
}

function mediaInfo(message) {
  const content = zukoUnwrap(message) || {}
  const type = Object.keys(content).find((key) => MEDIA_RE.test(key))
  return type ? { content: content[type], type } : null
}

async function downloadFromMessage(sock, message, info) {
  const downloadMediaMessage = sock.downloadMediaMessage || (await import('@rennzsync/baileys')).downloadMediaMessage
  if (typeof downloadMediaMessage !== 'function') {
    throw new Error('Baileys downloadMediaMessage helper is unavailable')
  }

  const context = {
    logger: { info: () => {}, warn: () => {}, error: () => {} },
    reuploadRequest: sock.updateMediaMessage
  }

  try {
    return await downloadMediaMessage(message, 'buffer', {}, context)
  } catch (firstError) {
    // thumbnailDirectPath is a thumbnail locator, not the actual media path.
    // When the real URL/directPath is missing, ask Baileys to refresh the message.
    const media = info?.content
    if (
      !media?.url &&
      !media?.directPath &&
      media?.mediaKey &&
      typeof sock.updateMediaMessage === 'function'
    ) {
      const refreshed = await sock.updateMediaMessage(message)
      if (refreshed?.message) {
        return downloadMediaMessage(refreshed, 'buffer', {}, context)
      }
    }
    throw firstError
  }
}

async function fetchMedia(z, quoted) {
  const ctx = zukoCtx(z) || {}
  const stanzaId = ctx.stanzaId
  const cached = findCached(z, stanzaId)
  const rawQuoted = ctx.quotedMessage || quoted
  const candidates = []
  if (cached?.message) candidates.push(cached)
  if (rawQuoted) {
    candidates.push({
      key: cached?.key || {
        remoteJid: z.jid,
        id: stanzaId || 'quoted-view-once',
        fromMe: false,
        participant: ctx.participant
      },
      message: rawQuoted
    })
  }

  let lastError
  for (const candidate of candidates) {
    const info = mediaInfo(candidate.message)
    if (!info) continue
    try {
      const buffer = await downloadFromMessage(z.sock, candidate, info)
      if (Buffer.isBuffer(buffer) && buffer.length) {
        return { buffer, type: info.type, content: info.content }
      }
      throw new Error('Baileys returned an empty media buffer')
    } catch (error) {
      lastError = error
      zukoLog.warn('vv full-message download failed: ' + (error?.message || error))
    }
  }

  const source = candidates.map((item) => mediaInfo(item.message)).find(Boolean)
  if (source && (source.content?.url || source.content?.directPath)) {
    try {
      const media = await zukoDownload({ [source.type]: source.content })
      if (media?.buffer?.length) return media
    } catch (error) {
      lastError = error
    }
  }

  if (!source) throw new Error('No image, video, audio, sticker or document was found in the replied message.')
  throw new Error(lastError?.message || 'WhatsApp could not re-upload this media. It may already be expired or unavailable.')
}

export default {
  name: 'vv',
  aliases: ['viewonce', 'reveal'],
  owner: true,
  desc: 'Send replied media to the linked account owner DM',

  async run(z) {
    const ctx = zukoCtx(z) || {}
    const quoted = ctx.quotedMessage ? zukoUnwrap(ctx.quotedMessage) : null
    if (!quoted) {
      return z.reply('Reply to a photo, video, voice note, sticker or document, then use .vv.')
    }

    let media
    try {
      media = await fetchMedia(z, quoted)
    } catch (error) {
      zukoLog.warn('vv download failed: ' + (error?.stack || error?.message || error))
      return z.reply('❌ Could not download media.\nReason: ' + (error?.message || 'unknown'))
    }

    if (!media?.buffer?.length) {
      return z.reply('❌ No downloadable media found in that message.')
    }

    const number = String(z.session?.number || '').replace(/[^0-9]/g, '')
    if (!number) return z.reply('❌ Could not identify this bot session phone number.')

    const destination = number + '@s.whatsapp.net'
    try {
      await z.sock.sendMessage(destination, payloadFor(media.type, media.content, media.buffer))
      if (destination !== z.jid) await z.reply('✅ Media sent to your WhatsApp DM.')
    } catch (error) {
      zukoLog.warn('vv send failed: ' + (error?.stack || error?.message || error))
      await z.reply('❌ Failed to send media.\nReason: ' + (error?.message || 'send error'))
    }
  }
}
