// ⟦ZUKO⟧ .ytmp4 — direct YouTube downloader (no third-party download APIs)
// Downloads only content the requester owns or is authorized to download.
import { isYoutubeUrl } from '../lib/ytMedia.js'
import { ytdlpMedia, ytdlpSearch } from '../lib/ytdlp.js'

const MAX_BYTES = 64 * 1024 * 1024

function safeName(value) {
  return String(value || 'youtube-video')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70) || 'youtube-video'
}

export default {
  name: 'ytmp4',
  aliases: ['video', 'youtubevideo', 'dl'],
  category: 'media',
  desc: 'Download an authorized YouTube video directly with yt-dlp (no downloader API)',
  async run(zuko) {
    const query = String(zuko.text || '').trim()
    if (!query) return zuko.reply('Matumizi: .ytmp4 <YouTube link au jina la video>')

    await zuko.react('🎬').catch(() => {})
    try {
      let item
      if (isYoutubeUrl(query)) {
        item = { url: query, title: 'YouTube video' }
      } else {
        const hits = await ytdlpSearch(query, 1)
        item = hits[0]
      }
      if (!item?.url || !isYoutubeUrl(item.url)) {
        throw new Error('Tuma link halali ya YouTube au tafuta video kwa jina.')
      }

      await zuko.reply('⏳ *Napakua moja kwa moja kutoka YouTube…*\n📌 ' + (item.title || 'Video') + '\n⚠️ Kikomo: 64 MB / hadi 720p inapopatikana.')
      const result = await ytdlpMedia('video', item.url, MAX_BYTES)
      if (result.buf.length > MAX_BYTES) throw new Error('Video imezidi kikomo cha 64 MB.')

      const title = result.title || item.title || 'YouTube video'
      await zuko.sock.sendMessage(zuko.jid, {
        video: result.buf,
        mimetype: result.mimetype || 'video/mp4',
        fileName: safeName(title) + '.mp4',
        caption: '🎬 *' + title + '*\n🔗 ' + item.url + '\n🏷️ yt-dlp (direct)'
      }, { quoted: zuko.msg })
      await zuko.react('✅').catch(() => {})
    } catch (error) {
      console.error('[ytmp4 direct]', error)
      await zuko.reply('❌ *YouTube video download imeshindwa*\n' + String(error?.message || error).slice(0, 450))
      await zuko.react('❌').catch(() => {})
    }
  }
}
