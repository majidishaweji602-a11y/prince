
import { zukoCtx, zukoUnwrap } from '../lib/zuko.admin.js'
import { downloadContentFromMessage } from '@rennzsync/baileys'

const MEDIA_TYPES = [
  'imageMessage',
  'videoMessage',
  'audioMessage',
  'documentMessage',
  'stickerMessage'
]

function getQuotedMedia(z) {
  const quoted = zukoCtx(z)?.quotedMessage
  if (!quoted) return null

  const content = zukoUnwrap(quoted) || {}
  const type = MEDIA_TYPES.find(key => content[key])

  if (!type) return null

  return { type, media: content[type] }
}

async function downloadMedia(type, media) {
  if (!media || (!media.url && !media.directPath)) {
    throw new Error('Media URL or directPath is missing')
  }

  const stream = await downloadContentFromMessage(
    media,
    type.replace('Message', '').toLowerCase()
  )

  const chunks = []

  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk))
  }

  const buffer = Buffer.concat(chunks)

  if (!buffer.length) {
    throw new Error('Empty media file')
  }

  return buffer
}

function makePayload(type, media, buffer) {
  switch (type) {
    case 'imageMessage':
      return { image: buffer, caption: media.caption || '' }

    case 'videoMessage':
      return {
        video: buffer,
        caption: media.caption || '',
        mimetype: media.mimetype || 'video/mp4'
      }

    case 'audioMessage':
      return {
        audio: buffer,
        mimetype: media.mimetype || 'audio/ogg; codecs=opus',
        ptt: !!media.ptt
      }

    case 'stickerMessage':
      return { sticker: buffer }

    case 'documentMessage':
      return {
        document: buffer,
        mimetype: media.mimetype || 'application/octet-stream',
        fileName: media.fileName || 'downloaded-file'
      }

    default:
      throw new Error('Unsupported media')
  }
}

export default {
  name: 'vv',
  aliases: ['viewonce', 'reveal'],
  owner: false,
  desc: 'Send supported quoted media to sender DM',

  async run(z) {
    try {
      const found = getQuotedMedia(z)

      if (!found) {
        return z.reply(
          '❌ Reply to an ordinary photo, video, audio or document.'
        )
      }

      const { type, media } = found
      const buffer = await downloadMedia(type, media)
      const payload = makePayload(type, media, buffer)

      const senderNumber = String(z.sender || '')
        .split('@')[0]
        .split(':')[0]

      if (!/^\d+$/.test(senderNumber)) {
        throw new Error('Could not identify sender DM')
      }

      const senderJid = `${senderNumber}@s.whatsapp.net`

      await z.sock.sendMessage(senderJid, payload)

      if (z.isGroup) {
        try {
          await z.sock.sendMessage(z.jid, {
            delete: z.msg.key
          })
        } catch {}
      }

    } catch (error) {
      console.error('[PRINCE VV]', error)

      await z.reply(
        `❌ Failed: ${error?.message || 'Download error'}`
      )
    }
  }
}
