// ⟦ZUKO⟧ .tts [-lang] text — text to voice note.  e.g. .tts -fr bonjour
import { zukoHttp } from '../lib/zuko.admin.js'

export default {
  name: 'tts',
  aliases: ['say'],
  desc: 'Text to speech. Usage: .tts -fr Bonjour',
  async run(z) {
    let args = [...z.args]
    let lang = 'en'
    if (/^-[a-z]{2}(-[a-z]{2})?$/i.test(args[0] || '')) lang = args.shift().slice(1).toLowerCase()
    const text = args.join(' ').trim()
    if (!text) return z.reply('Usage: .tts Hello there\nOther language: .tts -fr Bonjour')
    if (text.length > 200) return z.reply('❌ Max 200 characters.')
    try {
      const r = await zukoHttp(`https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(text)}`, { headers: { 'User-Agent': 'Mozilla/5.0' } })
      await z.sock.sendMessage(z.jid, { audio: Buffer.from(await r.arrayBuffer()), mimetype: 'audio/mpeg', ptt: true }, { quoted: z.msg })
    } catch { await z.reply('❌ Could not generate audio.') }
  }
}
