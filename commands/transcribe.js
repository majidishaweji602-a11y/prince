// ⟦ZUKO⟧ .transcribe — transcribe a quoted WhatsApp voice note/audio using Groq Whisper
function unwrap(message) {
  let m = message
  for (let i = 0; i < 4; i++) {
    const next = m?.ephemeralMessage?.message || m?.viewOnceMessageV2?.message || m?.viewOnceMessage?.message
    if (!next) break
    m = next
  }
  return m
}

export default {
  name: 'transcribe',
  aliases: ['transcription', 'speechtext'],
  category: 'tools',
  desc: 'Transcribe a replied voice note/audio to text. Usage: reply with .transcribe',
  async run(z) {
    const key = process.env.GROQ_API_KEY
    if (!key) return z.reply('⚙️ Transcription is not configured. Add GROQ_API_KEY in Heroku Config Vars.')
    const quoted = z.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage
    const media = unwrap(quoted)
    const audio = media?.audioMessage || media?.documentMessage
    if (!audio || (media.documentMessage && !/audio\//i.test(audio.mimetype || ''))) {
      return z.reply('🎙️ Reply to a voice note or audio file with .transcribe')
    }
    if (Number(audio.fileLength || 0) > 25 * 1024 * 1024) return z.reply('❌ Audio is too large. Maximum size is 25 MB.')
    await z.react('🎧').catch(() => {})
    try {
      const { downloadContentFromMessage } = await import('@rennzsync/baileys')
      if (typeof downloadContentFromMessage !== 'function') throw new Error('Media download is unavailable')
      const stream = await downloadContentFromMessage(audio, media.audioMessage ? 'audio' : 'document')
      const chunks = []
      let total = 0
      for await (const chunk of stream) {
        total += chunk.length
        if (total > 25 * 1024 * 1024) throw new Error('Audio exceeds 25 MB')
        chunks.push(chunk)
      }
      const buffer = Buffer.concat(chunks)
      if (!buffer.length) throw new Error('Empty audio')
      const mime = audio.mimetype || 'application/octet-stream'
      const ext = /ogg/i.test(mime) ? 'ogg' : /mp4|m4a/i.test(mime) ? 'm4a' : /wav/i.test(mime) ? 'wav' : /mpeg|mp3/i.test(mime) ? 'mp3' : 'bin'
      const form = new FormData()
      form.append('file', new Blob([buffer], { type: mime }), 'voice.' + ext)
      form.append('model', 'whisper-large-v3-turbo')
      form.append('response_format', 'json')
      const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key },
        body: form,
        signal: AbortSignal.timeout(90000)
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data?.error?.message || 'HTTP ' + response.status)
      const text = String(data.text || '').trim()
      if (!text) throw new Error('No speech detected')
      await z.reply('📝 *Transcription*\n\n' + text.slice(0, 3500))
      await z.react('✅').catch(() => {})
    } catch (e) {
      console.error('[transcribe]', e?.message || e)
      await z.reply(/No speech detected/i.test(e.message) ? 'I could not detect speech in that audio.' : '❌ Transcription failed. Check the audio and GROQ_API_KEY, then try again.')
      await z.react('❌').catch(() => {})
    }
  }
}
