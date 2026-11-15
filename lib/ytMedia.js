// ⟦ZUKO⟧ YouTube / media — Nexray (v1/ytmp3, ytmp3, savetube) → Ziaul (ytplaymp3) → Prexzy (audio + video)
// Nexray:  GET https://api.nexray.eu.cc/downloader/v1/ytmp3?url=
//          GET https://api.nexray.eu.cc/downloader/ytmp3?url=
//          GET https://api.nexray.eu.cc/downloader/savetube?url=
// Ziaul:   GET https://apiziaul.vercel.app/api/downloader/ytplaymp3?query=
// Prexzy:  GET https://prexzyapis.com/download/aio?url=   (video + fallback ya audio)
import axios from 'axios'
import { ytdlpSearch } from './ytdlp.js'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const NEXRAY_BASE = (process.env.NEXRAY_API || 'https://api.nexray.eu.cc').replace(/\/$/, '')
const ZIAUL_BASE = (process.env.ZIAUL_API || 'https://apiziaul.vercel.app').replace(/\/$/, '')
const PREXZY_BASE = (process.env.PREXZY_API || 'https://prexzyapis.com').replace(/\/$/, '')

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

const searchCache = new Map()           // search results are cached for 10 minutes
const SEARCH_TTL = 10 * 60 * 1000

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

  const cacheKey = `${limit}:${q.toLowerCase()}`
  const hit = searchCache.get(cacheKey)
  if (hit && Date.now() - hit.at < SEARCH_TTL) return hit.items

  // Piped instances — queried in parallel, the first one with results wins
  const pipes = [
    `https://piped.video/api/v1/search?q=${encodeURIComponent(q)}&filter=videos`,
    `https://api.piped.private.coffee/search?q=${encodeURIComponent(q)}&filter=videos`,
    `https://pipedapi.kavin.rocks/search?q=${encodeURIComponent(q)}&filter=videos`
  ]
  const tryPipe = async (ep) => {
    const res = await http.get(ep, {
      timeout: 8000,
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
    if (!out.length) throw new Error('no results')
    return out
  }
  // Piped instances (haraka zikiwa live) na yt-dlp (ya uhakika zaidi, haitegemei mirrors za nje)
  // zinakimbizwa KWA PAMOJA — ya kwanza kufanikiwa ndiyo inatumika.
  const tryYtdlp = async () => {
    const out = await ytdlpSearch(q, limit)
    return out
  }
  try {
    const out = await Promise.any([...pipes.map(tryPipe), tryYtdlp()])
    searchCache.set(cacheKey, { at: Date.now(), items: out })
    return out
  } catch {}

  // YouTube HTML fallback (chaguo la mwisho tu — polepole na huweza kuzuiwa na YouTube)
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
  if (results.length) searchCache.set(cacheKey, { at: Date.now(), items: results })
  return results
}

/* ───────────── Generic response helpers (kwa API mpya) ───────────── */

// Majina ya field yanayowezekana kuwa na link ya faili (kipaumbele kutoka juu)
const URL_KEYS = [
  'audioUrl', 'audio_url', 'downloadUrl', 'download_url', 'dlink', 'download',
  'mp3', 'audio', 'link', 'url', 'src', 'source'
]
const TITLE_KEYS = ['title', 'name', 'fileName', 'filename']
const SKIP_KEY = /thumb|image|cover|poster|icon|avatar|banner/i

function isHttp(v) {
  return typeof v === 'string' && /^https?:\/\//i.test(v)
}

/** Tafuta link ya audio ndani ya JSON yoyote (recursive, depth-limited). */
function findMediaUrl(node, depth = 0) {
  if (!node || depth > 5) return null
  if (isHttp(node)) return node
  if (Array.isArray(node)) {
    for (const it of node) {
      const f = findMediaUrl(it, depth + 1)
      if (f) return f
    }
    return null
  }
  if (typeof node !== 'object') return null

  for (const k of URL_KEYS) {
    const v = node[k]
    if (isHttp(v) && !SKIP_KEY.test(k)) return v
  }
  for (const k of URL_KEYS) {
    if (node[k] && typeof node[k] === 'object') {
      const f = findMediaUrl(node[k], depth + 1)
      if (f) return f
    }
  }
  for (const k of ['result', 'data', 'results', 'response', 'media', 'medias', 'player']) {
    if (node[k] && typeof node[k] === 'object') {
      const f = findMediaUrl(node[k], depth + 1)
      if (f) return f
    }
  }
  for (const [k, v] of Object.entries(node)) {
    if (SKIP_KEY.test(k)) continue
    if (isHttp(v)) return v
  }
  return null
}

function findTitle(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 4) return ''
  for (const k of TITLE_KEYS) {
    if (typeof node[k] === 'string' && node[k].trim()) return node[k].trim()
  }
  for (const k of ['result', 'data', 'results', 'metadata', 'info']) {
    if (node[k] && typeof node[k] === 'object') {
      const t = findTitle(Array.isArray(node[k]) ? node[k][0] : node[k], depth + 1)
      if (t) return t
    }
  }
  return ''
}

