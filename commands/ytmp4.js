// ⟦ZUKO⟧ .ytmp4 — YouTube search/link → Prexzy video + audio → FFmpeg mux.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import axios from 'axios'
import { isYoutubeUrl, ytSearch } from '../lib/ytMedia.js'
import { getFfmpegPath } from '../lib/ffmpegBin.js'

const execFileAsync = promisify(execFile)
const API = 'https://prexzyapis.com/download'

function safeName(value) {
  return String(value || 'youtube-video')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'youtube-video'
}

function findDownloadUrl(node, depth = 0) {
  if (!node || depth > 7) return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findDownloadUrl(item, depth + 1)
      if (found) return found
    }
    return null
  }
  if (typeof node !== 'object') return null

  for (const key of ['download_url', 'downloadUrl', 'audio_url', 'audioUrl', 'url', 'link', 'src']) {
    const value = node[key]
    if (typeof value === 'string') {
      try {
        const parsed = new URL(value)
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href
      } catch {}
    }
  }
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') {
      const found = findDownloadUrl(value, depth + 1)
      if (found) return found
    }
  }
  return null
}

function findPayload(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return null
  if (findDownloadUrl(node)) return node
  for (const key of ['data', 'result', 'response', 'media', 'formats']) {
    const found = findPayload(node[key], depth + 1)
    if (found) return found
  }
  return null
}

async function getApiMedia(kind, pageUrl) {
  const endpoint = kind === 'video' ? 'ytmp4' : 'ytmp3'
  let response
  try {
    response = await axios.get(API + '/' + endpoint, {
      params: { url: pageUrl },
      timeout: 120000,
      headers: {
        'User-Agent': 'Mozilla/5.0 PrinceMiniBot/1.0',
        Accept: 'application/json'
      },
      maxContentLength: Infinity
    })
  } catch (error) {
    const status = error.response?.status
    throw new Error('Prexzy ' + endpoint + (status ? ' HTTP ' + status : '') + ': ' + (error.response?.data?.message || error.message))
  }

  const payload = findPayload(response.data)
  const url = findDownloadUrl(payload || response.data)
  if (response.data?.status === false || !url) {
    throw new Error(response.data?.message || response.data?.error || 'Prexzy ' + endpoint + ' haijarudisha download link.')
  }
  return {
    url,
    title: payload?.title || payload?.name || response.data?.title || ''
  }
}

const MEDIA_HEADERS = {
  // Google Video/CDN often rejects generic bot User-Agents or requests without a YouTube referrer.
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Referer': 'https://www.youtube.com/',
  'Origin': 'https://www.youtube.com',
  'Accept': '*/*',
  'Accept-Encoding': 'identity',
  'Connection': 'keep-alive'
}

async function downloadMedia(url, target, kind) {
  let response
  try {
    response = await axios.get(url, {
      responseType: 'stream',
      timeout: 300000,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      maxRedirects: 8,
      headers: { ...MEDIA_HEADERS, Range: 'bytes=0-' }
    })
  } catch (error) {
    const status = error.response?.status
    throw new Error('Kupakua ' + kind + (status ? ' HTTP ' + status : '') + ': ' + error.message)
  }

  const type = String(response.headers['content-type'] || '').toLowerCase()
  if (type.includes('application/json') || type.includes('text/html')) {
    response.data.destroy()
    throw new Error('CDN imerudisha ukurasa wa hitilafu badala ya ' + kind + '.')
  }

  const writer = fs.createWriteStream(target)
  try {
    await new Promise((resolve, reject) => {
      response.data.pipe(writer)
      writer.once('finish', resolve)
      writer.once('error', reject)
      response.data.once('error', reject)
    })
  } catch (error) {
    response.data.destroy()
    writer.destroy()
    try { fs.rmSync(target, { force: true }) } catch {}
    throw error
  }
  if (!fs.existsSync(target) || fs.statSync(target).size < 1000) {
    try { fs.rmSync(target, { force: true }) } catch {}
    throw new Error('Faili la ' + kind + ' ni tupu au limeharibika.')
  }
}

/**
 * Link za GoogleVideo huwa signed na zinaweza kukataa request au ku-expire.
 * Ikirudisha 401/403, omba link mpya kutoka API kisha jaribu tena.
 */
