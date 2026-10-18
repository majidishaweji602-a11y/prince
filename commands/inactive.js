// ⟦ZUKO⟧ .inactive [days] — members with no messages for N days (admins only)
import { zukoGuard } from '../lib/zuko.admin.js'
import { zukoActivity, zukoEntryFor, zukoCount, zukoTz, zukoIsBot, zukoMention, zukoTag } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'inactive',
  aliases: ['listinactive', 'ghosts'],
  desc: 'List members with no messages in N days (default 7, max 60). Usage: .inactive [days]',
  async run(z) {
    const g = await zukoGuard(z)
    if (!g) return
    const days = Math.min(60, Math.max(1, parseInt(z.args[0]) || 7))
    const a = zukoActivity(z.session.number, z.jid)
    const tz = zukoTz(z.session.number, z.jid)
    const quiet = g.meta.participants.filter((p) => !zukoIsBot(z, p) && zukoCount(zukoEntryFor(a, p), days, tz) === 0)
    const trackedDays = Math.floor((Date.now() - a.since) / 86400000)
    const note = trackedDays < days ? `\n⚠️ I've only tracked ${trackedDays} day${trackedDays === 1 ? '' : 's'} so far, so this may be incomplete.` : ''
    if (!quiet.length) return z.reply(`✅ Everyone chatted in the last ${days} day${days === 1 ? '' : 's'}.${note}`)
    const shown = quiet.slice(0, 50)
    await z.sock.sendMessage(z.jid, {
      text: zukoBox('😴', `INACTIVE · ${days}D`, [`*${quiet.length}* silent member${quiet.length === 1 ? '' : 's'}`, ...shown.map((p, i) => `${i + 1}. ${zukoTag(p)}`), ...(quiet.length > 50 ? [`…and ${quiet.length - 50} more`] : [])]) + note,
      mentions: shown.map(zukoMention)
    }, { quoted: z.msg })
  }
}
