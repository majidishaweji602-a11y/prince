// ⟦ZUKO⟧ YouTube / media — .play: Nexray ytmp3 first, yt-dlp as backup
// yt-dlp binary is fetched automatically (see lib/ytdlp.js).
// Optional env: YTDLP_PATH, YT_COOKIES, YT_PROXY, NEXRAY_URL
import { execFile } from 'node:child_process'
import axios from 'axios'
import { ensureYtdlp, ytdlpMedia } from './ytdlp.js'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const http = axios.create({
  timeout: 60000,
  validateStatus: () => true,
  maxRedirects: 5
})

export function isYoutubeUrl(v) {
  return /(?:youtube\.com|youtu\.be|music\.youtube\.com)/i.test(String(v || ''))
}

export function cleanName(name) {
  return (
    String(name || 'media')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/[^\w\s.-]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || 'media'
  )
}

function extractId(url) {
  const s = String(url)
  const m =
    s.match(/[?&]v=([\w-]{11})/) ||
    s.match(/youtu\.be\/([\w-]{11})/) ||
    s.match(/shorts\/([\w-]{11})/)
  return m ? m[1] : null
}

function normalizeUrl(u) {
  let s = String(u || '').trim()
  if (!s) return null
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`
  return s
}

export async function ytSearch(query, limit = 5) {
  const q = String(query || '').trim()
  if (!q) return []
  if (isYoutubeUrl(q)) {
    const id = extractId(q)
    const url = normalizeUrl(q)
    return id
      ? [{
          id,
          title: q,
          url: `https://www.youtube.com/watch?v=${id}`,
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
        }]
      : [{ id: '', title: q, url, thumbnail: null }]
  }

  // Piped instances
  const pipes = [
    `https://piped.video/api/v1/search?q=${encodeURIComponent(q)}&filter=videos`,
    `https://api.piped.private.coffee/search?q=${encodeURIComponent(q)}&filter=videos`,
    `https://pipedapi.kavin.rocks/search?q=${encodeURIComponent(q)}&filter=videos`
  ]
  for (const ep of pipes) {
    try {
      const res = await http.get(ep, {
        timeout: 20000,
        headers: { 'User-Agent': UA, Accept: 'application/json' }
      })
      const items = Array.isArray(res.data) ? res.data : res.data?.items || res.data?.results || []
      const out = []
      for (const item of items) {
        if (out.length >= limit) break
        if (item?.type && item.type !== 'video' && item.type !== 'stream') continue
        const id = item.url?.match(/([\w-]{11})$/)?.[1] || item.id || item.videoId
        if (!id || id.length !== 11) continue
        out.push({
          id,
          title: item.title || id,
          url: item.url?.startsWith('http') ? item.url : `https://www.youtube.com/watch?v=${id}`,
          thumbnail: item.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          views: typeof item.views === 'number' && item.views >= 0 ? item.views : null,
          year: item.uploaded && item.uploaded > 0 ? new Date(item.uploaded).getFullYear() : null
        })
      }
      if (out.length) return out
    } catch {}
  }

  // YouTube HTML fallback
  const res = await http.get('https://www.youtube.com/results', {
    params: { search_query: q },
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
    timeout: 25000
  })
  const html = String(res.data || '')
  const results = []
  const seen = new Set()
  const re = /"videoId":"([\w-]{11})".*?"title":\{"runs":\[\{"text":"(.*?)"\}/g
  let m
  while ((m = re.exec(html)) && results.length < limit) {
    if (seen.has(m[1])) continue
    seen.add(m[1])
    results.push({
      id: m[1],
      title: m[2].replace(/\\u0026/g, '&').replace(/\\"/g, '"'),
      url: `https://www.youtube.com/watch?v=${m[1]}`,
      thumbnail: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg`
    })
  }
  return results
}

/** Views + year from the YouTube watch page (never throws) */
export async function fetchViewsAndYear(videoIdOrUrl) {
  const id = /^[\w-]{11}$/.test(String(videoIdOrUrl)) ? videoIdOrUrl : extractId(videoIdOrUrl)
  if (!id) return { views: null, year: null }
  try {
    const res = await http.get(`https://www.youtube.com/watch?v=${id}`, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      timeout: 15000
    })
    const html = String(res.data || '')
    const viewsM =
      html.match(/itemprop="interactionCount"\s+content="(\d+)"/) ||
      html.match(/"viewCount":"(\d+)"/)
    const dateM =
      html.match(/itemprop="datePublished"\s+content="(\d{4})-\d{2}-\d{2}"/) ||
      html.match(/"publishDate":"(\d{4})-\d{2}-\d{2}"/)
    return {
      views: viewsM ? parseInt(viewsM[1], 10) : null,
      year: dateM ? parseInt(dateM[1], 10) : null
    }
  } catch {
    return { views: null, year: null }
  }
}

/** 1234567 → "1.2M" */
export function formatViews(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return null
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

// ───────── yt-dlp ─────────

/** Run yt-dlp and return stdout (rejects with the last ERROR line) */
async function ytdlpRun(args, ms = 120000) {
  const bin = await ensureYtdlp()
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: ms, maxBuffer: 30 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const lines = String(stderr || err.message || '').trim().split('\n').filter(Boolean).reverse()
        const line = lines.find((l) => /error/i.test(l)) || lines[0] || err.message
        return reject(new Error(String(line).replace(/^ERROR:\s*/i, '').slice(0, 300)))
      }
      resolve(String(stdout || ''))
    })
  })
}

