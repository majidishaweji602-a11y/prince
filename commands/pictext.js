// ⟦ZUKO⟧ .pictext — reply to a photo (or send one with the caption .pictext) and the bot replies with the text it reads in it (OCR).
// Usage: .pictext            → English / Latin-script text
//        .pictext swa        → Swahili   (any Tesseract code works: eng, swa, hin, ara, fra, spa, por, rus ...)
//        .pictext eng+swa    → several languages at once
import { zukoQuoted, zukoCtx, zukoDownload, zukoUnwrap } from '../lib/zuko.admin.js'
import { zukoLog } from '../lib/zuko.utils.js'

const MAX_BYTES = 12 * 1024 * 1024
const workers = new Map() // lang → Promise<worker> (a worker is slow to start, so it is reused)

async function getWorker(lang) {
  if (!workers.has(lang)) {
    const p = (async () => {
      const { createWorker } = await import('tesseract.js')
      return createWorker(lang, 1, { cachePath: '/tmp/zuko-tesseract', logger: () => {} })
    })()
    workers.set(lang, p)
    p.catch(() => workers.delete(lang)) // a failed start must not be cached
  }
  return workers.get(lang)
}

// grayscale + upscale + contrast makes OCR noticeably more accurate; falls back to the raw image if sharp is missing
async function prepare(buffer) {
  try {
    const sharp = (await import('sharp')).default
    const img = sharp(buffer, { failOn: 'none' }).rotate()
    const { width = 0 } = await img.metadata()
    return await img
      .resize({ width: Math.min(Math.max(width, 1400), 2600), withoutEnlargement: false })
      .grayscale().normalize().sharpen().png().toBuffer()
  } catch (e) {
    zukoLog.warn(`pictext: image prepare skipped (${e?.message || e})`)
    return buffer
  }
}

// the image: replied message first, then the original from the handler cache (the quoted copy can lose its media key), then the command message itself
async function getImage(z) {
  const isImg = (m) => m && (m.imageMessage || m.documentMessage?.mimetype?.startsWith('image/'))
  const q = zukoQuoted(z)
  if (isImg(q)) {
    try {
      const sid = zukoCtx(z)?.stanzaId
      const cached = sid && globalThis.__zukoRecentMessages?.get(`${z.session.number}:${z.jid}:${sid}`)
      if (cached?.message) {
        const dl = await zukoDownload(zukoUnwrap(cached.message))
        if (dl?.buffer?.length) return dl
      }
    } catch {}
    return zukoDownload(q)
  }
  const own = zukoUnwrap(z.msg.message)
  return isImg(own) ? zukoDownload(own) : null
}

export default {
  name: 'pictext',
  aliases: ['ocr', 'imgtext', 'totext', 'readtext'],
  desc: 'Read the text inside a replied photo (OCR)',
  async run(z) {
    const lang = /^[a-z_]{3,7}(\+[a-z_]{3,7})*$/i.test(z.args?.[0] || '') ? z.args[0].toLowerCase() : 'eng'
    let media
    try { media = await getImage(z) } catch (e) {
      zukoLog.warn(`pictext download failed: ${e?.message || e}`)
      return z.reply('❌ I could not download that photo. Send it again and reply to it with *.pictext*.')
    }
    if (!media?.buffer?.length) return z.reply(`📝 Reply to a *photo* with *${z.prefix || '.'}pictext* and I will read the text in it.\nOther language: *${z.prefix || '.'}pictext swa*`)
    if (media.buffer.length > MAX_BYTES) return z.reply('❌ That image is too large (max 12 MB).')

    try {
      const worker = await getWorker(lang)
      const { data } = await worker.recognize(await prepare(media.buffer))
      const text = (data?.text || '')
        .replace(/\r/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
      if (!text) return z.reply('😕 I could not find any readable text in that photo.')
      await z.reply('```' + text.replace(/```/g, "'''") + '```')
    } catch (e) {
      zukoLog.warn(`pictext OCR failed: ${e?.message || e}`)
      const missing = /Cannot find (module|package)/i.test(e?.message || '')
      await z.reply(missing
        ? '❌ OCR engine is not installed. Run *npm install tesseract.js* on the bot and restart it.'
        : `❌ Could not read the text${lang !== 'eng' ? ` (language code "${lang}" may be wrong)` : ''}. Try a clearer photo.`)
    }
  }
}
