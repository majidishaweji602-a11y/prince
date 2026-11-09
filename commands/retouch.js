// ⟦ZUKO⟧ .retouch <prompt> — reply to a photo, describe how you want it to look, get it back edited
// Usage: reply to an image with  .retouch make the lighting warmer and remove the background clutter
// No prompt given → a sensible default "clean up this photo" prompt is used.
import { zukoGetMedia } from '../lib/zuko.admin.js'

const DEFAULT_PROMPT = 'enhance this photo: improve lighting and contrast, sharpen details, reduce noise, natural and vivid colors, keep it photorealistic'

// Upload the image somewhere public so the AI image-edit API can fetch it (same hosts .tourl uses)
async function uploadPublic(buf, fname = 'img.jpg', mime = 'image/jpeg') {
  const blob = () => new Blob([buf], { type: mime })
  const tryFetch = (url, form) => fetch(url, { method: 'POST', body: form, signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'Mozilla/5.0' } })
  const uploaders = [
    async () => {
      const f = new FormData(); f.set('reqtype', 'fileupload'); f.set('fileToUpload', blob(), fname)
      const r = await tryFetch('https://catbox.moe/user/api.php', f)
      const t = (await r.text()).trim()
      if (!r.ok || !t.startsWith('http')) throw new Error(`catbox HTTP ${r.status}`)
      return t
    },
    async () => {
      const f = new FormData(); f.set('files[]', blob(), fname)
      const r = await tryFetch('https://uguu.se/upload', f)
      const d = await r.json()
      const u = d?.files?.[0]?.url
      if (!r.ok || !u) throw new Error(`uguu HTTP ${r.status}`)
      return u
    },
    async () => {
      const f = new FormData(); f.set('file', blob(), fname)
      const r = await tryFetch('https://0x0.st', f)
      const t = (await r.text()).trim()
      if (!r.ok || !t.startsWith('http')) throw new Error(`0x0 HTTP ${r.status}`)
      return t
    }
  ]
  let last
  for (const up of uploaders) {
    try { return await up() } catch (e) { last = e }
  }
  throw last || new Error('all upload hosts failed')
}

// AI image-edit (img2img): Pollinations' Kontext model, no API key needed
async function aiRetouch(imageUrl, prompt) {
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?model=kontext&image=${encodeURIComponent(imageUrl)}&nologo=true&safe=true`
  const r = await fetch(url, { signal: AbortSignal.timeout(90000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const buf = Buffer.from(await r.arrayBuffer())
  if (buf.length < 1000) throw new Error('empty image returned')
  return buf
}

// Local fallback if the AI edit is unreachable: basic sharpen/contrast/color pass, no prompt awareness
async function localFallback(buf) {
  const sharp = (await import('sharp')).default
  const meta = await sharp(buf).metadata()
  const target = Math.min(Math.max((meta.width || 512) * 1.2, 720), 1920)
  return sharp(buf)
    .resize({ width: Math.round(target), withoutEnlargement: false, kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 1.1 })
    .modulate({ brightness: 1.03, saturation: 1.08 })
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer()
}

export default {
  name: 'retouch',
  aliases: ['fixphoto', 'glowup'],
  desc: 'Reply to a photo with .retouch <how you want it to look> to clean it up with AI',
  async run(z) {
    const media = await zukoGetMedia(z).catch(() => null)
    if (!media || media.type !== 'imageMessage') return z.reply(`🖼️ Reply to a photo with:\n${z.prefix}retouch <maelezo, mfano: "fanya iwe angavu zaidi na iondoe noise">`)

    const prompt = (z.text || '').trim() || DEFAULT_PROMPT
    await z.react('🪄').catch(() => {})
    try { await z.sock.sendPresenceUpdate('composing', z.jid) } catch {}

    try {
      const link = await uploadPublic(media.buffer)
      const out = await aiRetouch(link, prompt)
      await z.sock.sendMessage(z.jid, { image: out, caption: `✨ ${prompt}` }, { quoted: z.msg })
      await z.react('✅').catch(() => {})
    } catch (e) {
      try {
        const out = await localFallback(media.buffer)
        await z.sock.sendMessage(z.jid, { image: out, caption: '✨ Imeboreshwa (hali ya haraka — AI haikupatikana, hivyo prompt yako haikutumika).' }, { quoted: z.msg })
        await z.react('✅').catch(() => {})
      } catch {
        await z.reply(`❌ Imeshindwa: ${e?.message || e}`)
        await z.react('❌').catch(() => {})
      }
    }
  }
        }
