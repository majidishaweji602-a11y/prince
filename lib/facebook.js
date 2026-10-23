// ⟦ZUKO⟧ lib/facebook.js — Facebook engine (serves commands/facebook.js → .fb)
// Source: SilaTech API only (api.silatech.site/downloader/facebookv2)
// Features: short-link resolve (fb.watch / share / m.facebook), HD/SD pick,
//           mp3 extraction, reels/watch/posts/photos, cache, retries,
//           large-file fallback (sent as document).
import axios from 'axios'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { downloadBuffer } from './ytMedia.js'
import { getFfmpegPath } from './ffmpegBin.js'

const run = promisify(execFile)

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const SILA_FB = process.env.SILA_FB_API || 'https://api.silatech.site/downloader/facebookv2'

const FB_RE =
  /https?:\/\/(?:[\w-]+\.)?(?:facebook\.com|fb\.watch|fb\.com|fb\.me)\/[^\s<>"']+/i

const VIDEO_LIMIT = 64 * 1024 * 1024 // WhatsApp video limit → above this send as document
const MAX_DOWNLOAD = 150 * 1024 * 1024
const CACHE_TTL = 10 * 60 * 1000

const http = axios.create({
  timeout: 45000,
  headers: { 'User-Agent': UA, Accept: 'application/json' },
  validateStatus: () => true,
  maxRedirects: 5
})

const isHttp = (v) => typeof v === 'string' && /^https?:\/\//i.test(v)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── Cache (same link asked twice within 10 min = instant) ───
const cache = new Map()
function cacheGet(k) {
  const v = cache.get(k)
  if (!v) return null
  if (Date.now() - v.t > CACHE_TTL) {
    cache.delete(k)
    return null
  }
  return v.d
}
function cacheSet(k, d) {
  cache.set(k, { t: Date.now(), d })
  if (cache.size > 200) cache.delete(cache.keys().next().value)
}

// ── Link helpers ────────────────────────────────────────────
/** Pull the first Facebook link out of any text */
export function extractFacebookUrl(text) {
  const m = String(text || '').match(FB_RE)
  return m ? m[0].replace(/[)\]>.,!?]+$/, '') : null
}

/** Follow redirects (fb.watch, /share/v/…, m.facebook) → final canonical URL */
export async function resolveFacebookUrl(url) {
  let u = url
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u
  if (!/fb\.watch|fb\.me|\/share\/|l\.facebook|m\.facebook|web\.facebook/i.test(u)) return u
  try {
    const res = await axios.get(u, {
      headers: { 'User-Agent': MOBILE_UA, Accept: 'text/html' },
      maxRedirects: 8,
      timeout: 20000,
      validateStatus: () => true,
      responseType: 'text'
    })
    const final = res.request?.res?.responseUrl || res.request?._redirectable?._currentUrl
    if (final && /facebook\.com/i.test(final) && !/login|checkpoint/i.test(final)) return final
  } catch {}
  return u
}

function kindOf(url, hint = '') {
  const s = `${hint} ${url}`.toLowerCase()
  if (/\.(jpe?g|png|webp|gif)(\?|$)/.test(s) || /image|photo/.test(hint)) return 'image'
  if (/\.(mp3|m4a|ogg|wav)(\?|$)/.test(s) || /audio/.test(hint)) return 'audio'
  return 'video'
}

function qualityOf(hint = '', url = '') {
  const s = `${hint} ${url}`.toLowerCase()
  if (/\b(hd|1080|720|high)\b|hd_src|_hd/.test(s)) return 'hd'
  if (/\b(sd|480|360|240|low)\b|sd_src|_sd/.test(s)) return 'sd'
  return 'unknown'
}

