// ⟦ZUKO⟧ .tourl — upload replied media to Catbox and return a link
import { zukoGetMedia } from '../lib/zuko.admin.js'

const EXT = { imageMessage: 'jpg', videoMessage: 'mp4', audioMessage: 'mp3', stickerMessage: 'webp', documentMessage: 'bin' }

export default {
  name: 'tourl',
  aliases: ['upload', 'url'],
  desc: 'Turn replied media into a link',
  async run(z) {
    const media = await zukoGetMedia(z)
    if (!media) return z.reply('Reply to an image, video, audio, sticker or file.')
    if (media.buffer.length > 50 * 1024 * 1024) return z.reply('❌ File too big (50 MB max).')
    await z.react('⏳')
    const form = new FormData()
    form.set('reqtype', 'fileupload')
    form.set('fileToUpload', new Blob([media.buffer], { type: media.content.mimetype || 'application/octet-stream' }), `file.${EXT[media.type] || 'bin'}`)
    const r = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: form, signal: AbortSignal.timeout(60000) })
    const link = (await r.text()).trim()
    if (!r.ok || !link.startsWith('http')) return z.reply('❌ Upload failed, try again later.')
    await z.reply(`🔗 ${link}`)
    await z.react('✅')
  }
}
