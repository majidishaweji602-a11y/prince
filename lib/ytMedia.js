// ⟦ZUKO⟧ YouTube / media
// YouTube audio (.play): OmegaTech only — /api/Search/yt-mp3 (api.omegatech.app)
// Any other URL (TikTok/IG/FB via resolveAnyUrl): Prexzy — GET /download/aio?url=
import axios from 'axios'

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
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          views: null,
          uploadedDate: null,
          year: null
        }]
      : [{ id: '', title: q, url, thumbnail: null, views: null, uploadedDate: null, year: null }]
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
        const year =
          (item.uploaded && item.uploaded > 0
            ? new Date(item.uploaded).getFullYear()
            : null) ||
          (() => {
            const m = String(item.uploadedDate || '').match(/(\d+)\s+year/i)
            return m ? new Date().getFullYear() - parseInt(m[1], 10) : null
          })()
        out.push({
          id,
          title: item.title || id,
          url: item.url?.startsWith('http') ? item.url : `https://www.youtube.com/watch?v=${id}`,
          thumbnail: item.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          views: typeof item.views === 'number' && item.views >= 0 ? item.views : null,
          uploadedDate: item.uploadedDate || null,
          year: year || null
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
      thumbnail: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg`,
      views: null,
      uploadedDate: null,
      year: null
    })
  }
  return results
}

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

export function formatViews(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return null
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

// ───────── OmegaTech — the ONLY YouTube audio API ─────────
const OMEGA_BASES = [
  (process.env.OMEGA_API || 'https://api.omegatech.app').replace(/\/$/, ''),
  'https://omegatech-api.dixonomega.tech'
].filter((v, i, a) => a.indexOf(v) === i)
const OMEGA_PATH = '/api/Search/yt-mp3'

const MIN_AUDIO_BYTES = 20 * 1024

function parseDuration(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'number' && Number.isFinite(v)) return v
  const s = String(v).trim()
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s)
  const parts = s.split(':').map((p) => parseInt(p, 10))
  if (parts.some(Number.isNaN) || !parts.length) return null
  return parts.reduce((acc, p) => acc * 60 + p, 0)
}

function pickFileUrl(o, depth = 0) {
  if (!o || depth > 3) return null
  if (typeof o === 'string') return /^https?:\/\//i.test(o) ? o : null
  if (typeof o !== 'object') return null
  const prefer = ['download_url', 'downloadUrl', 'download', 'url', 'link', 'mp3', 'audio']
  for (const k of prefer) {
    const v = pickFileUrl(o[k], depth + 1)
    if (v) return v
  }
  for (const [k, v] of Object.entries(o)) {
    if (/thumb|image|cover|poster|avatar/i.test(k)) continue
    const f = pickFileUrl(v, depth + 1)
    if (f) return f
  }
  return null
}

async function omegaResolve(videoUrl, kind) {
  if (kind !== 'audio') throw new Error('omegatech: audio only')
  const target = normalizeUrl(videoUrl)
  const errors = []
  for (const base of OMEGA_BASES) {
    try {
      const res = await http.get(`${base}${OMEGA_PATH}`, {
        params: { url: target, query: target, q: target },
        timeout: 45000,
        headers: { 'User-Agent': UA, Accept: 'application/json' }
      })
      const d = res.data
      if (res.status >= 400 || d?.status === false || d?.success === false) {
        throw new Error(d?.message || d?.error || `HTTP ${res.status}`)
      }
      const r = d?.result || d?.data || d || {}
      const fileUrl = pickFileUrl(r) || pickFileUrl(d)
      if (!fileUrl) throw new Error('no download url in response')

      const filesize = Number(r.filesize ?? r.size ?? r.filesize_bytes) || null
      if (filesize !== null && filesize < MIN_AUDIO_BYTES) {
        throw new Error(`reported filesize too small (${filesize} bytes)`)
      }
      return {
        url: fileUrl,
        title: r.title || r.name || '',
        duration: parseDuration(r.duration),
        filesize,
        mimetype: 'audio/mpeg',
        source: 'omegatech'
      }
    } catch (e) {
      errors.push(`${base.replace(/^https?:\/\//, '')}: ${e?.message || e}`)
    }
  }
  throw new Error(errors.join(' | '))
}

function youtubeProviders(kind, videoUrl) {
  return [['omegatech', () => omegaResolve(videoUrl, kind)]]
}

export async function resolveYoutube(kind, videoUrl) {
  const providers = youtubeProviders(kind, videoUrl)
  const errors = []
  for (const [name, run] of providers) {
    try {
      const r = await run()
      if (r?.url) return r
    } catch (e) {
      errors.push(`${name}: ${e?.message || e}`)
    }
  }
  throw new Error(errors.join(' → '))
}

// ───────── Prexzy — only for non-YouTube links (TikTok/IG/FB via .aio) ─────────
const PREXZY_BASE = (process.env.PREXZY_API || 'https://prexzyapis.com').replace(/\/$/, '')

async function prexzyResolve(pageUrl, kind) {
  const res = await http.get(`${PREXZY_BASE}/download/aio`, {
    params: { url: normalizeUrl(pageUrl) },
    timeout: 60000,
    headers: { 'User-Agent': UA, Accept: 'application/json' }
  })
  const json = res.data
  if (res.status >= 400 || !json?.status || !json?.data?.status) {
    throw new Error(json?.message || `Prexzy HTTP ${res.status}`)
  }
  const d = json.data
  const medias = Array.isArray(d.medias) ? d.medias : []
  const num = (m) => parseInt(String(m.quality || '0').replace(/\D/g, ''), 10) || 0

  if (kind === 'audio') {
    const audio = medias.filter((m) => m.type === 'audio' && m.url)
    if (!audio.length) throw new Error('Prexzy: no audio track')
    const pick =
      audio.find((m) => m.extension === 'mp3' && num(m) === 128) ||
      audio.find((m) => m.extension === 'mp3') ||
      audio[0]
    return {
      url: pick.url,
      title: d.title || '',
      mimetype: pick.extension === 'mp3' ? 'audio/mpeg' : 'audio/mp4',
      source: 'prexzy'
    }
  }

  const video = medias
    .filter((m) => m.type === 'video' && m.url)
    .sort((a, b) => num(b) - num(a))
  if (!video.length) throw new Error('Prexzy: no video track')
  const pick = video.find((m) => num(m) <= 720) || video[video.length - 1]
  return {
    url: pick.url,
    title: d.title || '',
    mimetype: 'video/mp4',
    source: 'prexzy'
  }
}

/** Any supported URL (non-YT too) via Prexzy aio */
export async function resolveAnyUrl(pageUrl) {
  return { ...(await prexzyResolve(pageUrl, 'video')), platform: 'aio' }
}

export async function downloadBuffer(url, maxBytes = 90 * 1024 * 1024, minBytes = 20 * 1024) {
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
  const head = buf.subarray(0, 64).toString('utf8').toLowerCase().trim()
  if (head.includes('<html') || head.includes('<!doctype')) {
    throw new Error('Download returned HTML instead of media')
  }
  if (head.startsWith('{') || head.startsWith('[')) {
    throw new Error(`Download returned JSON instead of media (${buf.length} bytes): ${head.slice(0, 120)}`)
  }
  if (buf.length < minBytes) {
    throw new Error(`Downloaded file too small (${buf.length} bytes) — likely not real audio`)
  }
  return buf
}

/** Resolve AND download YouTube audio in one go. */
export async function fetchYoutubeAudio(videoUrl, maxBytes = 25 * 1024 * 1024) {
  const providers = youtubeProviders('audio', videoUrl)
  const errors = []
  for (const [name, run] of providers) {
    let media
    try {
      media = await run()
      if (!media?.url) throw new Error('no download url in response')
    } catch (e) {
      errors.push(`${name} (resolve): ${e?.message || e}`)
      continue
    }
    try {
      const buf = await downloadBuffer(media.url, maxBytes)
      return { buf, media }
    } catch (e) {
      errors.push(`${name} (download): ${e?.message || e}`)
    }
  }
  throw new Error(errors.join(' → '))
}

export const sources = { OMEGA_BASE: OMEGA_BASES[0], PREXZY_BASE }