// ── Generic API payload parser ──────────────────────────────
function parsePayload(data) {
  const block = data?.result || data?.data || data || {}
  const items = []
  const push = (url, hint = '') => {
    if (!isHttp(url) || items.some((i) => i.url === url)) return
    items.push({ url, kind: kindOf(url, hint), quality: qualityOf(hint, url) })
  }

  const arrays = [block, block.media, block.medias, block.items, block.links, block.formats, block.videos, block.result]
  for (const arr of arrays) {
    if (!Array.isArray(arr)) continue
    for (const f of arr) {
      if (typeof f === 'string') push(f)
      else
        push(
          f?.url || f?.download_url || f?.downloadUrl || f?.link || f?.src,
          `${f?.type || ''} ${f?.quality || ''} ${f?.resolution || ''} ${f?.label || ''}`
        )
    }
  }
  for (const k of ['hd', 'HD', 'hd_url', 'hdUrl', 'download_hd', 'sd', 'SD', 'sd_url', 'sdUrl', 'download_sd', 'video', 'videoUrl', 'download_url', 'downloadUrl', 'url']) {
    push(block[k], k)
  }
  push(data?.url)
  for (const k of ['image', 'imageUrl']) push(block[k], 'image')

  if (!items.length) return null
  return {
    title: String(block.title || block.desc || block.caption || data?.title || '').slice(0, 200),
    author: block.author?.name || block.author?.nickname || (typeof block.author === 'string' ? block.author : '') || block.username || '',
    thumb: block.thumb || block.thumbnail || block.cover || null,
    duration: block.duration || null,
    items
  }
}

const looksHtml = (d) => typeof d === 'string' && /^\s*<(!doctype|html)/i.test(d)

// ── Source: SilaTech (only API used) ────────────────────────
async function fromSila(url) {
  const res = await http.get(SILA_FB, { params: { url }, timeout: 60000 })
  if (looksHtml(res.data)) throw new Error('API ilirudisha HTML')
  if (res.status >= 400) throw new Error(`HTTP ${res.status}`)
  if (res.data?.status === false || res.data?.success === false) {
    throw new Error(String(res.data?.message || res.data?.error || 'API imekataa link hii'))
  }
  const p = parsePayload(res.data)
  if (!p) throw new Error('Hakuna media kwenye jibu la API')
  return { ...p, source: 'silatech' }
}

async function withRetry(fn, tries = 2) {
  let last
  for (let i = 0; i < tries; i++) {
    try {
      return await fn()
    } catch (e) {
      last = e
      if (i < tries - 1) await sleep(700 * (i + 1))
    }
  }
  throw last
}

/**
 * Resolve a Facebook link → { source, title, author, thumb, items[{url,kind,quality}], url }
 */
