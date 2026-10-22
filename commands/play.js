// .play — standalone: YouTube search + Prexzy ytmp3 API -> WhatsApp audio
// API: https://prexzyapis.com/download/ytmp3?url=
import axios from 'axios'

const API = (process.env.PREXZY_API || 'https://prexzyapis.com').replace(/\/$/, '') + '/download/ytmp3?url='
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const MAX = 25 * 1024 * 1024

const http = axios.create({ timeout: 60000, validateStatus: () => true, maxRedirects: 5 })

const isYt = (v) => /(?:youtube\.com|youtu\.be|music\.youtube\.com)/i.test(String(v || ''))

function videoId(s) {
  const m =
    String(s).match(/[?&]v=([\w-]{11})/) ||
    String(s).match(/youtu\.be\/([\w-]{11})/) ||
    String(s).match(/shorts\/([\w-]{11})/)
  return m ? m[1] : null
}

async function search(q) {
  if (isYt(q)) {
    const id = videoId(q)
    if (id) {
      return { id, title: q, url: `https://www.youtube.com/watch?v=${id}`, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }
    }
  }
  const res = await http.get('https://www.youtube.com/results', {
    params: { search_query: q, hl: 'en' },
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'CONSENT=YES+1; SOCS=CAI' },
    timeout: 25000
  })
  const html = String(res.data || '')
  let found = null
  try {
    const m = html.match(/var ytInitialData\s*=\s*(\{.*?\});<\/script>/s)
    if (m) {
      const walk = (o) => {
        if (!o || typeof o !== 'object' || found) return
        if (o.videoRenderer?.videoId) {
          found = { id: o.videoRenderer.videoId, title: o.videoRenderer.title?.runs?.[0]?.text }
          return
        }
        for (const v of Object.values(o)) walk(v)
      }
      walk(JSON.parse(m[1]))
    }
  } catch {}
  if (!found) {
    const m = html.match(/"videoId":"([\w-]{11})".*?"title":\{"runs":\[\{"text":"(.*?)"\}/)
    if (m) found = { id: m[1], title: m[2].replace(/\\u0026/g, '&').replace(/\\"/g, '"') }
  }
  if (!found) return null
  return {
    id: found.id,
    title: found.title || found.id,
    url: `https://www.youtube.com/watch?v=${found.id}`,
    thumbnail: `https://i.ytimg.com/vi/${found.id}/hqdefault.jpg`
  }
}

function findUrl(o, depth = 0) {
  if (!o || depth > 5) return null
  if (typeof o === 'string') return /^https?:\/\//i.test(o) ? o : null
  for (const k of ['download_url', 'downloadUrl', 'download', 'dl', 'url', 'link', 'audio', 'result', 'data']) {
    if (o[k]) {
      const f = findUrl(o[k], depth + 1)
      if (f) return f
    }
  }
  return null
}

async function prexzy(ytUrl) {
  const res = await http.get(API + encodeURIComponent(ytUrl), {
    headers: { 'User-Agent': UA, Accept: 'application/json' }
  })
  if (res.status >= 400 || typeof res.data === 'string') {
    throw new Error(`Prexzy API error (HTTP ${res.status})`)
  }
  const fileUrl = findUrl(res.data)
  if (!fileUrl) throw new Error('Prexzy API haikurudisha link ya audio')
  const d = res.data?.result || res.data?.data || res.data || {}
  return { url: fileUrl, title: d.title || '' }
}

async function download(url) {
  const res = await http.get(url, {
    responseType: 'arraybuffer',
    timeout: 120000,
    maxContentLength: MAX,
    maxBodyLength: MAX,
    headers: { 'User-Agent': UA, Accept: '*/*' }
  })
  if (res.status >= 400) throw new Error(`Download HTTP ${res.status}`)
  const buf = Buffer.from(res.data)
  const head = buf.subarray(0, 32).toString('utf8').toLowerCase()
  if (head.includes('<html') || head.includes('<!doctype')) throw new Error('Download returned HTML, si audio')
  if (buf.length < 1000) throw new Error('Audio ni ndogo sana / tupu')
  return buf
}

function sniffMime(buf) {
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return 'audio/mpeg'
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return 'audio/mpeg'
  if (buf.toString('ascii', 0, 4) === 'OggS') return 'audio/ogg'
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'audio/mp4'
  return 'audio/mpeg'
}

export default {
  name: 'play',
  aliases: ['yt', 'song', 'music', 'ytmp3', 'playaudio'],
  desc: 'Play a song (audio)',
  async run(zuko) {
    const q = zuko.text.trim()
    if (!q) return zuko.reply('Usage: `.play <song name or YouTube url>`')

    await zuko.react('🎵').catch(() => {})
    try {
      const item = await search(q)
      if (!item) return zuko.reply('No results found.')
      await zuko.reply(`⏳ *Downloading audio…*\n📌 ${item.title}`)

      const r = await prexzy(item.url)
      const buf = await download(r.url)
      const title = r.title || item.title
      const mime = sniffMime(buf)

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
              body: 'via prexzy',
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
      await zuko.reply(`❌ *Play failed*\n${String(e.message).slice(0, 900)}`)
      await zuko.react('❌').catch(() => {})
    }
  }
}
