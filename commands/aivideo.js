// ⟦ZUKO⟧ .aivideo — generate a video from a text prompt with Kling via fal.ai.
// Requires FAL_KEY in the hosting environment. Video generation is a paid third-party API.
import { fal } from '@fal-ai/client'

const MODEL = process.env.AIVIDEO_MODEL || 'fal-ai/kling-video/v3/standard/text-to-video'
const MAX_VIDEO_BYTES = 60 * 1024 * 1024

function parseRequest(raw) {
  const text = String(raw || '').trim()
  const durationMatch = text.match(/(?:^|\s)--duration=(3|4|5|6|7|8|9|10|11|12|13|14|15)(?=\s|$)/i)
  const ratioMatch = text.match(/(?:^|\s)--ratio=(16:9|9:16|1:1)(?=\s|$)/i)
  const prompt = text
    .replace(/(?:^|\s)--duration=(?:3|4|5|6|7|8|9|10|11|12|13|14|15)(?=\s|$)/ig, ' ')
    .replace(/(?:^|\s)--ratio=(?:16:9|9:16|1:1)(?=\s|$)/ig, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return { prompt, duration: durationMatch?.[1] || '5', aspect_ratio: ratioMatch?.[1] || '16:9' }
}

async function downloadVideo(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) })
  if (!response.ok) throw new Error(`Imeshindikana kupakua video (HTTP ${response.status}).`)
  const declared = Number(response.headers.get('content-length') || 0)
  if (declared > MAX_VIDEO_BYTES) throw new Error('Video imezidi kikomo cha WhatsApp cha 60 MB.')
  const data = Buffer.from(await response.arrayBuffer())
  if (!data.length) throw new Error('Huduma imerudisha video tupu.')
  if (data.length > MAX_VIDEO_BYTES) throw new Error('Video imezidi kikomo cha WhatsApp cha 60 MB.')
  return data
}

export default {
  name: 'aivideo',
  aliases: ['text2video', 't2v'],
  category: 'ai',
  desc: 'Generate an AI video from a text prompt (Kling)',
  async run(z) {
    const { prompt, duration, aspect_ratio } = parseRequest(z.text)
    if (!prompt) {
      return z.reply(
        `🎬 *PRINCE AI VIDEO*\n\n` +
        `Matumizi: ${z.prefix}aivideo <maelezo ya video>\n\n` +
        `Mfano: ${z.prefix}aivideo A cinematic shot of a lion walking at sunset\n\n` +
        `Chaguo: --duration=5 (sekunde 3–15), --ratio=16:9 au 9:16\n` +
        `Mfano: ${z.prefix}aivideo A person walking in Dar es Salaam --duration=5 --ratio=9:16`
      )
    }

    const key = process.env.FAL_KEY
    if (!key) {
      return z.reply('⚙️ AI Video haijawashwa bado. Weka FAL_KEY kwenye Heroku Config Vars kisha restart app.')
    }

    await z.react('🎬').catch(() => {})
    await z.reply('⏳ *Prince AI Video inaanza kutengeneza video…*\nInaweza kuchukua dakika kadhaa. Subiri hapa.')
    try {
      fal.config({ credentials: key })
      const result = await fal.subscribe(MODEL, {
        input: {
          prompt: prompt.slice(0, 1800),
          duration,
          aspect_ratio,
          generate_audio: false,
          enable_safety_checker: true
        },
        logs: false
      })
      const videoUrl = result?.data?.video?.url
      if (!videoUrl) throw new Error('AI haikurudisha kiungo cha video.')
      const video = await downloadVideo(videoUrl)
      await z.sock.sendMessage(z.jid, {
        video,
        mimetype: 'video/mp4',
        fileName: 'prince-ai-video.mp4',
        caption: `🎬 *PRINCE AI VIDEO*\n📝 ${prompt.slice(0, 500)}\n⏱️ ${duration}s • ${aspect_ratio}`
      }, { quoted: z.msg })
      await z.react('✅').catch(() => {})
    } catch (error) {
      console.error('[aivideo]', error)
      const message = String(error?.message || error).slice(0, 500)
      await z.reply(`❌ *AI Video imeshindwa*\n${message}\n\nKagua FAL_KEY, salio la akaunti ya fal.ai na jaribu tena.`)
      await z.react('❌').catch(() => {})
    }
  }
}
