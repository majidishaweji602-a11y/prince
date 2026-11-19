
// ⟦PRINCE⟧ VIEWONCE COMMAND
import { zukoCtx, zukoUnwrap } from '../lib/zuko.admin.js'
import { downloadContentFromMessage } from '@rennzsync/baileys'

function getQuotedMedia(z) {
  const quoted = zukoCtx(z)?.quotedMessage
  if (!quoted) return null

  const content = zukoUnwrap(quoted) || {}

  const type = [
    'imageMessage',
    'videoMessage',
    'audioMessage',
    'documentMessage',
    'stickerMessage'
  ].find(key => content[key])

  return type ? { type, media: content[type] } : null
}

async function downloadMedia(type, media) {
  const stream = await downloadContentFromMessage(
    media,
    type.replace('Message', '').toLowerCase()
  )

  const chunks = []

  for await (const chunk of stream) {
    chunks.push(chunk)
  }

  const buffer = Buffer.concat(chunks)

  if (!buffer.length) {
    throw new Error('Empty media file')
  }

  return buffer
}

export default {
  name: 'vv',
  aliases: ['viewonce', 'reveal'],
  owner: true,
  desc: 'Save view-once media',

  async run(z) {
    try {
      const found = getQuotedMedia(z)

      if (!found) {
        return z.reply(
          '❌ Reply to a view-once photo, video, audio or document, then send .vv'
        )
      }

      const { type, media } = found
      const buffer = await downloadMedia(type, media)

      let payload

      if (type === 'imageMessage') {
        payload = {
          image: buffer,
          caption: media.caption || ''
        }
      } else if (type === 'videoMessage') {
        payload = {
          video: buffer,
          caption: media.caption || '',
          mimetype: media.mimetype || 'video/mp4'
        }
      } else if (type === 'audioMessage') {
        payload = {
          audio: buffer,
          mimetype: media.mimetype || 'audio/ogg; codecs=opus',
          ptt: !!media.ptt
        }
      } else if (type === 'stickerMessage') {
        payload = { sticker: buffer }
      } else {
        payload = {
          document: buffer,
          mimetype: media.mimetype || 'application/octet-stream',
          fileName: media.fileName || 'view-once-file'
        }
      }

      await z.sock.sendMessage(z.jid, payload, {
        quoted: z.msg
      })

    } catch (error) {
      console.error('[VIEWONCE ERROR]', error)

      await z.reply(
        `❌ ViewOnce failed: ${error?.message || 'Download error'}`
      )
    }
  }
}
