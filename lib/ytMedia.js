// ⟦ZUKO⟧ YouTube / media
// YouTube audio (.play): Nexray — v1/ytmp3 → ytmp3 → savetube (api.nexray.eu.cc)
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
        // uploaded = epoch ms from Piped when available; uploadedDate = text like "3 years ago"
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

/**
 * Best-effort fetch of view count + publish year straight from the watch
 * page's meta tags. Used when the search source (Sila/Prexzy/direct link)
 * didn't already give us views/year. Never throws — returns nulls on failure.
 */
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

/** "1234567" → "1.2M", "8900" → "8.9K" — for a friendly reply line */
export function formatViews(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return null
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

const NEXRAY_BASE = (process.env.NEXRAY_API || 'https://api.nexray.eu.cc').replace(/\/$/, '')

// Minimum plausible size for a real song, in bytes. Used to reject a
// provider's answer early (before even downloading) when it reports a
// filesize that's obviously not a real audio file.
const MIN_AUDIO_BYTES = 20 * 1024

/**
 * Nexray — GET <endpoint>?url=<youtube watch url>
 * Confirmed shape (from /downloader/v1/ytmp3):
 *   { status: true, author, result: { title, duration, filesize, url }, timestamp, response_time }
 * The other two endpoints (ytmp3, savetube) are assumed to answer in a
 * similar shape from the same provider family; field names are matched
 * loosely (result/data, url/downloadUrl/download_url/link) so small
 * differences between them don't break parsing.
 */
// duration comes back either as seconds (number, e.g. 225.46) from
// v1/ytmp3, or as "m:ss"/"h:mm:ss" text (e.g. "3:45") from ytmp3 — normalize
// both to seconds.
function parseDuration(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'number' && Number.isFinite(v)) return v
  const s = String(v).trim()
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s)
  const parts = s.split(':').map((p) => parseInt(p, 10))
  if (parts.some(Number.isNaN) || !parts.length) return null
  return parts.reduce((acc, p) => acc * 60 + p, 0)
}

async function nexrayResolve(endpointPath, videoUrl, kind) {
  if (kind !== 'audio') throw new Error(`nexray-${endpointPath}: audio only`)
  const res = await http.get(`${NEXRAY_BASE}${endpointPath}`, {
    params: { url: normalizeUrl(videoUrl) },
    timeout: 30000,
    headers: { 'User-Agent': UA, Accept: 'application/json' }
  })
  const d = res.data
  if (res.status >= 400 || d?.status === false) {
    throw new Error(d?.message || d?.error || `HTTP ${res.status}`)
  }
  const r = d?.result || d?.data || {}
  const fileUrl = r.url || r.downloadUrl || r.download_url || r.link
  if (!fileUrl) throw new Error('no download url in response')

  // filesize is only reported by some endpoints (e.g. v1/ytmp3) — when
  // absent, this check is simply skipped and downloadBuffer()'s own
  // post-download size check is what catches a too-small response.
  const filesize = Number(r.filesize ?? r.size ?? r.filesize_bytes) || null
  if (filesize !== null && filesize < MIN_AUDIO_BYTES) {
    throw new Error(`reported filesize too small (${filesize} bytes) — not a real song`)
  }

  const name = endpointPath.replace(/^\/downloader\//, 'nexray-')
  return {
    url: fileUrl,
    title: r.title || '',
    duration: parseDuration(r.duration),
    filesize,
    mimetype: 'audio/mpeg',
    source: name
  }
}

/**
 * Providers are tried in order, all from Nexray (confirmed working as of
 * 2026-11-13): v1/ytmp3 → ytmp3 → savetube. To add/remove an API, edit the
 * `providers` array below. Set NEXRAY_API in .env to point at a mirror if
 * api.nexray.eu.cc ever changes host.
 */
function youtubeProviders(kind, videoUrl) {
  return [
    ['nexray-v1-ytmp3', () => nexrayResolve('/downloader/v1/ytmp3', videoUrl, kind)],
    ['nexray-ytmp3', () => nexrayResolve('/downloader/ytmp3', videoUrl, kind)],
    ['nexray-savetube', () => nexrayResolve('/downloader/savetube', videoUrl, kind)],
    // Nexray endpoints above are audio-only; Prexzy covers 'video' and
    // serves as one more audio fallback if all three Nexray routes fail.
    ['prexzy', () => prexzyResolve(videoUrl, kind)]
  ]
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

const PREXZY_BASE = (process.env.PREXZY_API || 'https://prexzyapis.com').replace(/\/$/, '')

/**
 * Prexzy — GET /download/aio?url=  (used only by resolveAnyUrl below, for
 * non-YouTube links such as TikTok/Instagram/Facebook via lib/tiktok.js and
 * lib/socialDl.js). Kept separate from the YouTube audio path above, which
 * now uses Nexray — Prexzy's YouTube-audio resolution was the one failing,
 * its generic aio downloader for other platforms is untouched/unverified.
 */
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
  // Some flaky providers return a small JSON error body with a 200 status
  // instead of the real file — catch that before it gets sent as "audio".
  if (head.startsWith('{') || head.startsWith('[')) {
    throw new Error(`Download returned JSON instead of media (${buf.length} bytes): ${head.slice(0, 120)}`)
  }
  // A real song is at minimum tens of KB. A 1KB floor let through tiny
  // error/placeholder responses that then got sent to WhatsApp as "audio"
  // with no actual sound — this is the real floor for genuine media.
  if (buf.length < minBytes) {
    throw new Error(`Downloaded file too small (${buf.length} bytes) — likely not real audio`)
  }
  return buf
}

/**
 * Resolve AND download YouTube audio in one go, trying each provider fully
 * (get a link, then actually fetch it) before moving to the next. This
 * matters because these free providers hand back short-lived/signed CDN
 * links: a link that resolves fine can still 404 by the time it's fetched,
 * and when that happens we want to fall through to the next provider
 * instead of failing the whole command on one dead link.
 */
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

export const sources = { NEXRAY_BASE, PREXZY_BASE }
