// ⟦ZUKO⟧ .ban @user | .ban list — stop someone from using this account's bot
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoTargets } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoCfg } from '../config/zuko.config.js'

export default {
  name: 'ban',
  owner: true,
  desc: 'Block a user from using the bot (tag, reply, or number)',
  async run(z) {
    const ns = z.session.number
    const list = zukoGet(ns, 'banned', [])
    if ((z.args[0] || '').toLowerCase() === 'list') return z.reply(list.length ? `🚫 *Banned*\n${list.map((n) => `• +${n}`).join('\n')}` : 'Nobody is banned.')
    const raw = z.args[0]?.replace(/\D/g, '')
    const num = zukoTargets(z)[0] ? zukoNumber(zukoTargets(z)[0]) : (raw?.length > 6 ? raw : (!z.isGroup ? zukoNumber(z.jid) : ''))
    if (!num) return z.reply('Usage: .ban @user  (or reply, or .ban 2548012345678)\n.ban list')
    if ([ns, zukoCfg.owner].includes(num)) return z.reply('😅 I will not ban the owner.')
    if (!list.includes(num)) zukoSet(ns, 'banned', [...list, num])
    await z.reply(`🚫 +${num} can no longer use the bot.`)
  }
}