async function downloadFreshMedia(kind, pageUrl, target) {
  let lastError
  for (let attempt = 1; attempt <= 3; attempt++) {
    const media = await getApiMedia(kind, pageUrl)
    try {
      await downloadMedia(media.url, target, kind)
      return media
    } catch (error) {
      lastError = error
      try { fs.rmSync(target, { force: true }) } catch {}
      const retryable = /HTTP (401|403|408|429|5\d\d)/.test(String(error.message))
      if (!retryable || attempt === 3) break
      await new Promise(resolve => setTimeout(resolve, attempt * 1200))
    }
  }
  throw lastError || new Error('Imeshindikana kupakua ' + kind + '.')
}

async function muxVideo(videoPath, audioPath, outputPath) {
  const ffmpeg = getFfmpegPath()
  if (!ffmpeg) throw new Error('FFmpeg haipatikani kwenye seva.')
  try {
    await execFileAsync(ffmpeg, [
      '-y', '-i', videoPath, '-i', audioPath,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
      '-movflags', '+faststart', '-shortest', outputPath
    ], { timeout: 900000, maxBuffer: 20 * 1024 * 1024 })
  } catch (error) {
    const details = String(error.stderr || error.message || '').slice(-900)
    throw new Error('FFmpeg imeshindwa kuunganisha video na sauti: ' + details)
  }
  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size < 1000) {
    throw new Error('FFmpeg haikutengeneza MP4 sahihi.')
  }
}

async function resolveInput(query) {
  if (isYoutubeUrl(query)) {
    let parsed
    try { parsed = new URL(query.startsWith('http://') || query.startsWith('https://') ? query : 'https://' + query) } catch {}
    const host = parsed?.hostname?.toLowerCase().replace(/^www\./, '')
    const validHost = ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)
    if (!validHost) throw new Error('Tuma link halali ya YouTube au jina la video.')
    return { url: parsed.href, title: '' }
  }

  const results = await ytSearch(query, 5)
  if (!results.length) throw new Error('Sijapata video hiyo YouTube. Jaribu jina jingine.')
  return results[0]
}

export default {
  name: 'ytmp4',
  aliases: ['video', 'youtubevideo', 'dl'],
  category: 'media',
  desc: 'Search or download YouTube video with audio using Prexzy API.',
  async run(zuko) {
    const query = String(zuko.text || '').trim()
    if (!query) return zuko.reply('Matumizi: .ytmp4 <jina la video au YouTube link>')

    await zuko.react('🎬').catch(() => {})
    let dir
    try {
      const item = await resolveInput(query)
      await zuko.reply('⏳ *Natafuta na kupakua video pamoja na sauti kupitia Prexzy API…*\n📌 ' + (item.title || query))
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prince-yt-'))
      const videoPath = path.join(dir, 'video.mp4')
      const audioPath = path.join(dir, 'audio-source')
      const outputPath = path.join(dir, 'merged.mp4')

      // Pakua video kwanza; audio inaanza tu baada ya video kukamilika.
      // Hii huepusha kuomba streams mbili kwa wakati mmoja kutoka Prexzy/CDN.
      const video = await downloadFreshMedia('video', item.url, videoPath)
      await zuko.reply('✅ Video imepakuliwa. ⏳ Sasa napakua sauti…')
      const audio = await downloadFreshMedia('audio', item.url, audioPath)
      await muxVideo(videoPath, audioPath, outputPath)

      const title = video.title || audio.title || item.title || 'YouTube video'
      await zuko.sock.sendMessage(zuko.jid, {
        video: { url: outputPath },
        mimetype: 'video/mp4',
        fileName: safeName(title) + '.mp4',
        caption: '🎬 *' + title + '*\n🔊 Sauti imeunganishwa\n🔗 ' + item.url + '\n🏷️ Prexzy API'
      }, { quoted: zuko.msg })
      await zuko.react('✅').catch(() => {})
    } catch (error) {
      console.error('[ytmp4 prexzy]', error)
      await zuko.reply('❌ *YouTube video download imeshindwa*\n' + String(error?.message || error).slice(0, 900))
      await zuko.react('❌').catch(() => {})
    } finally {
      if (dir) {
        try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
      }
    }
  }
}
