import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGuard, zukoTargets } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'

export default {
  name: 'resetwarn',
  aliases: ['clearwarn'],
  desc: 'Clear a member\'s warnings',
  async run(z) {
    if (!(await zukoGuard(z))) return
    const [target] = zukoTargets(z)
    if (!target) return z.reply('Tag or reply to the member.\nUsage: .resetwarn @user')
    const all = zukoGet(z.session.number, 'warns', {})
    if (all[z.jid]) delete all[z.jid][zukoNumber(target)]
    zukoSet(z.session.number, 'warns', all)
    await z.reply('✅ Warnings cleared.')
  }
}
