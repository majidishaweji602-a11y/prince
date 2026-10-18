// ⟦ZUKO⟧ .welcome on|off|<text>  (per group, per linked account)
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGuard } from '../lib/zuko.admin.js'

export const ZUKO_DEFAULT_WELCOME = ''

export default {
  name: 'welcome',
  desc: 'Welcome new members. Usage: .welcome on | off | <your message> (use {user}, {group}, {count}; \\n = new line)',
  async run(zuko) {
    const g = await zukoGuard(zuko)
    if (!g) return
    const ns = zuko.session.number
    const key = `welcome:${zuko.jid}`
    const cur = zukoGet(ns, key, { enabled: false, text: ZUKO_DEFAULT_WELCOME })
    const input = zuko.text.trim()
    const arg = input.toLowerCase()

    if (!input) {
      return zuko.reply(
        `👋 Welcome is *${cur.enabled ? 'ON' : 'OFF'}* for this group.\n\nMessage:\n${cur.text || '(default card message)'}\n\n` +
        `Usage:\n.welcome on\n.welcome off\n.welcome <your message>  (use {user}, {group}, {count}; \\n = new line)`
      )
    }
    if (arg === 'on') {
      zukoSet(ns, key, { ...cur, enabled: true })
      return zuko.reply('✅ Welcome messages are now *ON* for this group.')
    }
    if (arg === 'off') {
      zukoSet(ns, key, { ...cur, enabled: false })
      return zuko.reply('✅ Welcome messages are now *OFF* for this group.')
    }
    if (arg === 'reset') {
      zukoSet(ns, key, { enabled: cur.enabled, text: ZUKO_DEFAULT_WELCOME })
      return zuko.reply('✅ Welcome message reset to default.')
    }
    zukoSet(ns, key, { enabled: true, text: input })
    await zuko.reply('✅ Welcome message saved and turned *ON* for this group.')
  }
}
