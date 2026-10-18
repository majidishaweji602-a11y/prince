// ⟦ZUKO⟧ .playvideo — YouTube mp4 via Omnify → BK9
import { ytSearch, resolveYoutube, downloadBuffer } from '../lib/ytMedia.js'

export default {
  name: 'playvideo',
  aliases: ['ytv', 'ytmp4', 'video'],
  desc: 'Play YouTube video (Omnify/BK9)',
  async run(zuko) {
    const q = zuko.text.trim()
    if (!q) return zuko.reply('Usage: `.playvideo <name or YouTube url>`')

    await zuko.react('🎬').catch(() => {})
    try {
      const hits = await ytSearch(q, 1)
      if (!hits.length) return zuko.reply('No results found.')
      const item = hits[0]
      await zuko.reply(`⏳ *Downloading video…*\n📌 ${item.title}\n_Omnify → BK9_`)

      const media = await resolveYoutube('video', item.url)
      const buf = await downloadBuffer(media.url, 90 * 1024 * 1024)
      const title = media.title || item.title

      await zuko.sock.sendMessage(
        zuko.jid,
        {
          video: buf,
          mimetype: 'video/mp4',
          caption: `🎬 *${title}*\n🔗 ${item.url}\n🏷️ ${media.source}\n_𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸_`
        },
        { quoted: zuko.msg }
      )
      await zuko.react('✅').catch(() => {})
    } catch (e) {
      await zuko.reply(`❌ *Playvideo failed*\n${e.message}`)
      await zuko.react('❌').catch(() => {})
    }
  }
}
