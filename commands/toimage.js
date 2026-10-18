// ⟦ZUKO⟧ .toimage — sticker → PNG image
import sharp from 'sharp'
import { downloadQuotedMedia } from '../lib/quotedMedia.js'

export default {
  name: 'toimage',
  aliases: ['toimg', 'img', 'photo'],
  desc: 'Convert sticker to image (reply to sticker)',
  async run(zuko) {
    await zuko.react('🖼️').catch(() => {})
    try {
      const media = await downloadQuotedMedia(zuko)
      if (media.type !== 'stickerMessage' && !/webp/i.test(media.mimetype)) {
        // also allow webp documents
        if (!/image|webp/i.test(media.mimetype) && media.type !== 'imageMessage') {
          return zuko.reply('Reply to a *sticker* with `.toimage`')
        }
      }

      const png = await sharp(media.buffer).png().toBuffer()
      await zuko.sock.sendMessage(
        zuko.jid,
        {
          image: png,
          caption: '🖼️ Converted from sticker'
        },
        { quoted: zuko.msg }
      )
      await zuko.react('✅').catch(() => {})
    } catch (e) {
      console.error('[toimage]', e)
      await zuko.reply(`❌ *Toimage failed*\n${e.message}`)
      await zuko.react('❌').catch(() => {})
    }
  }
}