function pickDirectUrl(j) {
  if (j?.url && /^https?:\/\//i.test(j.url)) return j.url
  const rf = j?.requested_formats?.[0]?.url
  if (rf) return rf
  const f = (j?.formats || []).filter((x) => x?.url && /^https?:\/\//i.test(x.url)).pop()
  return f?.url || null
}

function mimeFromExt(ext, kind) {
  const e = String(ext || '').toLowerCase()
  if (kind === 'audio') {
    return { m4a: 'audio/mp4', mp4: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm' }[e] || 'audio/mpeg'
  }
  return e === 'webm' ? 'video/webm' : 'video/mp4'
}

/**
 * Direct media link via yt-dlp (-j). kind: 'audio' | 'video'.
 * Works for YouTube and the other sites yt-dlp supports (TikTok, Instagram, Facebook, ...).
 */
async function ytdlpResolve(kind, pageUrl) {
  const url = normalizeUrl(pageUrl)
  const yt = isYoutubeUrl(url)
  const fmt =
    kind === 'audio'
      ? 'bestaudio[ext=m4a]/bestaudio/best'
      : yt
        ? 'best[ext=mp4][height<=720]/best[ext=mp4]/best'
        : 'best[ext=mp4]/best'
  const base = [
    '--no-playlist', '--no-warnings', '--no-progress', '--no-update',
    '--socket-timeout', '20', '--retries', '2',
    '-f', fmt, '-j'
  ]
  if (process.env.YT_PROXY) base.push('--proxy', process.env.YT_PROXY)
  let cookieFile = null
  if (process.env.YT_COOKIES) {
    const fs = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    cookieFile = path.join(os.tmpdir(), `ytck-${process.pid}.txt`)
    fs.writeFileSync(cookieFile, process.env.YT_COOKIES.replace(/\\n/g, '\n'))
    base.push('--cookies', cookieFile)
  }
  // default client first, then alternative YouTube clients (helps against bot checks)
  const attempts = yt
    ? [[], ['--extractor-args', 'youtube:player_client=android_vr'], ['--extractor-args', 'youtube:player_client=tv'], ['--extractor-args', 'youtube:player_client=web_safari']]
    : [[]]
  let lastErr
  try {
    for (const extra of attempts) {
      try {
        const out = await ytdlpRun([...base, ...extra, url])
        const j = JSON.parse(out.trim().split('\n')[0])
        const direct = pickDirectUrl(j)
        if (!direct) throw new Error('yt-dlp returned no direct link')
        return {
          url: direct,
          title: j.title || '',
          mimetype: mimeFromExt(j.ext, kind),
          source: 'yt-dlp'
        }
      } catch (e) {
        lastErr = e
      }
    }
  } finally {
    if (cookieFile) { try { (await import('node:fs')).rmSync(cookieFile, { force: true }) } catch {} }
  }
  throw lastErr || new Error('yt-dlp failed')
}

/** YouTube → direct link (used by .aio) */
export async function resolveYoutube(kind, videoUrl) {
  return ytdlpResolve(kind === 'audio' ? 'audio' : 'video', videoUrl)
}

/** Any supported URL (TikTok / Instagram / Facebook / ...) → direct video link */
export async function resolveAnyUrl(pageUrl) {
  return { ...(await ytdlpResolve('video', pageUrl)), platform: 'aio' }
}

export async function downloadBuffer(url, maxBytes = 90 * 1024 * 1024) {
  const res = await http.get(url, {
    responseType: 'arraybuffer',
    timeout: 120000,
    maxContentLength: maxBytes,
    maxBodyLength: maxBytes,
    headers: {
      'User-Agent': UA,
      Accept: '*/*'
    }
  })
  if (res.status >= 400) throw new Error(`Download HTTP ${res.status}`)
  const buf = Buffer.from(res.data)
  const head = buf.subarray(0, 32).toString('utf8').toLowerCase()
  if (head.includes('<html') || head.includes('<!doctype')) {
    throw new Error('Download returned HTML instead of media')
  }
  if (buf.length < 1000) throw new Error('Downloaded file too small / empty')
  return buf
}

const NEXRAY_URL = process.env.NEXRAY_URL || 'https://api.nexray.eu.cc/downloader/v1/ytmp3'

/** Nexray ytmp3 (fast, 320k) → { buf, media } */
async function nexrayAudio(videoUrl, maxBytes) {
  const res = await http.get(NEXRAY_URL, {
    params: { url: normalizeUrl(videoUrl) },
    timeout: 45000,
    headers: { 'User-Agent': UA, Accept: 'application/json' }
  })
  const d = res.data
  if (res.status >= 400 || d?.status === false) {
    throw new Error(d?.message || d?.error || `HTTP ${res.status}`)
  }
  const r = d?.result || {}
  if (!r.url || !/^https?:\/\//i.test(r.url)) throw new Error('no url in answer')
  const buf = await downloadBuffer(r.url, maxBytes)
  const mimetype = /mime=audio%2Fmp4|\.m4a/i.test(r.url) ? 'audio/mp4' : 'audio/mpeg'
  return { buf, media: { title: r.title || '', mimetype, source: 'nexray' } }
}

/** YouTube audio for .play: Nexray first, yt-dlp as backup → { buf, media } */
export async function fetchYoutubeAudio(videoUrl, maxBytes = 25 * 1024 * 1024) {
  const errors = []
  try {
    return await nexrayAudio(videoUrl, maxBytes)
  } catch (e) {
    errors.push(`nexray: ${e?.message || e}`)
  }
  try {
    const r = await ytdlpMedia('audio', normalizeUrl(videoUrl), maxBytes)
    return {
      buf: r.buf,
      media: { title: r.title || '', mimetype: r.mimetype, source: 'yt-dlp' }
    }
  } catch (e) {
    errors.push(`yt-dlp: ${e?.message || e}`)
  }
  throw new Error(errors.join(' | ').slice(0, 900))
}

export const sources = { API_ENDPOINT: 'yt-dlp (github.com/yt-dlp/yt-dlp)' }
