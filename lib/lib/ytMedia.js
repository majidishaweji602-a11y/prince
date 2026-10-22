// ⟦ZUKO⟧ YouTube media — audio via Silatech ytmp3 ONLY
// GET https://api.silatech.site/downloader/ytmp3?url=
// Optional env: SILA_YTMP3_API (override URL)
import axios from 'axios'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const SILA_YTMP3 = (process.env.SILA_YTMP3_API || 'https://api.silatech.site/downloader/ytmp3').replace(/\/$/, '')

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

  // Piped instances (same as prior play scrapes)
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

/** Silatech ytmp3 — the only download API */
function findLink(o, depth = 0) {
  if (!o || depth > 4) return null
  if (typeof o === 'string') return /^https?:\/\//i.test(o) ? o : null
  for (const k of ['downloadUrl', 'download_url', 'download', 'dl', 'url', 'link', 'audio', 'result', 'data']) {
    if (o[k]) { const f = findLink(o[k], depth + 1); if (f) return f }
  }
  return null
}

async function silaResolve(pageUrl) {
  const res = await http.get(SILA_YTMP3, {
    params: { url: normalizeUrl(pageUrl) },
    timeout: 60000,
    headers: { 'User-Agent': UA, Accept: 'application/json' }
  })
  const data = res.data
  if (res.status >= 400 || typeof data === 'string') throw new Error(`Silatech API HTTP ${res.status}`)
  if (data?.status === false || data?.success === false) {
    throw new Error(data?.message || data?.error || 'Silatech API returned an error')
  }
  const fileUrl = findLink(data)
  if (!fileUrl) throw new Error('Silatech API returned no download link')
  const d = data?.result || data?.data || data || {}
  return { url: fileUrl, title: d.title || data?.title || '', mimetype: 'audio/mpeg', source: 'silatech' }
}

/** Audio only. Video is not supported. */
export async function resolveYoutube(kind, videoUrl) {
  if (kind !== 'audio') throw new Error('Video download is disabled — only audio (Silatech ytmp3) is available.')
  return silaResolve(videoUrl)
}

/** Kept so other commands still import cleanly — non-YouTube resolver was removed. */
export async function resolveAnyUrl() {
  throw new Error('This downloader was removed — only YouTube audio (Silatech ytmp3) is available.')
}

export async function downloadBuffer(url, maxBytes = 90 * 1024 * 1024) {
  const res = await http.get(url, {
    responseType: 'arraybuffer',
    timeout: 120000,
    maxContentLength: maxBytes,
    maxBodyLength: maxBytes,
    headers: { 'User-Agent': UA, Accept: '*/*' }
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

export const sources = { SILA_YTMP3 }
