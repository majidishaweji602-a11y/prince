// ⟦ZUKO⟧ YouTube / media — OmegaTech API only
// (Search/yt-mp3 is search-only; downloads use OmegaTech's /api/download/* routes)
import axios from 'axios'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const OMEGA_BASE = (process.env.OMEGA_API || 'https://api.omegatech.app').replace(/\/$/, '')
// Tried in order — first one that returns a real (non-YouTube) file link wins.
const OMEGA_PATHS = ['/api/download/yt-dl', '/api/download/play', '/api/download/Yt-mate']
const API_ENDPOINT = OMEGA_BASE + OMEGA_PATHS[0]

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

/** First http link in the response that is not a YouTube page or a thumbnail */
function findUrl(obj, depth = 0, key = '') {
  if (!obj || depth > 5) return null
  if (typeof obj === 'string') {
    if (!/^https?:\/\//i.test(obj)) return null
    if (/youtube\.com|youtu\.be|ytimg\.com/i.test(obj)) return null
    if (/thumb|image|cover|poster|avatar/i.test(key)) return null
    return obj
  }
  if (typeof obj !== 'object') return null
  const first = ['download_url', 'downloadUrl', 'download', 'dl', 'link', 'url', 'audio', 'mp3']
  for (const k of first) {
    const f = findUrl(obj[k], depth + 1, k)
    if (f) return f
  }
  for (const [k, v] of Object.entries(obj)) {
    const f = findUrl(v, depth + 1, k)
    if (f) return f
  }
  return null
}

/** Parameter sets tried per route (OmegaTech wants action + videoId on some routes) */
function omegaVariants(pageUrl) {
  const url = normalizeUrl(pageUrl)
  const videoId = extractId(url) || undefined
  const base = { action: 'download', url, videoId }
  return [
    base,
    { ...base, format: 'mp4', quality: '360' },
    { ...base, format: 'mp3' }
  ]
}

/** One OmegaTech route + one parameter set → { url, title, ... } or throws */
async function omegaResolveAt(path, params) {
  const res = await http.get(OMEGA_BASE + path, {
    params,
    timeout: 60000,
    headers: { 'User-Agent': UA, Accept: 'application/json' }
  })
  const data = res.data
  console.log('[omega]', path, res.status, JSON.stringify(data).slice(0, 400))
  if (typeof data === 'string' && data.trim().startsWith('<')) {
    throw new Error(`HTML (HTTP ${res.status})`)
  }
  if (res.status >= 400 || data?.status === false || data?.success === false) {
    throw new Error(data?.message || data?.msg || data?.error || `HTTP ${res.status}`)
  }
  const fileUrl = findUrl(data)
  if (!fileUrl) throw new Error(`no file link: ${JSON.stringify(data).slice(0, 160)}`)
  const block = data?.result || data?.data || data || {}
  return {
    url: fileUrl,
    title: block.title || data?.title || '',
    mimetype: /\.mp4(\?|$)/i.test(fileUrl) ? 'audio/mp4' : 'audio/mpeg',
    source: 'omegatech'
  }
}

/** YouTube → OmegaTech link only (first route/params that answers) */
export async function resolveYoutube(kind, videoUrl) {
  if (kind !== 'audio') throw new Error('audio only')
  const errors = new Set()
  for (const p of OMEGA_PATHS) {
    for (const params of omegaVariants(videoUrl)) {
      try { return await omegaResolveAt(p, params) } catch (e) { errors.add(`${p.split('/').pop()}: ${e?.message || e}`) }
    }
  }
  throw new Error([...errors].join(' | ').slice(0, 900))
}

/** Kept for compatibility — uses the same API */
export async function resolveAnyUrl(pageUrl) {
  return resolveYoutube('audio', pageUrl)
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

/** Resolve + download in one go: every route x every parameter set → { buf, media } */
export async function fetchYoutubeAudio(videoUrl, maxBytes = 25 * 1024 * 1024) {
  const errors = new Set()
  for (const p of OMEGA_PATHS) {
    const name = p.split('/').pop()
    for (const params of omegaVariants(videoUrl)) {
      let media
      try {
        media = await omegaResolveAt(p, params)
      } catch (e) {
        errors.add(`${name}: ${e?.message || e}`)
        continue
      }
      try {
        const buf = await downloadBuffer(media.url, maxBytes)
        return { buf, media }
      } catch (e) {
        errors.add(`${name} (download): ${e?.message || e}`)
      }
    }
  }
  throw new Error([...errors].join(' | ').slice(0, 900))
}

export const sources = { API_ENDPOINT }
