// ⟦ZUKO⟧ .ig — Instagram video downloader
import axios from 'axios'

const API_URL = 'https://api.nexray.eu.cc/downloader/v1/instagram'
const MAX_VIDEO_BYTES = 64 * 1024 * 1024
const MAX_TOTAL_BYTES = 128 * 1024 * 1024
const MAX_VIDEOS = 4

function isInstagramUrl(value) {
  try {
    const u = new URL(value)
    return ['instagram.com', 'www.instagram.com', 'm.instagram.com'].includes(u.hostname.toLowerCase()) && u.protocol === 'https:'
  } catch {
    return false
  }
}

function safeFileName(value, index) {
  const name = String(value || `instagram-${index + 1}`)
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 70)
  return `${name || `instagram-${index + 1}`}.mp4`
}

export function extractInstagramVideos(payload) {
  if (payload?.status !== true || !Array.isArray(payload?.result)) return []
  return payload.result
    .filter((item) => item?.type === 'video' && typeof item?.url === 'string')
    .map((item, index) => {
      try {
        const u = new URL(item.url)
        if (u.protocol !== 'https:' || !['dl.snapcdn.app', 'snapcdn.app'].includes(u.hostname.toLowerCase())) return null
        return { url: u.href, title: item.title || item.filename || `instagram-${index + 1}` }
      } catch {
        return null
      }
    })
    .filter(Boolean)
    .slice(0, MAX_VIDEOS)
}

export default {
  name: 'ig',
  aliases: ['instagram', 'igreels'],
  category: 'media',
  desc: 'Download Instagram videos and reels',
  async run(zuko) {
    const input = String(zuko.text || '').trim()
    if (!input) return zuko.reply('Matumizi: `.ig <Instagram link>`')
    if (!isInstagramUrl(input)) return zuko.reply('❌ Tuma link halali ya Instagram (https://www.instagram.com/...).')

    await zuko.react('📸').catch(() => {})
    try {
      await zuko.reply('⏳ *Ninachambua link ya Instagram...*')
      const apiUrl = process.env.IG_API_URL || API_URL
      const response = await axios.get(apiUrl, {
        params: { url: input },
        timeout: 60000,
        headers: { Accept: 'application/json', 'User-Agent': 'PrinceMiniBot/1.0' },
        maxContentLength: 2 * 1024 * 1024
      })
      const videos = extractInstagramVideos(response.data)
      if (!videos.length) {
        throw new Error(response.data?.message || 'API haikurudisha video inayoweza kupakuliwa.')
      }

      let totalBytes = 0
      let sent = 0
      for (let i = 0; i < videos.length; i++) {
        const item = videos[i]
        const media = await axios.get(item.url, {
          responseType: 'arraybuffer',
          timeout: 60000,
          maxContentLength: MAX_VIDEO_BYTES,
          maxBodyLength: MAX_VIDEO_BYTES,
          headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://www.instagram.com/' }
        })
        const buffer = Buffer.from(media.data)
        if (!buffer.length || buffer.length > MAX_VIDEO_BYTES) throw new Error(`Video ${i + 1} imezidi kikomo cha 64 MB au haina data.`)
        totalBytes += buffer.length
        if (totalBytes > MAX_TOTAL_BYTES) throw new Error('Jumla ya video imezidi kikomo cha 128 MB.')
        await zuko.sock.sendMessage(zuko.jid, {
          video: buffer,
          mimetype: 'video/mp4',
          fileName: safeFileName(item.title, i),
          caption: `📸 *Instagram Video ${i + 1}/${videos.length}*\n🔗 ${input}`
        }, { quoted: zuko.msg })
        sent++
      }
      await zuko.reply(`✅ Video ${sent} zimepakuliwa na kutumwa.`)
      await zuko.react('✅').catch(() => {})
    } catch (error) {
      console.error('[ig]', error)
      await zuko.reply(`❌ *Instagram download imeshindwa*\n${String(error?.message || error).slice(0, 350)}`)
      await zuko.react('❌').catch(() => {})
    }
  }
}
