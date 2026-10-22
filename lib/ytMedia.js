// ⟦ZUKO⟧ YouTube / media — Omnify AIO (scraped) → BK9 (scraped)
import axios from 'axios'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const OMNIFY_BASE = (process.env.OMNIFY_API || 'https://api-aio.omnifylabs.sbs').replace(/\/$/, '')
const BK9_BASE = (process.env.BK9_API || 'https://api.bk9.dev').replace(/\/$/, '')

const OMNIFY_HEADERS = {
  'User-Agent': UA,
  Accept: 'application/json',
  'Content-Type': 'application/json',
  Origin: 'https://aio.omnifylabs.sbs',
  Referer: 'https://aio.omnifylabs.sbs/'
}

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
          thumbnail: item.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
        })
      }
      if (out.length) return out
    } catch {}
  }

  // YouTube HTML fallback (parses ytInitialData, falls back to regex)
  const res = await http.get('https://www.youtube.com/results', {
    params: { search_query: q, hl: 'en' },
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'CONSENT=YES+1; SOCS=CAI' },
    timeout: 25000
  })
  const html = String(res.data || '')
  const results = []
  const seen = new Set()
  const push = (id, title) => {
    if (!id || seen.has(id) || results.length >= limit) return
    seen.add(id)
    results.push({
      id,
      title: title || id,
      url: `https://www.youtube.com/watch?v=${id}`,
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
    })
  }
  try {
    const m = html.match(/var ytInitialData\s*=\s*(\{.*?\});<\/script>/s)
    if (m) {
      const walk = (o) => {
        if (!o || typeof o !== 'object' || results.length >= limit) return
        if (o.videoRenderer?.videoId) {
          push(o.videoRenderer.videoId, o.videoRenderer.title?.runs?.[0]?.text)
          return
        }
        for (const v of Object.values(o)) walk(v)
      }
      walk(JSON.parse(m[1]))
    }
  } catch {}
  if (!results.length) {
    const re = /"videoId":"([\w-]{11})".*?"title":\{"runs":\[\{"text":"(.*?)"\}/g
    let m
    while ((m = re.exec(html)) && results.length < limit) {
      push(m[1], m[2].replace(/\\u0026/g, '&').replace(/\\"/g, '"'))
    }
  }
  return results
}

/** Omnify resolve — POST /api/v1/media/resolve */
async function omnifyResolve(pageUrl) {
  const targetUrl = normalizeUrl(pageUrl)
  const res = await http.post(
    `${OMNIFY_BASE}/api/v1/media/resolve`,
    { url: targetUrl },
    { headers: OMNIFY_HEADERS, timeout: 60000 }
  )
  const json = res.data
  if (res.status >= 400 || json?.status === 'error') {
    throw new Error(json?.message || `Omnify HTTP ${res.status}`)
  }
  return {
    platform: json?.platform || json?.data?.platform || 'unknown',
    data: json?.data || json || {}
  }
}

function pickFromOmnify(data, kind) {
  const formats = Array.isArray(data.formats) ? data.formats : []
  if (kind === 'audio') {
    const audio = formats.filter((f) => f?.type === 'audio' && f?.url)
    if (audio.length) {
      audio.sort((a, b) => {
        const ba = parseInt(String(a.quality || a.bitrate || '0').replace(/\D/g, ''), 10) || 0
        const bb = parseInt(String(b.quality || b.bitrate || '0').replace(/\D/g, ''), 10) || 0
        return bb - ba
      })
      return {
        url: audio[0].url,
        title: data.title || '',
        mimetype: audio[0].mimeType || audio[0].mimetype || 'audio/mp4',
        source: 'omnify'
      }
    }
    if (data.audioUrl) {
      return { url: data.audioUrl, title: data.title || '', mimetype: 'audio/mp4', source: 'omnify' }
    }
    throw new Error('Omnify: no audio track')
  }

  // video
  const video = formats.filter((f) => (f?.type === 'video' || f?.type === 'muxed') && f?.url)
  if (video.length) {
    video.sort((a, b) => {
      const ba = parseInt(String(a.quality || a.height || '0').replace(/\D/g, ''), 10) || 0
      const bb = parseInt(String(b.quality || b.height || '0').replace(/\D/g, ''), 10) || 0
      return bb - ba
    })
    // prefer <= 720 for WA size
    const preferred = video.find((f) => {
      const q = parseInt(String(f.quality || f.height || '0').replace(/\D/g, ''), 10) || 0
      return q > 0 && q <= 720
    }) || video[video.length - 1]
    return {
      url: preferred.url,
      title: data.title || '',
      mimetype: preferred.mimeType || preferred.mimetype || 'video/mp4',
      source: 'omnify'
    }
  }
  if (data.videoUrl || data.url) {
    return {
      url: data.videoUrl || data.url,
      title: data.title || '',
      mimetype: 'video/mp4',
      source: 'omnify'
    }
  }
  throw new Error('Omnify: no video track')
}

/** BK9 fallback — GET /download/youtube?url=&type=audio */
async function bk9Resolve(pageUrl, kind) {
  if (!isYoutubeUrl(pageUrl)) throw new Error('BK9 is YouTube-only')
  const qs = new URLSearchParams({ url: normalizeUrl(pageUrl) })
  if (kind === 'audio') qs.set('type', 'audio')

  const res = await http.get(`${BK9_BASE}/download/youtube?${qs}`, {
    timeout: 60000,
    headers: { 'User-Agent': UA, Accept: 'application/json', Referer: 'https://api.bk9.dev/' }
  })
  const data = res.data
  if (typeof data === 'string' && data.trim().startsWith('<!')) {
    throw new Error(`BK9 HTML response (HTTP ${res.status})`)
  }
  if (res.status >= 400 || data?.status === false) {
    throw new Error(data?.msg || data?.message || `BK9 HTTP ${res.status}`)
  }
  const block = data.BK9 || data.result || data.data || {}
  const fileUrl = block.url || block.downloadUrl || block.download_url || data.url
  if (!fileUrl) throw new Error('BK9 returned no download URL')
  return {
    url: fileUrl,
    title: block.title || data.title || '',
    mimetype: kind === 'audio' ? 'audio/mpeg' : 'video/mp4',
    source: 'bk9'
  }
}

/** Extra best-effort public resolvers (tolerant JSON parsing) */
const EXTRA = [
  (u, kind) => `https://api.siputzx.my.id/api/d/${kind === 'audio' ? 'ytmp3' : 'ytmp4'}?url=${encodeURIComponent(u)}`,
  (u, kind) => `https://api.ryzendesu.vip/api/downloader/${kind === 'audio' ? 'ytmp3' : 'ytmp4'}?url=${encodeURIComponent(u)}`,
  (u, kind) => `https://api.nekolabs.web.id/downloader/youtube/${kind === 'audio' ? 'v1?format=mp3' : 'v1?format=360'}&url=${encodeURIComponent(u)}`
]

function findUrl(o, depth = 0) {
  if (!o || depth > 4) return null
  if (typeof o === 'string') return /^https?:\/\//i.test(o) ? o : null
  for (const k of ['dl', 'download', 'downloadUrl', 'download_url', 'url', 'link', 'result', 'data']) {
    if (o[k]) { const f = findUrl(o[k], depth + 1); if (f) return f }
  }
  return null
}

async function extraResolve(pageUrl, kind) {
  const errs = []
  for (const make of EXTRA) {
    const ep = make(pageUrl, kind)
    try {
      const res = await http.get(ep, { timeout: 45000, headers: { 'User-Agent': UA, Accept: 'application/json' } })
      if (res.status >= 400 || typeof res.data === 'string') throw new Error(`HTTP ${res.status}`)
      const fileUrl = findUrl(res.data)
      if (!fileUrl) throw new Error('no url in response')
      const d = res.data?.data || res.data?.result || res.data || {}
      return {
        url: fileUrl,
        title: d.title || '',
        mimetype: kind === 'audio' ? 'audio/mpeg' : 'video/mp4',
        source: new URL(ep).hostname
      }
    } catch (e) {
      errs.push(`${new URL(ep).hostname}: ${e.message}`)
    }
  }
  throw new Error(errs.join(' | '))
}

/** Omnify first → BK9 → extra resolvers */
export async function resolveYoutube(kind, videoUrl) {
  const url = normalizeUrl(videoUrl)
  let lastErr
  try {
    const { data } = await omnifyResolve(url)
    return pickFromOmnify(data, kind)
  } catch (e) {
    lastErr = e
  }
  let bkErr
  try {
    return await bk9Resolve(url, kind)
  } catch (e) {
    bkErr = e
  }
  try {
    return await extraResolve(url, kind)
  } catch (e) {
    throw new Error(
      `Omnify: ${lastErr?.message || lastErr} → BK9: ${bkErr?.message} → Extra: ${e.message}`.slice(0, 600)
    )
  }
}

/** Also export for non-YT aio via Omnify only */
export async function resolveAnyUrl(pageUrl) {
  const { platform, data } = await omnifyResolve(pageUrl)
  try {
    return { ...pickFromOmnify(data, 'video'), platform }
  } catch {
    return { ...pickFromOmnify(data, 'audio'), platform }
  }
}

export async function downloadBuffer(url, maxBytes = 90 * 1024 * 1024) {
  const res = await http.get(url, {
    responseType: 'arraybuffer',
    timeout: 120000,
    maxContentLength: maxBytes,
    maxBodyLength: maxBytes,
    headers: /omnifylabs/i.test(String(url))
      ? { 'User-Agent': UA, Accept: '*/*', Referer: 'https://aio.omnifylabs.sbs/', Origin: 'https://aio.omnifylabs.sbs' }
      : { 'User-Agent': UA, Accept: '*/*' }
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

export const sources = { OMNIFY_BASE, BK9_BASE }