function apiFailed(res) {
  const d = res.data
  if (res.status >= 400) return d?.message || d?.error || `HTTP ${res.status}`
  if (d && typeof d === 'object') {
    if (d.success === false || d.status === false) return d.message || d.error || 'API error'
    if (typeof d.status === 'number' && d.status >= 400) return d.message || `status ${d.status}`
  }
  return null
}


/* ───────────── Provider health (fastest working provider is tried first) ───────────── */
const health = new Map()                 // name -> { ok, fail, avg, lastFail, lastErr }
const FAIL_COOLDOWN = 5 * 60 * 1000      // a provider that just failed goes to the back for 5 minutes

function noteHealth(name, ok, ms, err) {
  const h = health.get(name) || { ok: 0, fail: 0, avg: 0, lastFail: 0, lastErr: '' }
  if (ok) { h.ok++; h.avg = h.avg ? Math.round(h.avg * 0.7 + ms * 0.3) : ms }
  else { h.fail++; h.lastFail = Date.now(); h.lastErr = String(err || '').slice(0, 120) }
  health.set(name, h)
}

function rankProviders(list) {
  const now = Date.now()
  const score = (name) => {
    const h = health.get(name)
    if (!h) return 3000
    return (now - h.lastFail < FAIL_COOLDOWN ? 1e6 : 0) + (h.avg || 3000)
  }
  return [...list].sort((x, y) => score(x[0]) - score(y[0]))
}

export const getProviderHealth = () => Object.fromEntries(health)

/** Mtoaji mmoja wa GET → { url, title, mimetype, source } (audio) */
async function genericAudioResolve({ name, endpoint, param, value }) {
  if (!value) throw new Error(`${name}: empty ${param}`)
  const res = await http.get(endpoint, {
    params: { [param]: value },
    timeout: 12000,
    headers: { 'User-Agent': UA, Accept: 'application/json' }
  })
  const err = apiFailed(res)
  if (err) throw new Error(`${name}: ${err}`)
  const fileUrl = findMediaUrl(res.data)
  if (!fileUrl) throw new Error(`${name}: no audio url in response`)
  return {
    url: fileUrl,
    title: findTitle(res.data),
    mimetype: 'audio/mpeg',
    source: name
  }
}

/** Nexray — 3 endpoints (audio, kwa link ya YouTube) */
const nexrayResolve = (path, name) => (pageUrl, kind) => {
  if (kind !== 'audio') throw new Error(`${name}: audio only`)
  return genericAudioResolve({
    name,
    endpoint: `${NEXRAY_BASE}/downloader/${path}`,
    param: 'url',
    value: normalizeUrl(pageUrl)
  })
}
const nexrayV1Ytmp3 = nexrayResolve('v1/ytmp3', 'nexray-v1-ytmp3')
const nexrayYtmp3 = nexrayResolve('ytmp3', 'nexray-ytmp3')
const nexraySavetube = nexrayResolve('savetube', 'nexray-savetube')

