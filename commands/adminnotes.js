// ⟦ZUKO⟧ .adminnotes add <text> | list | del <n> — notes only admins can use
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGuard } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoFmt, zukoTz } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'adminnotes',
  aliases: ['anotes'],
  desc: 'Private admin notes. Usage: .adminnotes add <text> | list | del <n>',
  async run(z) {
    const g = await zukoGuard(z)
    if (!g) return
    const ns = z.session.number
    const key = `anotes:${z.jid}`
    const list = zukoGet(ns, key, [])
    const sub = (z.args[0] || 'list').toLowerCase()
    if (sub === 'add') {
      const text = z.args.slice(1).join(' ').trim()
      if (!text) return z.reply('Usage: .adminnotes add <text>')
      if (list.length >= 50) return z.reply('❌ Max 50 notes.')
      list.push({ text, by: zukoNumber(z.sender), at: Date.now() })
      zukoSet(ns, key, list)
      return z.reply(`📝 Note #${list.length} saved.`)
    }
    if (sub === 'del') {
      const n = parseInt(z.args[1])
      if (!n || n < 1 || n > list.length) return z.reply('Usage: .adminnotes del <number>')
      list.splice(n - 1, 1)
      zukoSet(ns, key, list)
      return z.reply('🗑️ Note removed.')
    }
    if (!list.length) return z.reply('📝 No admin notes yet. Use .adminnotes add <text>')
    const tz = zukoTz(ns, z.jid)
    await z.reply(zukoBox('🛡️', 'ADMIN NOTES', list.map((n, i) => `${i + 1}. ${n.text}\n   _${zukoFmt(n.at, tz)}_`)))
  }
}
