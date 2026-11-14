// ⟦ZUKO⟧ YouTube / media — (audio) DavidCyril → Omnify AIO (scraped) → BK9 (scraped)
// DavidCyril (audio): GET https://apis.davidcyril.name.ng/download/ytmp3 | /download/ytmp3-v2 | /play-v2
// Omnify: POST https://api-aio.omnifylabs.sbs/api/v1/media/resolve
// BK9:    GET  https://api.bk9.dev/download/youtube?url=&type=audio|video
import axios from 'axios'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const OMNIFY_BASE = (process.env.OMNIFY_API || 'https://api-aio.omnifylabs.sbs').replace(/\/$/, '')
const BK9_BASE = (process.env.BK9_API || 'https://api.bk9.dev').replace(/\/$/, '')
const DAVID_BASE = (process.env.DAVIDCYRIL_API || 'https://apis.davidcyril.name.ng').replace(/\/$/, '')
const DAVID_KEY = process.env.DAVIDCYRIL_API_KEY || ''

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

/** DavidCyril audio APIs (zilizohamishwa kutoka script ya .play) */
const DAVID_AUDIO = [
  { path: '/download/ytmp3', by: 'url', pick: (r) => r.download_url },
  { path: '/download/ytmp3-v2', by: 'url', pick: (r) => r.download },
  { path: '/play-v2', by: 'q', pick: (r) => r.audio && r.audio.url }
]

const davidAnyLink = (r) =>
  r.download_url || r.download || r.url || (r.audio && r.audio.url) || null

