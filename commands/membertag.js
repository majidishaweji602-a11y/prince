// ⟦ZUKO⟧ .membertag admins|members|active|inactive [message]
import { zukoGuard } from '../lib/zuko.admin.js'
import { zukoActivity, zukoEntryFor, zukoCount, zukoTz, zukoIsAdm, zukoIsBot, zukoMention, zukoTag } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'membertag',
  desc: 'Tag a group of members. Usage: .membertag admins|members|active|inactive [message]',
  async run(z) {
    const g = await zukoGuard(z)
    if (!g) return
    const kind = (z.args[0] || '').toLowerCase()
    if (!['admins', 'members', 'active', 'inactive'].includes(kind)) return z.reply('Usage: .membertag admins|members|active|inactive [message]')
    const msg = z.args.slice(1).join(' ')
    const a = zukoActivity(z.session.number, z.jid)
    const tz = zukoTz(z.session.number, z.jid)
    const pool = g.meta.participants.filter((p) => !zukoIsBot(z, p))
    const pick = {
      admins: (p) => zukoIsAdm(p),
      members: (p) => !zukoIsAdm(p),
      active: (p) => zukoCount(zukoEntryFor(a, p), 7, tz) > 0,
      inactive: (p) => zukoCount(zukoEntryFor(a, p), 7, tz) === 0
    }[kind]
    const list = pool.filter(pick)
    if (!list.length) return z.reply('Nobody matches that group.')
    await z.sock.sendMessage(z.jid, {
      text: zukoBox('🏷️', `TAG · ${kind.toUpperCase()}`, [...(msg ? [msg, ''] : []), ...list.map(zukoTag)]),
      mentions: list.map(zukoMention)
    }, { quoted: z.msg })
  }
}
