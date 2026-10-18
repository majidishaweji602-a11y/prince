// ⟦ZUKO⟧ .goodbye on|off|<text>  (per group, per linked account)
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGuard } from '../lib/zuko.admin.js'

export const ZUKO_DEFAULT_GOODBYE = ''

export default {
  name: 'goodbye',
  desc: 'Say goodbye to leavers. Usage: .goodbye on | off | <your message> (use {user}, {group}, {count}; \\n = new line)',
  async run(zuko) {
    const g = await zukoGuard(zuko)
    if (!g) return
    const ns = zuko.session.number
    const key = `goodbye:${zuko.jid}`
    const cur = zukoGet(ns, key, { enabled: false, text: ZUKO_DEFAULT_GOODBYE })
    const input = zuko.text.trim()
    const arg = input.toLowerCase()

    if (!input) {
      return zuko.reply(
        `👋 Goodbye is *${cur.enabled ? 'ON' : 'OFF'}* for this group.\n\nMessage:\n${cur.text || '(default card message)'}\n\n` +
        `Usage:\n.goodbye on\n.goodbye off\n.goodbye <your message>  (use {user}, {group}, {count}; \\n = new line)`
      )
    }
    if (arg === 'on') {
      zukoSet(ns, key, { ...cur, enabled: true })
      return zuko.reply('✅ Goodbye messages are now *ON* for this group.')
    }
    if (arg === 'off') {
      zukoSet(ns, key, { ...cur, enabled: false })
      return zuko.reply('✅ Goodbye messages are now *OFF* for this group.')
    }
    if (arg === 'reset') {
      zukoSet(ns, key, { enabled: cur.enabled, text: ZUKO_DEFAULT_GOODBYE })
      return zuko.reply('✅ Goodbye message reset to default.')
    }
    zukoSet(ns, key, { enabled: true, text: input })
    await zuko.reply('✅ Goodbye message saved and turned *ON* for this group.')
  }
}
