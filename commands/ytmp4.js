// ⟦ZUKO⟧ .ytmp4 — YouTube search/link → TKM API → MP4 with audio.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import axios from 'axios'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { isYoutubeUrl, ytSearch } from '../lib/ytMedia.js'

const TKM_API = 'https://apissupreme.vercel.app/media/ytmp4'
const MAX_DOWNLOAD_BYTES = 200 * 1024 * 1024
const VIDEO_MESSAGE_LIMIT = 64 * 1024 * 1024

function safeName(value) {
  return String(value || 'youtube-video')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'youtube-video'
}

async function resolveInput(query) {
  if (isYoutubeUrl(query)) {
    let parsed
    try {
      parsed = new URL(/^https?:\/\//i.test(query) ? query : 'https://' + query)
    } catch {
      throw new Error('Link ya YouTube si sahihi.')
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) {
      throw new Error('Tuma link halali ya YouTube au jina la video.')
    }
    return { url: parsed.href, title: '' }
  }

  const hits = await ytSearch(query, 5)
  if (!hits?.length) throw new Error('Sijapata video hiyo YouTube. Jaribu jina jingine.')
  return hits[0]
}

async function getTkmVideo(videoUrl) {
  let response
  try {
    response = await axios.get(TKM_API, {
      params: { apikey: 'supreme', url: videoUrl },
      timeout: 120000,
      headers: { 'User-Agent': 'Mozilla/5.0 PrinceMiniBot/1.0', Accept: 'application/json' }
    })
  } catch (error) {
    const status = error.response?.status
    throw new Error('TKM API' + (status ? ' HTTP ' + status : '') + ': ' + (error.response?.data?.message || error.message))
  }

  const data = response.data
  const downloadUrl = data?.downloadUrl || data?.download_url
  if (!data?.status || typeof downloadUrl !== 'string') {
    throw new Error(data?.message || data?.error || 'TKM API haikurudisha download link.')
  }

  let parsed
  try { parsed = new URL(downloadUrl) } catch { throw new Error('TKM API imerudisha download link isiyo sahihi.') }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Download link si HTTP/HTTPS.')
  return { url: parsed.href, title: data.title || '' }
}

async function downloadToFile(url, filePath) {
  const response = await axios.get(url, {
    responseType: 'stream',
    timeout: 600000,
    maxRedirects: 8,
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
    headers: {
      'User-Agent': 'Mozilla/5.0',
      Referer: 'https://www.youtube.com/',
      Accept: '*/*'
    }
  })

  const contentType = String(response.headers['content-type'] || '').toLowerCase()
  if (contentType.includes('application/json') || contentType.includes('text/html')) {
    response.data.destroy()
    throw new Error('Server imerudisha ukurasa wa hitilafu badala ya video.')
  }

  let bytes = 0
  const limiter = new Transform({
    transform(chunk, encoding, callback) {
      bytes += chunk.length
      if (bytes > MAX_DOWNLOAD_BYTES) return callback(new Error('Video imezidi 200 MB.'))
      callback(null, chunk)
    }
  })

  try {
    await pipeline(response.data, limiter, fs.createWriteStream(filePath))
  } catch (error) {
    response.data.destroy()
    try { fs.rmSync(filePath, { force: true }) } catch {}
    throw error
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).size < 1000) {
    try { fs.rmSync(filePath, { force: true }) } catch {}
    throw new Error('Video iliyopakuliwa ni tupu au imeharibika.')
  }
}

export default {
  name: 'ytmp4',
  aliases: ['video', 'youtubevideo', 'dl'],
  category: 'media',
  desc: 'Download YouTube MP4 with audio using TKM API.',
  async run(zuko) {
    const query = String(zuko.text || '').trim()
    if (!query) return zuko.reply('Matumizi: .ytmp4 <jina la video au YouTube link>')

    let dir
    try {
      await zuko.react('🎬').catch(() => {})
      const item = await resolveInput(query)
      await zuko.reply('⏳ *Natafuta na kupakua video kupitia TKM API…*\n📌 ' + (item.title || query))

      const apiVideo = await getTkmVideo(item.url)
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prince-tkm-'))
      const filePath = path.join(dir, 'video.mp4')
      await downloadToFile(apiVideo.url, filePath)

      const title = apiVideo.title || item.title || 'YouTube video'
      const caption = '🎬 *' + title + '*\n🔊 Video pamoja na sauti\n🏷️ TKM API\n_𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸_'
      const size = fs.statSync(filePath).size
      const payload = size <= VIDEO_MESSAGE_LIMIT
        ? { video: { url: filePath }, mimetype: 'video/mp4', fileName: safeName(title) + '.mp4', caption }
        : { document: { url: filePath }, mimetype: 'video/mp4', fileName: safeName(title) + '.mp4', caption }

      await zuko.sock.sendMessage(zuko.jid, payload, { quoted: zuko.msg })
      await zuko.react('✅').catch(() => {})
    } catch (error) {
      console.error('[ytmp4 TKM]', error)
      await zuko.reply('❌ *YouTube video download imeshindwa*\n' + String(error?.message || error).slice(0, 700))
      await zuko.react('❌').catch(() => {})
    } finally {
      if (dir) {
        try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
      }
    }
  }
}
