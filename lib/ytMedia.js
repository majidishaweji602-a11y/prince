// ⟦ZUKO⟧ YouTube / media — Omnify AIO (scraped) → BK9 (scraped)
// Omnify: POST https://api-aio.omnifylabs.sbs/api/v1/media/resolve
// BK9:    GET  https://api.bk9.dev/download/youtube?url=&type=audio|video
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

  // 1) yt-search package (npm i yt-search) — no third-party API needed
  try {
    const mod = await import('yt-search')
    const yts = mod.default || mod
    const r = await yts(q)
    const out = (r?.videos || []).slice(0, limit).map((v) => ({
      id: v.videoId,
      title: v.title,
      url: v.url,
      thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`
    }))
    if (out.length) return out
  } catch {}

  // 2) Piped instances (many are dead — fallback only)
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

/**
 * Generic GET provider — use this to plug in any new API in 3 lines.
 *  buildUrl(url, kind) -> full request URL
 *  pick(json, kind)    -> { url, title } (throw or return no url if failed)
 */
function makeGetProvider(name, buildUrl, pick) {
  return {
    name,
    yt: true,
    async run(pageUrl, kind) {
      const res = await http.get(buildUrl(pageUrl, kind), {
        timeout: 60000,
        headers: { 'User-Agent': UA, Accept: 'application/json' }
      })
      const data = res.data
      if (typeof data === 'string' && data.trim().startsWith('<')) {
        throw new Error(`${name} HTML response (HTTP ${res.status})`)
      }
      if (res.status >= 400) throw new Error(`${name} HTTP ${res.status}`)
      const out = pick(data, kind) || {}
      if (!out.url) throw new Error(`${name}: no download URL`)
      return {
        url: out.url,
        title: out.title || '',
        mimetype: kind === 'audio' ? 'audio/mpeg' : 'video/mp4',
        source: name
      }
    }
  }
}

// Tried in order. Remove dead ones, add new ones here.
const PROVIDERS = [
  { name: 'omnify', yt: true, run: async (u, k) => pickFromOmnify((await omnifyResolve(u)).data, k) },
  { name: 'bk9', yt: true, run: (u, k) => bk9Resolve(u, k) }
  // EXAMPLE of a new API (replace URL + field names with the real ones):
  // makeGetProvider(
  //   'myapi',
  //   (u, k) => `https://API-YAKO.com/youtube?url=${encodeURIComponent(u)}&type=${k}`,
  //   (j) => ({ url: j?.result?.download_url, title: j?.result?.title })
  // )
]

export async function resolveYoutube(kind, videoUrl) {
  const url = normalizeUrl(videoUrl)
  const errors = []
  for (const p of PROVIDERS) {
    if (!p.yt) continue
    try {
      return await p.run(url, kind)
    } catch (e) {
      errors.push(`${p.name}: ${e.message}`)
    }
  }
  throw new Error(errors.join(' → ') || 'No providers configured')
}

/** Also export for non-YT aio via Omnify only */
export async function resolveAnyUrl(pageUrl) {
  const { platform, data } = await omnifyResolve(pageUrl)
  // try video then audio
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
    headers: {
      'User-Agent': UA,
      Accept: '*/*',
      Referer: 'https://aio.omnifylabs.sbs/',
      Origin: 'https://aio.omnifylabs.sbs'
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

export const sources = { OMNIFY_BASE, BK9_BASE }
