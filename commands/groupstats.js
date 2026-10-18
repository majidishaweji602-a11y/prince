// ⟦ZUKO⟧ .groupstats — members, admins and message counts
import { zukoActivity, zukoEntryFor, zukoCount, zukoTz, zukoIsAdm, zukoIsBot, zukoTag, zukoMention } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'groupstats',
  aliases: ['gstats'],
  desc: 'Group statistics',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const meta = await z.sock.groupMetadata(z.jid)
    const a = zukoActivity(z.session.number, z.jid)
    const tz = zukoTz(z.session.number, z.jid)
    const users = Object.values(a.users)
    const sum = (d) => users.reduce((n, u) => n + zukoCount(u, d, tz), 0)
    const members = meta.participants.filter((p) => !zukoIsBot(z, p))
    const active7 = members.filter((p) => zukoCount(zukoEntryFor(a, p), 7, tz) > 0).length
    const top = members.map((p) => ({ p, n: zukoCount(zukoEntryFor(a, p), 7, tz) })).sort((x, y) => y.n - x.n)[0]
    const lines = [
      `👥 Members: *${meta.participants.length}*  🛡️ Admins: *${meta.participants.filter(zukoIsAdm).length}*`,
      `💬 Today: *${sum(1)}*  ·  7 days: *${sum(7)}*  ·  total: *${sum(Infinity)}*`,
      `🔥 Active (7d): *${active7}*  ·  😴 Quiet: *${members.length - active7}*`
    ]
    if (top?.n) lines.push(`🏆 Top this week: ${zukoTag(top.p)} (${top.n})`)
    lines.push(`_tracking since ${new Date(a.since).toLocaleDateString('en-GB')}_`)
    await z.sock.sendMessage(z.jid, { text: zukoBox('📊', 'GROUP STATS', [`*${meta.subject}*`, ...lines]), mentions: top?.n ? [zukoMention(top.p)] : [] }, { quoted: z.msg })
  }
}
