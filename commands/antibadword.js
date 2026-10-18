// ⟦ZUKO⟧ .antibadword on|off|add <word>|remove <word>|list  — deletes messages with banned words
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGuard } from '../lib/zuko.admin.js'

export default {
  name: 'antibadword',
  aliases: ['badword'],
  desc: 'Delete messages containing banned words',
  async run(z) {
    if (!(await zukoGuard(z))) return
    const ns = z.session.number
    const sub = (z.args[0] || '').toLowerCase()
    const word = z.args.slice(1).join(' ').toLowerCase().trim()
    const list = zukoGet(ns, 'badwords', [])

    if (sub === 'on' || sub === 'off') {
      zukoSet(ns, 'antibadword', sub === 'on')
      return z.reply(`🛡️ antibadword is now ${sub.toUpperCase()}.${sub === 'on' && !list.length ? '\nAdd words with .antibadword add <word>' : ''}`)
    }
    if (sub === 'add' && word) {
      if (!list.includes(word)) zukoSet(ns, 'badwords', [...list, word])
      return z.reply(`✅ Added "${word}". (${new Set([...list, word]).size} words)`)
    }
    if ((sub === 'remove' || sub === 'del') && word) {
      zukoSet(ns, 'badwords', list.filter((w) => w !== word))
      return z.reply(`✅ Removed "${word}".`)
    }
    if (sub === 'list') return z.reply(list.length ? `🚫 Banned words:\n${list.map((w) => `• ${w}`).join('\n')}` : 'No banned words yet.')
    await z.reply(`🛡️ antibadword: *${zukoGet(ns, 'antibadword', false) ? 'ON' : 'OFF'}* · ${list.length} words\n\nUsage:\n.antibadword on|off\n.antibadword add <word>\n.antibadword remove <word>\n.antibadword list`)
  }
}
