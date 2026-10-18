import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoTargets } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'

export default {
  name: 'unban',
  owner: true,
  desc: 'Let a banned user use the bot again',
  async run(z) {
    const raw = z.args[0]?.replace(/\D/g, '')
    const num = zukoTargets(z)[0] ? zukoNumber(zukoTargets(z)[0]) : (raw?.length > 6 ? raw : (!z.isGroup ? zukoNumber(z.jid) : ''))
    if (!num) return z.reply('Usage: .unban @user  (or reply, or number)')
    zukoSet(z.session.number, 'banned', zukoGet(z.session.number, 'banned', []).filter((n) => n !== num))
    await z.reply(`✅ +${num} is unbanned.`)
  }
}
