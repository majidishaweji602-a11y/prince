// ⟦ZUKO⟧ .chat <message> — talk to the multilingual AI directly (works even when auto-reply is OFF)
import { zukoGet } from '../lib/zuko.store.js'
import { zukoQuoted } from '../lib/zuko.admin.js'
import { zukoChatAsk, zukoChunk } from '../lib/zuko.chatbot.js'

export default {
  name: 'chat',
  aliases: ['sema', 'talk'],
  desc: 'Chat with the AI in any language. Usage: .chat habari, nieleze kuhusu AI',
  async run(z) {
    const q = zukoQuoted(z)
    const text = (z.text.trim() || q?.conversation || q?.extendedTextMessage?.text || '').slice(0, 1500)
    if (!text) return z.reply(`💬 Usage: ${z.prefix}chat <ujumbe>\nAndika kwa lugha yoyote — nitajibu kwa lugha hiyo.`)
    await z.react('💬').catch(() => {})
    try { await z.sock.sendPresenceUpdate('composing', z.jid) } catch {}
    try {
      const out = await zukoChatAsk(`${z.session.number}:${z.jid}`, text, zukoGet(z.session.number, 'chatbot:lang', 'auto'))
      for (const part of zukoChunk(out)) await z.reply(part)
    } catch {
      await z.reply('❌ AI haikujibu sasa hivi. Jaribu tena baada ya muda mfupi.')
    }
  }
                                          }
