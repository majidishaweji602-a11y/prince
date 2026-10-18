// ⟦ZUKO⟧ .groupnotice | .groupnotice set <text> | .groupnotice clear
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGroup } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoFmt, zukoTz } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'groupnotice',
  aliases: ['notice'],
  desc: 'Show the group notice. Admins: .groupnotice set <text> | clear',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const ns = z.session.number
    const key = `notice:${z.jid}`
    const sub = (z.args[0] || '').toLowerCase()
    if (sub === 'set' || sub === 'clear') {
      const g = await zukoGroup(z)
      if (!g.senderAdmin) return z.reply('⛔ Group admins only.')
      if (sub === 'clear') { zukoSet(ns, key, null); return z.reply('🗑️ Notice cleared.') }
      const text = z.args.slice(1).join(' ').trim()
      if (!text) return z.reply('Usage: .groupnotice set <text>')
      zukoSet(ns, key, { text, by: zukoNumber(z.sender), at: Date.now() })
      return z.reply('📌 Notice saved. Everyone can read it with .groupnotice')
    }
    const n = zukoGet(ns, key, null)
    if (!n) return z.reply('📌 No notice set. Admins can use .groupnotice set <text>')
    await z.reply(zukoBox('📌', 'GROUP NOTICE', [n.text, '', `_set ${zukoFmt(n.at, zukoTz(ns, z.jid))}_`]))
  }
}
