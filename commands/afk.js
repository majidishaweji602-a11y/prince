// ⟦ZUKO⟧ .afk [reason] — tell people who tag you that you're away
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoAliases } from '../lib/zuko.activity.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'afk',
  desc: 'Go AFK — the bot answers when someone tags you. Usage: .afk [reason]',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const ids = new Set(await zukoAliases(z, z.sender))
    if (z.msg.key.participantAlt) ids.add(zukoNumber(z.msg.key.participantAlt))
    const reason = (z.text || 'No reason').slice(0, 120)
    const afk = zukoGet(z.session.number, 'afk', {})
    afk[[...ids][0]] = { ids: [...ids], reason, since: Date.now(), jid: z.sender }
    zukoSet(z.session.number, 'afk', afk)
    await z.sock.sendMessage(z.jid, {
      text: zukoBox('💤', 'AFK SET', [`@${zukoNumber(z.sender)} is now away`, `📝 ${reason}`, '_Send any message to come back._']),
      mentions: [z.sender]
    }, { quoted: z.msg })
  }
}
