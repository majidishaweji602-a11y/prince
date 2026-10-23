// ⟦ZUKO⟧ shared social downloader — TikTok / Facebook / Instagram
// TikTok:             BK9 → Prexzy AIO fallback
// Facebook:           Aswin Sparky fbdl → Prexzy AIO fallback
// Instagram:          Prexzy igv3 → instagram → igv2 → Prexzy AIO fallback
import axios from 'axios'
import { resolveAnyUrl, downloadBuffer } from './ytMedia.js'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const BK9 = (process.env.BK9_API || 'https://api.bk9.dev').replace(/\/$/, '')
const ASWIN = (process.env.ASWIN_API || 'https://api-aswin-sparky.koyeb.app').replace(/\/$/, '')
const PREXZY = (process.env.PREXZY_API || 'https://prexzyapis.com').replace(/\/$/, '')

const http = axios.create({
  timeout: 60000,
  headers: { 'User-Agent': UA, Accept: 'application/json' },
  validateStatus: () => true
})

export const PLATFORMS = {
  tiktok: {
    label: 'TikTok',
    icon: '🎵',
    re: /(?:tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)/i,
    provider: 'bk9',
    paths: ['/download/tiktok', '/api/download/tiktok']
  },
  facebook: {
    label: 'Facebook',
    icon: '📘',
    re: /(?:facebook\.com|fb\.watch|fb\.com|m\.facebook\.com)/i,
    provider: 'aswin',
    paths: ['/api/downloader/fbdl']
  },
  instagram: {
    label: 'Instagram',
    icon: '📸',
    re: /(?:instagram\.com|instagr\.am)/i,
    provider: 'prexzy',
    paths: ['/download/igv3', '/download/instagram', '/download/igv2']
  }
}

export function normalizeUrl(u) {
  let s = String(u || '').trim().split(/\s+/)[0]
  if (!s) return null
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s
  return s
}

const isHttp = (v) => typeof v === 'string' && /^https?:\/\//i.test(v)

function kindOf(url, hint = '') {
  const s = `${hint} ${url}`.toLowerCase()
  if (/\.(jpe?g|png|webp|gif)(\?|$)/.test(s) || /image/.test(hint)) return 'image'
  if (/\.(mp3|m4a|ogg|wav)(\?|$)/.test(s) || /audio/.test(hint)) return 'audio'
  return 'video'
}

// Generic response parser (works for BK9 and Prexzy shapes:
// { data | result | BK9: { title, medias[], hd, sd, url, ... } })
function pickMedia(data) {
  const block = data?.BK9 || data?.data || data?.result || data || {}
  const title = String(block.title || block.desc || block.caption || data?.title || '').slice(0, 150)
  const items = []
  const push = (url, hint = '') => {
    if (isHttp(url) && !items.some((i) => i.url === url)) items.push({ url, kind: kindOf(url, hint) })
  }

  const arrays = [block, block.media, block.medias, block.items, block.links, block.formats, block.result, block.urls, block.download]
  for (const arr of arrays) {
    if (!Array.isArray(arr)) continue
    for (const f of arr) {
      if (typeof f === 'string') push(f)
      else push(f?.url || f?.download_url || f?.downloadUrl || f?.link, `${f?.type || ''} ${f?.quality || ''}`)
    }
  }
  for (const k of ['high', 'hd', 'HD', 'hdplay', 'download_url', 'nowm', 'video', 'videoUrl', 'video_url', 'low', 'sd', 'SD', 'play', 'url', 'downloadUrl']) {
    push(block[k], k)
  }
  push(data?.url)
  for (const k of ['image', 'imageUrl']) push(block[k], 'image')

  if (!items.length) return null
  return {
    title,
    items,
    thumb: block.thumb || block.thumbnail || block.cover || null,
    author: block.author?.nickname || block.author || block.username || ''
  }
}