async function davidAudioResolve(pageUrl, title, sources = DAVID_AUDIO) {
  const errors = []
  const headers = { 'User-Agent': UA, Accept: 'application/json' }
  if (DAVID_KEY) headers['X-API-Key'] = DAVID_KEY

  for (const src of sources) {
    // /play-v2 inatafuta kwa jina, kwa hiyo inahitaji title
    if (src.by === 'q' && !title) {
      errors.push(`${src.path} needs a title`)
      continue
    }
    try {
      const res = await http.get(`${DAVID_BASE}${src.path}`, {
        params: src.by === 'q' ? { q: title } : { url: pageUrl },
        headers,
        timeout: 30000
      })
      const data = res.data
      if (typeof data === 'string' && data.trim().startsWith('<!')) throw new Error('HTML')
      if (res.status >= 400) throw new Error(`HTTP ${res.status}`)
      const ok =
        data && (data.success === true || data.status === true || data.status === 200) && data.result
      const link = ok ? src.pick(data.result) || davidAnyLink(data.result) : null
      if (!link) throw new Error('no link in the answer')
      return {
        url: link,
        title: data.result.title || '',
        mimetype: 'audio/mpeg',
        source: 'davidcyril'
      }
    } catch (e) {
      errors.push(`${src.path} ${e.message}`)
    }
  }
  throw new Error(errors.join(' | ') || 'DavidCyril failed')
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
 * Audio: DavidCyril → Omnify → BK9
 * Video: Omnify → BK9
 * `title` (hiari) inatumika na /play-v2 ya DavidCyril kutafuta kwa jina.
 */
export async function resolveYoutube(kind, videoUrl, title = '') {
  const url = normalizeUrl(videoUrl)
  let davidErr = ''
  let lastErr

  if (kind === 'audio') {
    try {
      return await davidAudioResolve(url, title)
    } catch (e) {
      davidErr = `DavidCyril: ${e.message} → `
    }
  }

  try {
    const { data } = await omnifyResolve(url)
    return pickFromOmnify(data, kind)
  } catch (e) {
    lastErr = e
  }
  try {
    return await bk9Resolve(url, kind)
  } catch (e) {
    throw new Error(
      `${davidErr}Omnify: ${lastErr?.message || lastErr} → BK9: ${e.message}`
    )
  }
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

// plain: true → bila Referer/Origin ya Omnify (baadhi ya CDN za API nyingine hukataa 403 zikiziona)
export async function downloadBuffer(url, maxBytes = 90 * 1024 * 1024, { plain = false } = {}) {
  const res = await http.get(url, {
    responseType: 'arraybuffer',
    timeout: 120000,
    maxContentLength: maxBytes,
    maxBodyLength: maxBytes,
    headers: plain
      ? { 'User-Agent': UA, Accept: '*/*' }
      : {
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

/**
 * Kinatumiwa na commands/play.js — hupakua audio kamili (Buffer).
 * Kila chanzo hujaribiwa kimoja kimoja: link ikipatikana lakini kupakua kukashindwa
 * (403, kubwa mno, HTML n.k.), huendelea na chanzo kinachofuata.
 * Mpangilio: DavidCyril (ytmp3 → ytmp3-v2 → play-v2) → Omnify → BK9
 * Inarudisha { buf, media } — media = { url, title, mimetype, source }
 */
export async function fetchYoutubeAudio(videoUrl, maxBytes = 25 * 1024 * 1024, title = '') {
  const url = normalizeUrl(videoUrl)
  if (!url) throw new Error('Link ya YouTube haipo.')
  // /play-v2 inatafuta kwa jina — isitumie link kama jina
  const name = title && !isYoutubeUrl(title) ? String(title) : ''

  const resolvers = [
    ...DAVID_AUDIO.map((src) => [
      `davidcyril${src.path}`,
      () => davidAudioResolve(url, name, [src])
    ]),
    ['omnify', async () => pickFromOmnify((await omnifyResolve(url)).data, 'audio')],
    ['bk9', () => bk9Resolve(url, 'audio')]
  ]

  const errors = []
  for (const [label, resolve] of resolvers) {
    try {
      const media = await resolve()
      // jaribu kwanza bila headers za Omnify (inaepusha 403), kisha nazo
      let buf
      let dlErr
      for (const plain of [true, false]) {
        try {
          buf = await downloadBuffer(media.url, maxBytes, { plain })
          break
        } catch (e) {
          dlErr = e
        }
      }
      if (!buf) throw dlErr
      return { buf, media }
    } catch (e) {
      errors.push(`${label}: ${e.message}`)
    }
  }

  // Njia ya mwisho: yt-dlp ya ndani (lib/ytdlp.js) — haitegemei API za nje.
  try {
    const { ytdlpMedia } = await import('./ytdlp.js')
    const r = await ytdlpMedia('audio', url, maxBytes)
    return {
      buf: r.buf,
      media: { url, title: r.title || '', mimetype: r.mimetype || 'audio/mp4', source: 'yt-dlp' }
    }
  } catch (e) {
    errors.push(`yt-dlp: ${e.message}`)
  }
  throw new Error(errors.join(' | ') || 'Audio download failed')
}

/** Views + mwaka wa kutolewa kutoka ukurasa wa YouTube (hairushi kosa — inarudisha null). */
export async function fetchViewsAndYear(id) {
  if (!id) return { views: null, year: null }
  try {
    const res = await http.get(`https://www.youtube.com/watch?v=${id}`, {
      timeout: 15000,
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }
    })
    const html = String(res.data || '')
    const v = html.match(/"viewCount":"(\d+)"/)
    const d = html.match(/"(?:publishDate|uploadDate)":"(\d{4})-/)
    return { views: v ? Number(v[1]) : null, year: d ? Number(d[1]) : null }
  } catch {
    return { views: null, year: null }
  }
}

/** 1234567 → "1.2M". Hairudishi kitu (null) ikiwa hakuna namba. */
export function formatViews(n) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return null
  const v = Number(n)
  const fmt = (x, s) => `${x.toFixed(1).replace(/\.0$/, '')}${s}`
  if (v >= 1e9) return fmt(v / 1e9, 'B')
  if (v >= 1e6) return fmt(v / 1e6, 'M')
  if (v >= 1e3) return fmt(v / 1e3, 'K')
  return String(v)
}

export const sources = { OMNIFY_BASE, BK9_BASE, DAVID_BASE }
