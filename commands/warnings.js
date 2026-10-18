// ⟦ZUKO⟧ .warnings [@user] | .resetwarn @user
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGuard, zukoTargets } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'

export default {
  name: 'warnings',
  aliases: ['warns'],
  desc: 'Show warnings in this group',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const grp = zukoGet(z.session.number, 'warns', {})[z.jid] || {}
    const [target] = zukoTargets(z)
    if (target) {
      const n = zukoNumber(target)
      return z.sock.sendMessage(z.jid, { text: `📋 @${n} has *${grp[n] || 0}/3* warnings.`, mentions: [target] }, { quoted: z.msg })
    }
    const rows = Object.entries(grp).filter(([, c]) => c > 0)
    if (!rows.length) return z.reply('✅ Nobody has warnings in this group.')
    await z.sock.sendMessage(z.jid, {
      text: `📋 *Warnings*\n\n${rows.map(([n, c]) => `• @${n} — ${c}/3`).join('\n')}`,
      mentions: rows.map(([n]) => `${n}@s.whatsapp.net`)
    }, { quoted: z.msg })
  }
}
