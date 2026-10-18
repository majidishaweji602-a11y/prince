// ⟦ZUKO⟧ .membercount
import { zukoIsAdm } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'membercount',
  aliases: ['members'],
  desc: 'How many members this group has',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const meta = await z.sock.groupMetadata(z.jid)
    const admins = meta.participants.filter(zukoIsAdm).length
    await z.reply(zukoBox('👥', 'MEMBER COUNT', [`*${meta.subject}*`, `Total: *${meta.participants.length}*`, `Admins: *${admins}*  ·  Members: *${meta.participants.length - admins}*`]))
  }
}