async function viaApi(base, label, platform, url) {
  const errors = []
  for (const path of PLATFORMS[platform].paths) {
    try {
      const res = await http.get(`${base}${path}`, { params: { url } })
      if (typeof res.data === 'string' && res.data.trim().startsWith('<!')) {
        errors.push(`${path} HTML`)
        continue
      }
      if (res.status >= 400 || res.data?.status === false || res.data?.success === false) {
        errors.push(`${path} HTTP ${res.status}${res.data?.message ? ' ' + res.data.message : ''}`)
        continue
      }
      const media = pickMedia(res.data)
      if (media) return { ...media, source: label }
      errors.push(`${path} no media`)
    } catch (e) {
      errors.push(`${path} ${e.message}`)
    }
  }
  throw new Error(errors.join(' | ') || `${label} failed`)
}

const viaBk9 = (platform, url) => viaApi(BK9, 'bk9', platform, url)
const viaAswin = (platform, url) => viaApi(ASWIN, 'aswin', platform, url)
const viaPrexzy = (platform, url) => viaApi(PREXZY, 'prexzy', platform, url)

// Fallback: Prexzy AIO (any link)
async function viaAio(url) {
  const m = await resolveAnyUrl(url)
  return {
    title: m.title || '',
    items: [{ url: m.url, kind: /audio/i.test(m.mimetype || '') ? 'audio' : 'video' }],
    thumb: null,
    author: '',
    source: 'prexzy-aio'
  }
}

export async function resolveSocial(platform, input) {
  const cfg = PLATFORMS[platform]
  const url = normalizeUrl(input)
  if (!url || !cfg.re.test(url)) {
    throw new Error(`Hiyo si link ya ${cfg.label}.`)
  }
  const providers = { aswin: [viaAswin, 'Aswin'], prexzy: [viaPrexzy, 'Prexzy'], bk9: [viaBk9, 'BK9'] }
  const [primary, label] = providers[cfg.provider]
  let firstErr
  try {
    return { ...(await primary(platform, url)), url }
  } catch (e) {
    firstErr = e
  }
  try {
    return { ...(await viaAio(url)), url }
  } catch (e) {
    throw new Error(`${label}: ${firstErr.message} → AIO: ${e.message}`)
  }
}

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

export async function runSocialCommand(zuko, platform, usage) {
  const cfg = PLATFORMS[platform]
  const quotedText =
    zuko.quoted?.text || zuko.quoted?.body || zuko.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation || ''
  const input = (zuko.text || '').trim() || String(quotedText).match(/https?:\/\/\S+/)?.[0] || ''
  if (!input) return zuko.reply(usage)

  await zuko.react(cfg.icon).catch(() => {})
  try {
    await zuko.reply(`⏳ *Inapakua kutoka ${cfg.label}…*`).catch(() => {})
    const media = await resolveSocial(platform, input)
    const caption =
      `${cfg.icon} *${cfg.label}*` +
      (media.title ? `\n📝 ${media.title}` : '') +
      (media.author ? `\n👤 ${media.author}` : '') +
      `\n🏷️ ${media.source}`

    const videos = media.items.filter((i) => i.kind === 'video')
    const images = media.items.filter((i) => i.kind === 'image')
    const queue = videos.length ? videos : images.slice(0, 5)
    if (!queue.length) throw new Error('Hakuna video wala picha iliyopatikana.')

    let sent = 0
    let lastErr
    for (const item of queue) {
      try {
        const buf = await downloadBuffer(item.url)
        const kind = sniff(buf, item.kind)
        const content =
          kind === 'image'
            ? { image: buf, caption: sent === 0 ? caption : undefined }
            : kind === 'audio'
              ? { audio: buf, mimetype: 'audio/mpeg', ptt: false }
              : { video: buf, mimetype: 'video/mp4', caption }
        await zuko.sock.sendMessage(zuko.jid, content, { quoted: zuko.msg })
        sent++
        if (kind === 'video') break
      } catch (e) {
        lastErr = e
      }
    }
    if (!sent) throw lastErr || new Error('Imeshindwa kupakua faili.')
    await zuko.react('✅').catch(() => {})
  } catch (e) {
    console.error(`[${platform}]`, e)
    await zuko.reply(`❌ *${cfg.label} imeshindwa*\n${e.message}`)
    await zuko.react('❌').catch(() => {})
  }
             }
