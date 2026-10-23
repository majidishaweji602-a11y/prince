// ⟦ZUKO⟧ shared social downloader — TikTok / Facebook / Instagram
// Chain: Facebook/Instagram → Prexzy → BK9 → Omnify | TikTok → BK9 → Omnify
import axios from 'axios'
import { resolveAnyUrl, downloadBuffer } from './ytMedia.js'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const BK9 = (process.env.BK9_API || 'https://api.bk9.dev').replace(/\/$/, '')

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
    paths: ['/download/tiktok', '/api/download/tiktok']
  },
  facebook: {
    label: 'Facebook',
    icon: '📘',
    re: /(?:facebook\.com|fb\.watch|fb\.com|m\.facebook\.com)/i,
    api: 'https://prexzyapis.com/download/facebookv2',
    paths: ['/download/fb', '/api/download/fb']
  },
  instagram: {
    label: 'Instagram',
    icon: '📸',
    re: /(?:instagram\.com|instagr\.am)/i,
    api: 'https://prexzyapis.com/download/instagram',
    paths: ['/download/instagram', '/download/ig', '/api/download/ig']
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

function pickBk9(data) {
  const block = data?.BK9 || data?.result || data?.data || data || {}
  const title = String(block.title || block.desc || data?.title || '').slice(0, 150)
  const items = []
  const push = (url, hint = '') => {
    if (isHttp(url) && !items.some((i) => i.url === url)) items.push({ url, kind: kindOf(url, hint) })
  }

  const arrays = [block, block.media, block.medias, block.items, block.links, block.formats, block.result]
  for (const arr of arrays) {
    if (!Array.isArray(arr)) continue
    for (const f of arr) {
      if (typeof f === 'string') push(f)
      else push(f?.url || f?.download_url || f?.downloadUrl || f?.link, `${f?.type || ''} ${f?.quality || ''}`)
    }
  }
  for (const k of ['hd', 'hdplay', 'download_url', 'nowm', 'video', 'videoUrl', 'sd', 'play', 'url', 'downloadUrl']) {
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

async function viaPrexzy(platform, url) {
  const api = PLATFORMS[platform].api
  if (!api) throw new Error('no prexzy api')
  const res = await http.get(api, { params: { url } })
  if (typeof res.data === 'string' && res.data.trim().startsWith('<!')) throw new Error('HTML response')
  if (res.status >= 400 || res.data?.status === false) throw new Error(`HTTP ${res.status}`)
  const media = pickBk9(res.data)
  if (!media) throw new Error('no media')
  return { ...media, source: 'prexzy' }
}

async function viaBk9(platform, url) {
  const errors = []
  for (const path of PLATFORMS[platform].paths) {
    try {
      const res = await http.get(`${BK9}${path}`, { params: { url } })
      if (typeof res.data === 'string' && res.data.trim().startsWith('<!')) {
        errors.push(`${path} HTML`)
        continue
      }
      if (res.status >= 400 || res.data?.status === false) {
        errors.push(`${path} HTTP ${res.status}`)
        continue
      }
      const media = pickBk9(res.data)
      if (media) return { ...media, source: 'bk9' }
      errors.push(`${path} no media`)
    } catch (e) {
      errors.push(`${path} ${e.message}`)
    }
  }
  throw new Error(errors.join(' | ') || 'BK9 failed')
}

async function viaOmnify(url) {
  const m = await resolveAnyUrl(url)
  return {
    title: m.title || '',
    items: [{ url: m.url, kind: /audio/i.test(m.mimetype || '') ? 'audio' : 'video' }],
    thumb: null,
    author: '',
    source: 'omnify'
  }
}

export async function resolveSocial(platform, input) {
  const cfg = PLATFORMS[platform]
  const url = normalizeUrl(input)
  if (!url || !cfg.re.test(url)) {
    throw new Error(`Hiyo si link ya ${cfg.label}.`)
  }
  const errs = []
  if (cfg.api) {
    try {
      return { ...(await viaPrexzy(platform, url)), url }
    } catch (e) {
      errs.push(`Prexzy: ${e.message}`)
    }
  }
  try {
    return { ...(await viaBk9(platform, url)), url }
  } catch (e) {
    errs.push(`BK9: ${e.message}`)
  }
  try {
    return { ...(await viaOmnify(url)), url }
  } catch (e) {
    errs.push(`Omnify: ${e.message}`)
    throw new Error(errs.join(' → '))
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