export async function resolveFacebook(input) {
  const raw = extractFacebookUrl(input) || (/^[\w.-]+\.\w{2,}\//.test(String(input)) ? String(input).trim() : null)
  if (!raw) throw new Error('Hiyo si link ya Facebook.')
  const url = await resolveFacebookUrl(raw)

  const hit = cacheGet(url)
  if (hit) return hit

  try {
    const r = await withRetry(() => fromSila(url), 3)
    const out = { ...r, url }
    cacheSet(url, out)
    return out
  } catch (e) {
    throw new Error(`SilaTech: ${e.message}`)
  }
}

// ── Download helpers ────────────────────────────────────────
function sniff(buf, fallback) {
  if (buf.length < 12) return fallback
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'video'
  if (buf[0] === 0x1a && buf[1] === 0x45) return 'video'
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image'
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image'
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image'
  if (buf.toString('ascii', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return 'audio'
  return fallback
}

/** Order candidate URLs by wanted quality: 'hd' (default) | 'sd' */
function rank(items, quality) {
  const order = quality === 'sd' ? ['sd', 'unknown', 'hd'] : ['hd', 'unknown', 'sd']
  return [...items].sort((a, b) => order.indexOf(a.quality) - order.indexOf(b.quality))
}

async function firstBuffer(items) {
  let last
  for (const it of items) {
    try {
      const buf = await downloadBuffer(it.url, MAX_DOWNLOAD)
      return { buf, item: it }
    } catch (e) {
      last = e
    }
  }
  throw last || new Error('Imeshindwa kupakua faili.')
}

/** video buffer → mp3 buffer via ffmpeg */
async function toMp3(buf) {
  const ffmpeg = getFfmpegPath()
  if (!ffmpeg) throw new Error('ffmpeg haipatikani kwenye server.')
  const id = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const inp = path.join(os.tmpdir(), `${id}.mp4`)
  const out = path.join(os.tmpdir(), `${id}.mp3`)
  try {
    fs.writeFileSync(inp, buf)
    await run(ffmpeg, ['-y', '-i', inp, '-vn', '-codec:a', 'libmp3lame', '-b:a', '128k', out], {
      timeout: 120000
    })
    return fs.readFileSync(out)
  } finally {
    for (const f of [inp, out]) fs.promises.unlink(f).catch(() => {})
  }
}

function parseArgs(raw) {
  let text = String(raw || '').trim()
  let mode = 'video'
  let quality = 'hd'
  for (let i = 0; i < 3; i++) {
    const m = text.match(/^(mp3|audio|sound|muziki|hd|sd)\b\s*/i)
    if (!m) break
    const w = m[1].toLowerCase()
    if (w === 'hd' || w === 'sd') quality = w
    else mode = 'audio'
    text = text.slice(m[0].length)
  }
  return { text: text.trim(), mode, quality }
}

/**
 * Main entry used by commands/facebook.js
 *   .fb <link>          → video (HD kwanza, SD kama HD haipo)
 *   .fb sd <link>       → video ya ubora wa chini (ndogo / haraka)
 *   .fb mp3 <link>      → sauti tu
 *   (au reply ujumbe wenye link kisha andika `.fb`)
 */
export async function handleFacebook(zuko) {
  const { text, mode, quality } = parseArgs(zuko.text)
  const quoted =
    zuko.quoted?.text ||
    zuko.quoted?.body ||
    zuko.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation ||
    zuko.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text ||
    ''
  const link = extractFacebookUrl(text) || extractFacebookUrl(quoted)

  if (!link) {
    return zuko.reply(
      '📘 *Facebook Downloader*\n\n' +
        '• `.fb <link>` → video (HD)\n' +
        '• `.fb sd <link>` → video ndogo/haraka\n' +
        '• `.fb mp3 <link>` → sauti tu\n' +
        '• Au reply ujumbe wenye link kisha andika `.fb`\n\n' +
        '_Inasapoti: video, reels, watch, fb.watch, share links & picha._'
    )
  }

  await zuko.react('📘').catch(() => {})
  try {
    await zuko.reply('⏳ *Inapakua Facebook…*').catch(() => {})
    const fb = await resolveFacebook(link)
    const opts = { quoted: zuko.msg }
    const caption =
      '📘 *Facebook*' +
      (fb.title ? `\n📝 ${fb.title}` : '') +
      (fb.author ? `\n👤 ${fb.author}` : '') +
      `\n🏷️ ${fb.source}`

    const videos = fb.items.filter((i) => i.kind === 'video')
    const images = fb.items.filter((i) => i.kind === 'image')
    const audios = fb.items.filter((i) => i.kind === 'audio')

    if (mode === 'audio') {
      let audioBuf
      if (audios.length) audioBuf = (await firstBuffer(audios)).buf
      else if (videos.length) audioBuf = await toMp3((await firstBuffer(rank(videos, 'sd'))).buf)
      else throw new Error('Sauti haijapatikana kwenye link hii.')
      await zuko.sock.sendMessage(zuko.jid, { audio: audioBuf, mimetype: 'audio/mpeg', ptt: false }, opts)
    } else if (videos.length) {
      const { buf, item } = await firstBuffer(rank(videos, quality))
      const kind = sniff(buf, 'video')
      if (kind === 'image') {
        await zuko.sock.sendMessage(zuko.jid, { image: buf, caption }, opts)
      } else if (buf.length > VIDEO_LIMIT) {
        await zuko.sock.sendMessage(
          zuko.jid,
          {
            document: buf,
            mimetype: 'video/mp4',
            fileName: `facebook_${Date.now()}.mp4`,
            caption: caption + `\n📦 ${(buf.length / 1048576).toFixed(1)}MB (imetumwa kama faili)`
          },
          opts
        )
      } else {
        await zuko.sock.sendMessage(
          zuko.jid,
          { video: buf, mimetype: 'video/mp4', caption: caption + (item.quality !== 'unknown' ? ` · ${item.quality.toUpperCase()}` : '') },
          opts
        )
      }
    } else if (images.length) {
      let n = 0
      for (const img of images.slice(0, 6)) {
        try {
          const buf = await downloadBuffer(img.url, 20 * 1024 * 1024)
          await zuko.sock.sendMessage(zuko.jid, { image: buf, caption: n === 0 ? caption : undefined }, opts)
          n++
        } catch {}
      }
      if (!n) throw new Error('Picha hazikupakuliwa.')
    } else {
      throw new Error('Hakuna video wala picha iliyopatikana (huenda post ni private).')
    }
    await zuko.react('✅').catch(() => {})
  } catch (e) {
    console.error('[facebook]', e)
    await zuko.reply(
      `❌ *Facebook imeshindwa*\n${e.message}\n\n_Hakikisha video ni public, kisha jaribu tena._`
    )
    await zuko.react('❌').catch(() => {})
  }
}
