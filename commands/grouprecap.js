// ⟦ZUKO⟧ .grouprecap — today in this group
import { zukoActivity, zukoEntryFor, zukoCount, zukoTz, zukoDay, zukoIsBot, zukoMention, zukoTag } from '../lib/zuko.activity.js'
import { zukoGet } from '../lib/zuko.store.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'grouprecap',
  aliases: ['recap'],
  desc: "Today's recap: messages, top chatters, birthdays and events",
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const ns = z.session.number
    const tz = zukoTz(ns, z.jid)
    const meta = await z.sock.groupMetadata(z.jid)
    const a = zukoActivity(ns, z.jid)
    const rows = meta.participants.filter((p) => !zukoIsBot(z, p))
      .map((p) => ({ p, n: zukoCount(zukoEntryFor(a, p), 1, tz) })).filter((r) => r.n > 0).sort((x, y) => y.n - x.n)
    const total = rows.reduce((n, r) => n + r.n, 0)
    const top3 = rows.slice(0, 3)
    const today = zukoDay(Date.now(), tz)
    const [, mm, dd] = today.split('-').map(Number)
    const bdays = Object.values(zukoGet(ns, `bday:${z.jid}`, {})).filter((b) => b.d === dd && b.m === mm)
    const events = zukoGet(ns, `events:${z.jid}`, []).filter((e) => zukoDay(e.ts, tz) === today)
    const medals = ['🥇', '🥈', '🥉']
    const lines = [`💬 *${total}* messages from *${rows.length}* people today`]
    if (top3.length) lines.push('', ...top3.map((r, i) => `${medals[i]} ${zukoTag(r.p)} — ${r.n}`))
    if (bdays.length) lines.push('', `🎂 Birthday today: ${bdays.map((b) => `@${b.jid.split('@')[0].split(':')[0]}`).join(', ')}`)
    if (events.length) lines.push('', ...events.map((e) => `📅 Today: ${e.title}`))
    await z.sock.sendMessage(z.jid, {
      text: zukoBox('🗞️', 'TODAY IN THE GROUP', lines),
      mentions: [...top3.map((r) => zukoMention(r.p)), ...bdays.map((b) => b.jid)]
    }, { quoted: z.msg })
  }
}
