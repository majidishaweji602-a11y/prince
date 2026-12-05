// ⟦ZUKO⟧ .ytmp4 — YouTube video downloader
// Downloads videos the requester owns or is authorized to download.
import { ytSearch, isYoutubeUrl, resolveYoutube, downloadBuffer, newistyVideoDownload } from '../lib/ytMedia.js'
import { ytdlpMedia } from '../lib/ytdlp.js'

const MAX_BYTES = 64 * 1024 * 1024

function safeName(value) {
  return String(value || 'youtube-video')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70) || 'youtube-video'
}

async function downloadVideo(item) {
  const errors = []

  // Newisty is tried first because the configured Prexzy endpoint currently returns 404.
  try {
    const media = await newistyVideoDownload(item.url, MAX_BYTES)
    return { buf: media.buf, title: media.title || item.title, source: media.source || 'Newisty' }
  } catch (error) {
    errors.push(`Newisty: ${String(error?.message || error).slice(0, 180)}`)
  }

  try {
    const resolved = await resolveYoutube('video', item.url, item.title)
    const buf = await downloadBuffer(resolved.url, MAX_BYTES, 'https://www.youtube.com/')
    return { buf, title: resolved.title || item.title, source: resolved.source || 'YouTube provider' }
  } catch (error) {
    errors.push(`API: ${String(error?.message || error).slice(0, 180)}`)
  }

  try {
    const media = await ytdlpMedia('video', item.url, MAX_BYTES)
    return { buf: media.buf, title: media.title || item.title, source: media.source || 'yt-dlp' }
  } catch (error) {
    errors.push(`yt-dlp: ${String(error?.message || error).slice(0, 180)}`)
  }
  throw new Error(errors.join('\\n'))
}

export default {
  name: 'ytmp4',
  aliases: ['video', 'youtubevideo', 'dl'],
  category: 'media',
  desc: 'Download an authorized YouTube video as MP4',
  async run(zuko) {
    const query = String(zuko.text || '').trim()
    if (!query) return zuko.reply('Matumizi: `.ytmp4 <YouTube link au jina la video>`')

    await zuko.react('🎬').catch(() => {})
    try {
      const hits = await ytSearch(query, 1)
      const item = hits[0]
      if (!item?.url || !isYoutubeUrl(item.url)) {
        throw new Error('Tuma link halali ya YouTube au tafuta video kwa jina.')
      }

      await zuko.reply(`⏳ *Napakua video…*\n📌 ${item.title}\n⚠️ Kikomo: 64 MB / hadi 720p inapopatikana.`)
      const result = await downloadVideo(item)
      if (result.buf.length > MAX_BYTES) throw new Error('Video imezidi kikomo cha 64 MB.')
      const fileName = `${safeName(result.title)}.mp4`

      await zuko.sock.sendMessage(zuko.jid, {
        video: result.buf,
        mimetype: 'video/mp4',
        fileName,
        caption: `🎬 *${result.title}*\n🔗 ${item.url}\n🏷️ ${result.source}`
      }, { quoted: zuko.msg })
      await zuko.react('✅').catch(() => {})
    } catch (error) {
      console.error('[ytmp4]', error)
      await zuko.reply(`❌ *YouTube video download imeshindwa*\n${String(error?.message || error).slice(0, 450)}`)
      await zuko.react('❌').catch(() => {})
    }
  }
}
