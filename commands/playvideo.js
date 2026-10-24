// ⟦ZUKO⟧ .playvideo — YouTube mp4 via Ziaul → Prexzy (re-encoded to H.264/AAC when needed)
import { ytSearch, fetchVideo, ensurePlayableMp4 } from '../lib/video.js'

export default {
  name: 'playvideo',
  aliases: ['ytv', 'ytmp4', 'video'],
  desc: 'Play YouTube video',
  async run(zuko) {
    const q = zuko.text.trim()
    if (!q) return zuko.reply('Usage: `.playvideo <name or YouTube url>`')

    await zuko.react('🎬').catch(() => {})
    try {
      const hits = await ytSearch(q, 1)
      if (!hits.length) return zuko.reply('No results found.')
      const item = hits[0]
      await zuko.reply(`⏳ *Downloading video…*\n📌 ${item.title}`)

      // API ikishindwa (au link ikikataliwa) inajaribu inayofuata
      const media = await fetchVideo(item.url)
      // WhatsApp only plays H.264 + AAC mp4 — fix other codecs (VP9/AV1/webm) first
      const buf = await ensurePlayableMp4(media.buf)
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
      console.error('[playvideo]', e)
      await zuko.reply(`❌ *Playvideo failed*\n${e.message}`)
      await zuko.react('❌').catch(() => {})
    }
  }
}
