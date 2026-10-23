// ⟦ZUKO⟧ lib/videoFix.js — make any downloaded video playable on WhatsApp
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { getFfmpegPath } from './ffmpegBin.js'

const run = promisify(execFile)

/**
 * WhatsApp only plays MP4 with H.264 video (+ AAC audio).
 * If the downloaded file is anything else (webm/VP9/HEVC/mov/odd codec),
 * re-encode it so it does not show "something is wrong with the video file".
 * Already-valid files are returned untouched (fast path).
 */
export async function ensurePlayableMp4(buf) {
  const ffmpeg = getFfmpegPath()
  if (!ffmpeg) return buf
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zuko-vid-'))
  const inp = path.join(dir, 'in.bin')
  const out = path.join(dir, 'out.mp4')
  try {
    fs.writeFileSync(inp, buf)

    // Inspect codecs (ffmpeg prints stream info on stderr and exits non-zero without output)
    let info = ''
    try {
      await run(ffmpeg, ['-hide_banner', '-i', inp], { timeout: 20000 })
    } catch (e) {
      info = String(e.stderr || '')
    }
    if (info && !/Video:/i.test(info)) {
      const head = buf.subarray(0, 120).toString('utf8').replace(/\s+/g, ' ').trim()
      throw new Error(`Faili iliyopakuliwa si video halali (huenda link imezuiwa/IP): ${head.slice(0, 80)}`)
    }
    const isMp4 = buf.toString('ascii', 4, 8) === 'ftyp'
    const h264 = /Video:\s*h264/i.test(info)
    const hasAudio = /Audio:/i.test(info)
    const aac = /Audio:\s*aac/i.test(info)
    const yuv420 = /yuv420p/i.test(info)
    if (isMp4 && h264 && yuv420 && (!hasAudio || aac)) return buf

    await run(
      ffmpeg,
      [
        '-y', '-i', inp,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:a', 'aac', '-b:a', '128k',
        '-movflags', '+faststart',
        out
      ],
      { timeout: 180000, maxBuffer: 1024 * 1024 * 20 }
    )
    const fixed = fs.readFileSync(out)
    return fixed.length > 1000 ? fixed : buf
  } catch (e) {
    if (/si video halali/.test(e.message)) throw e
    console.error('[ensurePlayableMp4]', e.message)
    return buf
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
    }
