// ⟦ZUKO⟧ .ytmp4 — Prexzy API video + audio muxed into one MP4.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import axios from 'axios'
import { isYoutubeUrl } from '../lib/ytMedia.js'
import { getFfmpegPath } from '../lib/ffmpegBin.js'

const execFileAsync = promisify(execFile)
const MAX_BYTES = 64 * 1024 * 1024
const API = 'https://prexzyapis.com/download'

function safeName(value) {
  return String(value || 'youtube-video')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\\s+/g, ' ')
    .trim()
    .slice(0, 70) || 'youtube-video'
}

function apiData(payload) {
  const candidates = [payload, payload?.data, payload?.result, payload?.data?.data]
  return candidates.find((x) => x && typeof x === 'object' &&
    (x.download_url || x.downloadUrl || x.url)) || null
}

function directUrl(data) {
  const value = data?.download_url || data?.downloadUrl || data?.url
  if (typeof value !== 'string') return null
  try {
    const u = new URL(value)
    return u.protocol === 'https:' ? u.href : null
  } catch { return null }
}

async function getApiMedia(kind, pageUrl) {
  const endpoint = kind === 'video' ? 'ytmp4' : 'ytmp3'
  const response = await axios.get(`${API}/${endpoint}`, {
    params: { url: pageUrl },
    timeout: 120000,
    headers: { 'User-Agent': 'PrinceMiniBot/1.0' },
    maxContentLength: 2 * 1024 * 1024
  })
  const data = apiData(response.data)
  const url = directUrl(data)
  if (response.data?.status === false || !url) {
    throw new Error(response.data?.message || response.data?.error || `Prexzy ${endpoint} haikurudisha download link halali.`)
  }
  return { url, title: data.title || data.name || response.data?.title || '' }
}

async function downloadMedia(url, target) {
  const response = await axios.get(url, {
    responseType: 'stream',
    timeout: 180000,
    maxContentLength: MAX_BYTES,
    maxBodyLength: MAX_BYTES,
    headers: { 'User-Agent': 'Mozilla/5.0 PrinceMiniBot/1.0' }
  })
  const type = String(response.headers['content-type'] || '').toLowerCase()
  if (type.includes('application/json') || type.includes('text/html')) {
    throw new Error('Prexzy imerudisha ukurasa wa hitilafu badala ya media file.')
  }
  const writer = fs.createWriteStream(target)
  await new Promise((resolve, reject) => {
    response.data.pipe(writer)
    writer.on('finish', resolve)
    writer.on('error', reject)
    response.data.on('error', reject)
  })
  const size = fs.statSync(target).size
  if (size < 1000) throw new Error('Faili lililopakuliwa ni tupu au limeharibika.')
  if (size > MAX_BYTES) throw new Error('Video imezidi kikomo cha 64 MB.')
}

async function muxVideo(videoPath, audioPath, outputPath) {
  const ffmpeg = getFfmpegPath()
  if (!ffmpeg) throw new Error('FFmpeg haipatikani kwenye seva; siwezi kuunganisha sauti na video.')
  await execFileAsync(ffmpeg, [
    '-y', '-i', videoPath, '-i', audioPath,
    '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart', '-shortest', outputPath
  ], { timeout: 180000, maxBuffer: 10 * 1024 * 1024 })
  const stat = fs.statSync(outputPath)
  if (stat.size < 1000 || stat.size > MAX_BYTES) {
    throw new Error(stat.size > MAX_BYTES ? 'Video iliyounganishwa imezidi 64 MB.' : 'FFmpeg haikutengeneza MP4 sahihi.')
  }
  return fs.readFileSync(outputPath)
}

export default {
  name: 'ytmp4',
  aliases: ['video', 'youtubevideo', 'dl'],
  category: 'media',
  desc: 'Download authorized YouTube videos using Prexzy API with audio.',
  async run(zuko) {
    const query = String(zuko.text || '').trim()
    if (!query) return zuko.reply('Matumizi: .ytmp4 <YouTube link>')

    await zuko.react('🎬').catch(() => {})
    let dir
    try {
      if (!isYoutubeUrl(query)) throw new Error('Tuma link halali ya YouTube (youtu.be au youtube.com).')
      await zuko.reply('⏳ *Napata video na sauti kupitia Prexzy API…*\\n⚠️ Kikomo cha faili la mwisho: 64 MB.')
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prince-yt-'))
      const [video, audio] = await Promise.all([
        getApiMedia('video', query),
        getApiMedia('audio', query)
      ])
      const videoPath = path.join(dir, 'video.mp4')
      const audioPath = path.join(dir, 'audio')
      const outputPath = path.join(dir, 'merged.mp4')
      await Promise.all([
        downloadMedia(video.url, videoPath),
        downloadMedia(audio.url, audioPath)
      ])
      const buffer = await muxVideo(videoPath, audioPath, outputPath)
      const title = video.title || audio.title || 'YouTube video'
      await zuko.sock.sendMessage(zuko.jid, {
        video: buffer,
        mimetype: 'video/mp4',
        fileName: safeName(title) + '.mp4',
        caption: '🎬 *' + title + '*\\n🔊 Sauti imeunganishwa\\n🔗 ' + query + '\\n🏷️ Prexzy API'
      }, { quoted: zuko.msg })
      await zuko.react('✅').catch(() => {})
    } catch (error) {
      console.error('[ytmp4 prexzy]', error)
      await zuko.reply('❌ *YouTube video download imeshindwa*\\n' + String(error?.message || error).slice(0, 450))
      await zuko.react('❌').catch(() => {})
    } finally {
      if (dir) {
        try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
      }
    }
  }
}
