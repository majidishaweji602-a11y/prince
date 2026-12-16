// PRINCE MINI — per-user language preference
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoNumber } from '../lib/zuko.utils.js'

const LANGUAGES = [
  { code: 'sw', name: 'Kiswahili', flag: '🇹🇿', ai: 'Swahili' },
  { code: 'en', name: 'English', flag: '🇬🇧', ai: 'English' },
  { code: 'fr', name: 'French', flag: '🇫🇷', ai: 'French' },
  { code: 'ar', name: 'Arabic', flag: '🇸🇦', ai: 'Arabic' },
  { code: 'es', name: 'Spanish', flag: '🇪🇸', ai: 'Spanish' },
  { code: 'pt', name: 'Portuguese', flag: '🇵🇹', ai: 'Portuguese' }
]

export default {
  name: 'language',
  aliases: ['lang'],
  category: 'system',
  desc: 'Choose your PRINCE MINI reply language',

  async run(zuko) {
    const user = zukoNumber(zuko.sender) || zukoNumber(zuko.jid)
    if (!user) return zuko.reply('❌ I could not identify your WhatsApp account.')
    const key = `language:${user}`
    const action = String(zuko.args?.[0] || '').toLowerCase()
    const selected = LANGUAGES.find((item) => item.code === action)

    if (selected) {
      zukoSet(zuko.session.number, key, selected.code)
      return zuko.reply(`✅ Language saved: ${selected.flag} ${selected.name}\nYour AI chatbot replies will use this language when chatbot is enabled.`)
    }

    const currentCode = zukoGet(zuko.session.number, key, 'auto')
    const current = LANGUAGES.find((item) => item.code === currentCode)
    const rows = LANGUAGES.map((item) => ({
      title: `${item.flag} ${item.name}`,
      rowId: `${zuko.prefix || '.'}language ${item.code}`,
      description: item.code === currentCode ? 'Currently selected' : 'Set as my language'
    }))
    rows.push({
      title: '🌐 Automatic',
      rowId: `${zuko.prefix || '.'}language auto`,
      description: 'Reply in the language I use'
    })

    if (action === 'auto') {
      zukoSet(zuko.session.number, key, 'auto')
      return zuko.reply('✅ Language set to Automatic. The AI chatbot will follow the language you write in.')
    }

    return zuko.buttons({
      text: `🌐 *PRINCE MINI — LANGUAGE*\n\nCurrent: ${current ? `${current.flag} ${current.name}` : '🌐 Automatic'}\n\nChoose your preferred reply language:`,
      buttons: [{
        text: 'Choose language',
        sections: [{ title: 'Available languages', rows }]
      }]
    })
  }
}
