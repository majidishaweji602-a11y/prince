// ⟦PRINCE MINI⟧ .vv — recover replied media and deliver it to the linked account owner's DM.
import { zukoCtx, zukoDownload, zukoUnwrap } from '../lib/zuko.admin.js'
import { zukoLog } from '../lib/zuko.utils.js'

const MEDIA_RE = /^(image|video|audio|sticker|document)Message$/
const VIEW_ONCE_UNAVAILABLE =
  'WhatsApp haikutuma media ya View Once kwa linked device hii (mediaKey haipo au ni tupu). Prince Mini haiwezi kuirejesha kutoka kwenye quote hii. Fungua ujumbe kwenye simu iliyopairiwa au omba utumwe tena kama media ya kawaida.'

function hasValue(value) {
  if (value == null) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (typeof value.length === 'number') return value.length > 0
  return true
}

function isViewOnceMessage(message, key) {
  if (key?.isViewOnce) return true
  let current = message
  for (let i = 0; i < 6 && current; i++) {
    if (
      current.viewOnceMessage ||
      current.viewOnceMessageV2 ||
      current.viewOnceMessageV2Extension
    ) return true
    const content = zukoUnwrap(current) || {}
    const type = Object.keys(content).find((name) => MEDIA_RE.test(name))
    if (type && content[type]?.viewOnce) return true
    const next = current.ephemeralMessage?.message ||
      current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message ||
      current.viewOnceMessageV2Extension?.message ||
      current.documentWithCaptionMessage?.message
    if (!next) break
    current = next
  }
  return false
}

function hasMediaKey(content) {
  return hasValue(content?.mediaKey)
}

function isMissingViewOnceKey(error) {
  return /cannot derive from empty media key|empty media key|media.?key.*(missing|empty)/i
    .test(error?.message || String(error || ''))
}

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

// Handler cache stores the complete WebMessageInfo, not just its message payload.
// Preserve the view-once wrapper and original key so Baileys can request a re-upload.
function findCached(z, stanzaId) {
  const map = globalThis.__zukoRecentMessages
  if (!map || !stanzaId) return null
  const exact = map.get(`${z.session.number}:${z.jid}:${stanzaId}`)
  if (exact) return exact
  const prefix = `${z.session.number}:`
  const suffix = `:${stanzaId}`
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
  // Allow a socket-provided downloader for deterministic tests and custom Baileys adapters.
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
    // Some View Once deliveries contain mediaKey/directPath but no CDN URL.
    // Baileys' normal downloader cannot start in that state, so request the
    // original message again explicitly, then download the refreshed message.
    const media = info?.content
    if (
      !media?.url &&
      !media?.directPath &&
      !media?.thumbnailDirectPath &&
      hasMediaKey(media) &&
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
  // Keep the raw quoted envelope: zukoQuoted() intentionally unwraps it for other commands.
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
    const viewOnce = isViewOnceMessage(candidate.message, candidate.key)
    if (viewOnce && !hasMediaKey(info.content)) {
      throw new Error(VIEW_ONCE_UNAVAILABLE)
    }
    try {
      const buffer = await downloadFromMessage(z.sock, candidate, info)
      if (Buffer.isBuffer(buffer) && buffer.length) {
        return { buffer, type: info.type, content: info.content }
      }
      throw new Error('Baileys returned an empty media buffer')
    } catch (error) {
      lastError = viewOnce && isMissingViewOnceKey(error)
        ? new Error(VIEW_ONCE_UNAVAILABLE)
        : error
      zukoLog.warn(`vv full-message download failed: ${lastError?.message || lastError}`)
      if (viewOnce && isMissingViewOnceKey(error)) throw lastError
    }
  }

  // Fallback for media that still has a valid CDN path. This also handles
  // quoted normal media when the full-message re-upload request is unavailable.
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
  if (lastError?.message === VIEW_ONCE_UNAVAILABLE) throw lastError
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
      zukoLog.warn(`vv download failed: ${error?.stack || error?.message || error}`)
      return z.reply(`❌ Could not download media.\nReason: ${error?.message || 'unknown'}`)
    }

    if (!media?.buffer?.length) {
      return z.reply('❌ No downloadable media found in that message.')
    }

    const number = String(z.session?.number || '').replace(/\D/g, '')
    if (!number) return z.reply('❌ Could not identify this bot session phone number.')

    const destination = `${number}@s.whatsapp.net`
    try {
      await z.sock.sendMessage(destination, payloadFor(media.type, media.content, media.buffer))
      if (destination !== z.jid) await z.reply('✅ Media sent to your WhatsApp DM.')
    } catch (error) {
      zukoLog.warn(`vv send failed: ${error?.stack || error?.message || error}`)
      await z.reply(`❌ Failed to send media.\nReason: ${error?.message || 'send error'}`)
    }
  }
}
