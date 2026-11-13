// ⟦ZUKO⟧ .play — YouTube audio as WhatsApp AUDIO (not document)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import {
  ytSearch,
  fetchYoutubeAudio,
  fetchViewsAndYear,
  formatViews
} from '../lib/ytMedia.js'
import { requireFfmpeg, getFfmpegPath } from '../lib/ffmpegBin.js'

function sniffAudioMime(buf, fallback = 'audio/mpeg') {
  if (!buf || buf.length < 12) return fallback
  // ID3 / MP3
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return 'audio/mpeg'
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return 'audio/mpeg'
  // OGG
  if (buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) return 'audio/ogg'
  // ftyp.... (m4a / mp4 audio)
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'audio/mp4'
  // WAV
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    return 'audio/wav'
  }
  return fallback
}

function runFfmpeg(args, timeoutMs = 90000) {
  const bin = requireFfmpeg()
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ['-y', '-hide_banner', '-loglevel', 'error', ...args], {
      stdio: ['ignore', 'ignore', 'pipe']
    })
    let err = ''
    const t = setTimeout(() => {
      try {
        p.kill('SIGKILL')
      } catch {}
      reject(new Error('ffmpeg timeout'))
    }, timeoutMs)
    p.stderr.on('data', (d) => {
      err += d.toString()
    })
    p.on('error', (e) => {
      clearTimeout(t)
      reject(
        e.code === 'ENOENT'
          ? new Error('ffmpeg binary missing — run: npm i ffmpeg-static@5.3.0')
          : e
      )
    })
    p.on('close', (code) => {
      clearTimeout(t)
      if (code === 0) resolve()
      else reject(new Error(err.trim() || `ffmpeg exit ${code}`))
    })
  })
}

/**
 * Re-encode whatever bytes the downloader API gave us into a clean,
 * guaranteed-playable MP3. This is what fixes "inadownload lakini
 * haipla": third-party APIs sometimes hand back audio with broken or
 * missing headers that WhatsApp's player silently refuses to play.
 * Re-encoding through ffmpeg always produces a valid file.
 */
async function toCleanMp3(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zuko-play-'))
  const inFile = path.join(dir, 'in')
  const outFile = path.join(dir, 'out.mp3')
  fs.writeFileSync(inFile, buf)
  try {
    await runFfmpeg(['-i', inFile, '-vn', '-acodec', 'libmp3lame', '-q:a', '2', outFile])
    return fs.readFileSync(outFile)
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true })
    } catch {}
  }
}

export default {
  name: 'play',
  aliases: ['yt', 'song', 'music', 'ytmp3', 'playaudio'],
  desc: 'Play YouTube audio',
  async run(zuko) {
    const q = zuko.text.trim()
    if (!q) return zuko.reply('Usage: `.play <song name or YouTube url>`')

    await zuko.react('🎵').catch(() => {})
    try {
      const hits = await ytSearch(q, 1)
      if (!hits.length) return zuko.reply('No results found.')
      const item = hits[0]
      await zuko.reply(`⏳ *Downloading audio…*\n📌 ${item.title}`)

      // Tries each provider fully (resolve a link, then actually fetch
      // it) and falls through to the next one if the link turns out to
      // be dead/expired by download time — see fetchYoutubeAudio() for why.
      const { buf: downloaded, media } = await fetchYoutubeAudio(item.url, 25 * 1024 * 1024)
      let buf = downloaded
      const title = media.title || item.title

      // Always re-encode so WhatsApp gets a clean, playable file —
      // falls back to the raw buffer only if ffmpeg isn't installed.
      let mime
      if (getFfmpegPath()) {
        // ffmpeg is installed, so it SHOULD be able to decode any real
        // audio file. If it fails, the downloaded bytes are not valid
        // audio (e.g. a tiny error page that slipped past the size
        // check) — better to say so than to send a silent/broken file.
        buf = await toCleanMp3(buf)
        mime = 'audio/mpeg'
      } else {
        mime =
          media.mimetype && /^audio\//i.test(media.mimetype)
            ? media.mimetype
            : sniffAudioMime(buf, 'audio/mpeg')
      }

      // Views + release year — from the search result if present,
      // otherwise fetched straight off the watch page as a fallback.
      let { views, year } = item
      if ((views == null || year == null) && item.id) {
        const extra = await fetchViewsAndYear(item.id)
        views = views ?? extra.views
        year = year ?? extra.year
      }
      const viewsText = formatViews(views) ?? 'N/A'
      const yearText = year ?? 'N/A'

      // Send as real audio bubble (not document, not PTT voice note)
      await zuko.sock.sendMessage(
        zuko.jid,
        {
          audio: buf,
          mimetype: mime,
          ptt: false,
          fileName: `${String(title).slice(0, 60)}.${mime.includes('mp4') ? 'm4a' : 'mp3'}`,
          contextInfo: {
            externalAdReply: {
              title: String(title).slice(0, 80),
              body: media.source ? `via ${media.source}` : 'NEXUS-MD',
              mediaType: 1,
              thumbnailUrl: item.thumbnail || undefined,
              sourceUrl: item.url
            }
          }
        },
        { quoted: zuko.msg }
      )

      await zuko.reply(
        `🎵 *${title}*\n👁️ Views: ${viewsText}\n📅 Year: ${yearText}\n🔗 ${item.url}\n🏷️ ${media.source || 'ok'}`
      )
      await zuko.react('✅').catch(() => {})
    } catch (e) {
      console.error('[play]', e)
      await zuko.reply(`❌ *Play failed*\n${e.message}`)
      await zuko.react('❌').catch(() => {})
    }
  }
}
