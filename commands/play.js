// ⟦ZUKO⟧ .play — YouTube audio as WhatsApp AUDIO via lib/ytMedia (Silatech ytmp3 API)
import { ytSearch, resolveYoutube, downloadBuffer } from '../lib/ytMedia.js'

const MAX = 25 * 1024 * 1024

function sniffAudioMime(buf, fallback = 'audio/mpeg') {
  if (!buf || buf.length < 12) return fallback
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return 'audio/mpeg'
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return 'audio/mpeg'
  if (buf.toString('ascii', 0, 4) === 'OggS') return 'audio/ogg'
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'audio/mp4'
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav'
  return fallback
}

export default {
  name: 'play',
  aliases: ['yt', 'song', 'music', 'ytmp3', 'playaudio'],
  desc: 'Play YouTube audio',
  async run(zuko) {
    const q = zuko.text.trim()
    if (!q) return zuko.reply('Usage: `.play <song name or YouTube url>`')

    await zuko.react('🎵').catch(() => {})
    try {
      const hits = await ytSearch(q, 1)
      if (!hits.length) return zuko.reply('No results found.')
      const item = hits[0]
      await zuko.reply(`⏳ *Downloading audio…*\n📌 ${item.title}`)

      const media = await resolveYoutube('audio', item.url)
      const buf = await downloadBuffer(media.url, MAX)
      const title = media.title || item.title
      const mime = sniffAudioMime(buf, 'audio/mpeg')

      await zuko.sock.sendMessage(
        zuko.jid,
        {
          audio: buf,
          mimetype: mime,
          ptt: false,
          fileName: `${String(title).slice(0, 60)}.${mime.includes('mp4') ? 'm4a' : 'mp3'}`,
          contextInfo: {
            externalAdReply: {
              title: String(title).slice(0, 80),
              body: 'NEXUS-MD',
              mediaType: 1,
              thumbnailUrl: item.thumbnail || undefined,
              sourceUrl: item.url
            }
          }
        },
        { quoted: zuko.msg }
      )

      await zuko.reply(`🎵 *${title}*\n🔗 ${item.url}`)
      await zuko.react('✅').catch(() => {})
    } catch (e) {
      console.error('[play]', e)
      await zuko.reply(`❌ *Play failed*\n${String(e.message).slice(0, 500)}`)
      await zuko.react('❌').catch(() => {})
    }
  }
}
