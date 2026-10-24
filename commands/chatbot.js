// ⟦ZUKO⟧ .chatbot — control the multilingual auto-reply (owner only)
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoChatReset, DEFAULT_OFF } from '../lib/zuko.chatbot.js'

const yes = (v) => (v ? '✅ ON' : '❌ OFF')
const groupLabel = (g) => (g === false || g === 'off' ? '❌ OFF' : g === 'mention' ? '🔔 mention/reply tu' : '✅ kila ujumbe')

export default {
  name: 'chatbot',
  aliases: ['cb', 'autochat'],
  owner: true,
  desc: 'Auto-reply chatbot in many languages. Usage: .chatbot on | off | groups all/mention/off | lang <language|auto> | reset',
  async run(z) {
    const num = z.session.number
    const [sub, ...rest] = z.args.map((a) => a.toLowerCase())
    const p = z.prefix

    if (sub === 'on' || sub === 'off') {
      zukoSet(num, 'chatbot', sub === 'on')
      return z.reply(sub === 'on'
        ? '🤖 *Chatbot IMEWASHWA* ✅\nNitajibu *kila ujumbe* (DM na groups) kwa lugha ya muandishi.'
        : '🤖 *Chatbot IMEZIMWA* ❌\nBado unaweza kutumia ' + p + 'chat <ujumbe>.')
    }

    if (sub === 'groups') {
      const v = rest[0]
      if (!['on', 'off', 'all', 'mention'].includes(v)) return z.reply(`Usage: ${p}chatbot groups all | mention | off`)
      const val = v === 'off' ? false : v === 'mention' ? 'mention' : 'all'
      zukoSet(num, 'chatbot:groups', val)
      return z.reply(`👥 Groups: ${groupLabel(val)}`)
    }

    if (sub === 'lang' || sub === 'language') {
      const lang = z.args.slice(1).join(' ').trim()
      if (!lang) return z.reply(`Usage: ${p}chatbot lang <lugha | auto>\nMfano: ${p}chatbot lang Swahili`)
      if (lang.length > 30 || !/^[\p{L}\s\-()]+$/u.test(lang)) return z.reply('❌ Jina la lugha si sahihi.')
      zukoSet(num, 'chatbot:lang', lang.toLowerCase() === 'auto' ? 'auto' : lang)
      return z.reply(lang.toLowerCase() === 'auto'
        ? '🌍 Lugha: *auto* — nitajibu kwa lugha anayotumia mtu.'
        : `🌍 Lugha: *${lang}* — nitajibu kwa ${lang} kila wakati.`)
    }

    if (sub === 'reset') {
      zukoChatReset(`${num}:${z.jid}`)
      return z.reply('🔄 Kumbukumbu ya chat hii imefutwa.')
    }

    return z.reply(
      `🤖 *CHATBOT*\n\n` +
      `Hali: ${yes(zukoGet(num, 'chatbot', DEFAULT_ON))}\n` +
      `Groups: ${groupLabel(zukoGet(num, 'chatbot:groups', 'all'))}\n` +
      `Lugha: ${zukoGet(num, 'chatbot:lang', 'auto')}\n\n` +
      `• ${p}chatbot on / off\n` +
      `• ${p}chatbot groups all / mention / off\n` +
      `• ${p}chatbot lang Swahili | auto\n` +
      `• ${p}chatbot reset\n` +
      `• ${p}chat <ujumbe> — inafanya kazi hata ikiwa imezimwa`
    )
  }
        }