/** Ziaul — ytplaymp3 (audio, search kwa jina au link) */
async function ziaulResolve(queryOrUrl, kind) {
  if (kind !== 'audio') throw new Error('ziaul: audio only')
  return genericAudioResolve({
    name: 'ziaul',
    endpoint: `${ZIAUL_BASE}/api/downloader/ytplaymp3`,
    param: 'query',
    value: queryOrUrl
  })
}

/** Prexzy — GET /download/aio?url=  (audio + video) — imebaki kwa video & fallback */
async function prexzyResolve(pageUrl, kind) {
  const res = await http.get(`${PREXZY_BASE}/download/aio`, {
    params: { url: normalizeUrl(pageUrl) },
    timeout: 12000,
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
    // prefer mp3 128kbps (small, WhatsApp-friendly)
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
  // prefer <= 720p for WhatsApp size
  const pick = video.find((m) => num(m) <= 720) || video[video.length - 1]
  return {
    url: pick.url,
    title: d.title || '',
    mimetype: 'video/mp4',
    source: 'prexzy'
  }
}

/**
 * Jaribu providers ZOTE kwa WAKATI MMOJA (parallel) badala ya mfululizo, na urudishe matokeo
 * kwa mpangilio wa aliyemaliza kwanza (fastest first). Hii inazuia hali ya "provider 1 imekufa,
 * subiri sekunde 12-25 ndipo jaribu provider 2" — zote zinapigwa mara moja.
 */
async function raceResolveFastest(providers) {
  const order = []
  let left = providers.length
  await new Promise((resolve) => {
    providers.forEach(([name, run]) => {
      const t0 = Date.now()
      run().then(
        (r) => {
          if (r?.url) { noteHealth(name, true, Date.now() - t0); order.push({ name, r, ok: true }) }
          else { noteHealth(name, false, 0, 'empty url'); order.push({ name, ok: false, err: 'empty url' }) }
          if (--left === 0) resolve()
        },
        (e) => {
          noteHealth(name, false, 0, e?.message || e)
          order.push({ name, ok: false, err: e?.message || e })
          if (--left === 0) resolve()
        }
      )
    })
  })
  return order
}

/**
 * Providers zote (Nexray v1/ytmp3, Nexray ytmp3, Nexray savetube, Ziaul ytplaymp3, Prexzy)
 * zinapigwa KWA PAMOJA, na ya kwanza kufanikiwa ndiyo inatumika — si mfululizo tena.
 * `hint` (optional) = jina la wimbo; Ziaul hutafuta kwa jina kwa hiyo inafanya kazi vizuri nalo.
 * Kuongeza/kuondoa API, hariri array ya `providers` hapa chini.
 */
export async function resolveYoutube(kind, videoUrl, hint = '') {
  const url = normalizeUrl(videoUrl)
  const providers = rankProviders([
    ['nexray-v1-ytmp3', () => nexrayV1Ytmp3(url, kind)],
    ['nexray-ytmp3', () => nexrayYtmp3(url, kind)],
    ['nexray-savetube', () => nexraySavetube(url, kind)],
    ['ziaul', () => ziaulResolve(hint || url, kind)],
    ['prexzy', () => prexzyResolve(url, kind)]
  ])
  const results = await raceResolveFastest(providers)
  const ok = results.find((r) => r.ok)
  if (ok) return ok.r
  throw new Error(results.map((r) => `${r.name}: ${r.err}`).join(' → '))
}

/** Any supported URL (non-YT too) via Prexzy aio */
export async function resolveAnyUrl(pageUrl) {
  return { ...(await prexzyResolve(pageUrl, 'video')), platform: 'aio' }
}

export async function downloadBuffer(url, maxBytes = 90 * 1024 * 1024, referer) {
  const res = await http.get(url, {
    responseType: 'arraybuffer',
    timeout: 120000,
    maxContentLength: maxBytes,
    maxBodyLength: maxBytes,
    headers: {
      'User-Agent': UA,
      Accept: '*/*',
      ...(referer ? { Referer: referer } : {})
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
 * Resolve + download kwa pamoja: provider ikitoa link lakini download ikashindwa (403 n.k.),
 * inajaribu provider inayofuata badala ya kuacha. Inarudisha { buf, url, title, mimetype, source }.
 */
export async function fetchYoutubeAudio(videoUrl, hint = '', maxBytes = 64 * 1024 * 1024) {
  const url = normalizeUrl(videoUrl)
  const providers = rankProviders([
    ['nexray-v1-ytmp3', () => nexrayV1Ytmp3(url, 'audio')],
    ['nexray-ytmp3', () => nexrayYtmp3(url, 'audio')],
    ['nexray-savetube', () => nexraySavetube(url, 'audio')],
    ['ziaul', () => ziaulResolve(hint || url, 'audio')],
    ['prexzy', () => prexzyResolve(url, 'audio')]
  ])
  // 1) uliza providers ZOTE kwa pamoja (parallel) — hapa ndipo muda mwingi ulikuwa unapotea zamani
  const resolved = await raceResolveFastest(providers)
  const errors = resolved.filter((r) => !r.ok).map((r) => `${r.name}: ${r.err}`)
  // 2) download kutoka kwa aliyemaliza kwanza akafanikiwa; akishindwa, endelea kwa anayefuata
  for (const { name, r } of resolved.filter((x) => x.ok)) {
    const refs = [undefined, 'https://www.youtube.com/', (() => { try { return new URL(r.url).origin + '/' } catch { return undefined } })()]
    let lastErr
    for (const ref of [...new Set(refs)]) {
      try {
        const buf = await downloadBuffer(r.url, maxBytes, ref)
        return { ...r, buf }
      } catch (e) {
        lastErr = e
        if (!/403|401|429|HTML/.test(e.message)) break
      }
    }
    errors.push(`${name}: ${lastErr?.message || lastErr}`)
  }
  throw new Error(errors.join(' → '))
}

/**
 * Health probe used by .playcheck: asks every provider for a link (in parallel), then checks the
 * link really serves data (first 1 KB). Does not download the whole file.
 */
export async function probeProviders(videoUrl, hint = '') {
  const url = normalizeUrl(videoUrl)
  const providers = [
    ['nexray-v1-ytmp3', () => nexrayV1Ytmp3(url, 'audio')],
    ['nexray-ytmp3', () => nexrayYtmp3(url, 'audio')],
    ['nexray-savetube', () => nexraySavetube(url, 'audio')],
    ['ziaul', () => ziaulResolve(hint || url, 'audio')],
    ['prexzy', () => prexzyResolve(url, 'audio')]
  ]
  return Promise.all(
    providers.map(async ([name, run]) => {
      const t0 = Date.now()
      try {
        const r = await run()
        if (!r?.url) throw new Error('no link returned')
        const res = await http.get(r.url, {
          responseType: 'arraybuffer',
          timeout: 15000,
          headers: { 'User-Agent': UA, Range: 'bytes=0-1023' }
        })
        if (res.status >= 400) throw new Error(`file HTTP ${res.status}`)
        const head = Buffer.from(res.data).subarray(0, 32).toString('utf8').toLowerCase()
        if (head.includes('<html') || head.includes('<!doctype')) throw new Error('link returns a web page, not audio')
        const ms = Date.now() - t0
        noteHealth(name, true, ms)
        return { name, ok: true, ms }
      } catch (e) {
        noteHealth(name, false, 0, e?.message || e)
        return { name, ok: false, ms: Date.now() - t0, error: String(e?.message || e).slice(0, 100) }
      }
    })
  )
}

export const sources = { NEXRAY_BASE, ZIAUL_BASE, PREXZY_BASE }
