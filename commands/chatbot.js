// ⟦ZUKO⟧ .chatbot on|off — AI auto-reply switch (the hook lives in lib/zuko.chatbot.js)
//   .chatbot on / off        → turn auto-reply for this linked account
//   .chatbot groups all|mention|off
//   .chatbot lang <language> → force a reply language (.chatbot lang auto = follow the user)
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { DEFAULT_ON } from '../lib/zuko.chatbot.js'

export default {
  name: 'chatbot',
  aliases: ['autoreply'],
  owner: true,
  desc: 'AI auto-reply. Usage: .chatbot on | off | groups all|mention|off | lang <language>',
  async run(z) {
    const ns = z.session.number
    const [sub, ...rest] = z.args
    const s = String(sub || '').toLowerCase()

    if (s === 'on' || s === 'off') {
      zukoSet(ns, 'chatbot', s === 'on')
      return z.reply(`🤖 Chatbot is now *${s.toUpperCase()}*.`)
    }
    if (s === 'groups') {
      const v = String(rest[0] || '').toLowerCase()
      if (!['all', 'mention', 'off'].includes(v)) return z.reply(`Usage: ${z.prefix}chatbot groups all|mention|off`)
      zukoSet(ns, 'chatbot:groups', v)
      return z.reply(`👥 Chatbot in groups: *${v}*`)
    }
    if (s === 'lang') {
      const v = rest.join(' ').trim() || 'auto'
      zukoSet(ns, 'chatbot:lang', v)
      return z.reply(`🌍 Chatbot language: *${v}*`)
    }
    const on = zukoGet(ns, 'chatbot', DEFAULT_ON)
    return z.reply(
      `🤖 Chatbot: *${on ? 'ON' : 'OFF'}*\n👥 Groups: *${zukoGet(ns, 'chatbot:groups', 'all')}*\n🌍 Language: *${zukoGet(ns, 'chatbot:lang', 'auto')}*\n\n` +
      `${z.prefix}chatbot on | off\n${z.prefix}chatbot groups all|mention|off\n${z.prefix}chatbot lang <language|auto>`
    )
        }
