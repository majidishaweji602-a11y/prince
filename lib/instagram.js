// ⟦ZUKO⟧ lib/instagram.js — Instagram engine (serves commands/instagram.js → .ig)
// Source: Blaze API → https://blaze-api.zone.id/api/instagram/download?url=
// Handles reels, videos, photo posts and carousels.
import axios from 'axios'
import { downloadBuffer } from './ytMedia.js'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const BLAZE_IG = (process.env.BLAZE_IG_API || 'https://blaze-api.zone.id/api/instagram/download').replace(/\?.*$/, '')
const IG_RE = /https?:\/\/(?:www\.)?(?:instagram\.com|instagr\.am)\/[^\s<>"']+/i

const http = axios.create({
  timeout: 60000,
  headers: { 'User-Agent': UA, Accept: 'application/json' },
  validateStatus: () => true
})

const isHttp = (v) => typeof v === 'string' && /^https?:\/\//i.test(v)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const looksHtml = (d) => typeof d === 'string' && /^\s*<(!doctype|html)/i.test(d)

/** Pull the first Instagram link out of any text */
export function extractInstagramUrl(text) {
  return String(text || '').match(IG_RE)?.[0]?.replace(/[)\]>.,!?]+$/, '') || null
}

function kindOf(url, hint = '') {
  const s = `${hint} ${url}`.toLowerCase()
  if (/\.(jpe?g|png|webp)(\?|$)/.test(s) || /image|photo|thumb/.test(String(hint).toLowerCase())) return 'image'
  return 'video'
}

// ── Generic API payload parser ──────────────────────────────
function parsePayload(data) {
  const block = data?.result ?? data?.data ?? data ?? {}
  const items = []
  const push = (url, hint = '') => {
    if (!isHttp(url) || items.some((i) => i.url === url)) return
    items.push({ url, kind: kindOf(url, hint) })
  }

  const lists = [block, block.media, block.medias, block.items, block.links, block.urls, block.videos, block.images, block.result]
  for (const arr of lists) {
    if (!Array.isArray(arr)) continue
    for (const f of arr) {
      if (typeof f === 'string') push(f)
      else push(f?.url || f?.download_url || f?.downloadUrl || f?.video || f?.link || f?.src, `${f?.type || ''}`)
    }
  }
  for (const k of ['video', 'video_url', 'videoUrl', 'download_url', 'downloadUrl', 'hd', 'sd', 'url', 'link']) {
    push(block?.[k], k)
  }
  push(data?.url)
  if (!items.length) push(block?.image || block?.thumbnail, 'image')
  if (!items.length) return null

  // if a video exists, other images are just thumbnails → send the video only
  const videos = items.filter((i) => i.kind === 'video')
  return {
    title: String(block.title || block.caption || block.desc || '').slice(0, 200),
    author: block.author?.username || block.username || (typeof block.author === 'string' ? block.author : '') || '',
    items: videos.length ? videos.slice(0, 1) : items.slice(0, 10)
  }
}

// ── Source: Blaze API ───────────────────────────────────────
async function fromBlaze(url) {
  const res = await http.get(BLAZE_IG, { params: { url } })
  if (looksHtml(res.data)) throw new Error('API ilirudisha HTML')
  if (res.status >= 400) throw new Error(`HTTP ${res.status}`)
  if (res.data?.status === false || res.data?.success === false) {
    throw new Error(String(res.data?.message || res.data?.error || 'API imekataa link hii'))
  }
  const p = parsePayload(res.data)
  if (!p) throw new Error('Hakuna media kwenye jibu la API')
  return { ...p, source: 'blaze' }
}

/** Resolve an Instagram link → { source, title, author, items:[{url,kind}], url } */
export async function resolveInstagram(input) {
  const url = extractInstagramUrl(input)
  if (!url) throw new Error('Hiyo si link ya Instagram.')
  let last
  for (let i = 0; i < 2; i++) {
    try {
      return { ...(await fromBlaze(url)), url }
    } catch (e) {
      last = e
      if (i === 0) await sleep(1500)
    }
  }
  throw last
}

/**
 * Main entry used by commands/instagram.js
 *   .ig <link>                 → video / photos
 *   (or reply to a message that contains the link)
 */
export async function handleInstagram(zuko) {
  const raw = (zuko.text || '').trim()
  const quoted =
    zuko.quoted?.text ||
    zuko.quoted?.body ||
    zuko.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation ||
    zuko.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text ||
    ''
  const link = extractInstagramUrl(raw) || extractInstagramUrl(quoted)

  if (!link) {
    return zuko.reply(
      '📸 *Instagram Downloader*\n\n' +
        '• `.ig <link>` → reel / video / picha\n' +
        '• Au reply ujumbe wenye link kisha andika `.ig`'
    )
  }

  await zuko.react('📸').catch(() => {})
  try {
    await zuko.reply('⏳ *Inapakua Instagram…*').catch(() => {})
    const m = await resolveInstagram(link)
    const caption =
      '📸 *Instagram*' +
      (m.title ? `\n📝 ${m.title}` : '') +
      (m.author ? `\n👤 ${m.author}` : '') +
      `\n🏷️ ${m.source}`
    const opts = { quoted: zuko.msg }

    let sent = 0
    for (const item of m.items) {
      const cap = sent === 0 ? caption : undefined
      let payload
      try {
        const buf = await downloadBuffer(item.url, 64 * 1024 * 1024)
        payload =
          item.kind === 'image'
            ? { image: buf, caption: cap }
            : { video: buf, mimetype: 'video/mp4', caption: cap }
      } catch {
        // buffer failed → let WhatsApp fetch the URL directly
        payload =
          item.kind === 'image'
            ? { image: { url: item.url }, caption: cap }
            : { video: { url: item.url }, mimetype: 'video/mp4', caption: cap }
      }
      try {
        await zuko.sock.sendMessage(zuko.jid, payload, opts)
        sent++
      } catch {}
    }
    if (!sent) throw new Error('Media haikuweza kutumwa.')
    await zuko.react('✅').catch(() => {})
  } catch (e) {
    console.error('[instagram]', e)
    await zuko.reply(`❌ *Instagram imeshindwa*\n${e.message}`)
    await zuko.react('❌').catch(() => {})
  }
}
