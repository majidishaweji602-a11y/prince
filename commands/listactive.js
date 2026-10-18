// ⟦ZUKO⟧ .listactive [days] — members who chatted in the last N days
import { zukoActivity, zukoEntryFor, zukoCount, zukoTz, zukoIsBot, zukoMention, zukoTag } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'listactive',
  desc: 'List members active in the last N days (default 7). Usage: .listactive [days]',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const days = Math.min(60, Math.max(1, parseInt(z.args[0]) || 7))
    const meta = await z.sock.groupMetadata(z.jid)
    const a = zukoActivity(z.session.number, z.jid)
    const tz = zukoTz(z.session.number, z.jid)
    const rows = meta.participants.filter((p) => !zukoIsBot(z, p))
      .map((p) => ({ p, n: zukoCount(zukoEntryFor(a, p), days, tz) })).filter((r) => r.n > 0).sort((x, y) => y.n - x.n).slice(0, 50)
    if (!rows.length) return z.reply('📊 No activity tracked yet.')
    await z.sock.sendMessage(z.jid, {
      text: zukoBox('🔥', `ACTIVE · ${days}D`, rows.map((r, i) => `${i + 1}. ${zukoTag(r.p)} — ${r.n}`)),
      mentions: rows.map((r) => zukoMention(r.p))
    }, { quoted: z.msg })
  }
}
