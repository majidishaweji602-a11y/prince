// ⟦ZUKO⟧ .giveaway [winners] [active] [admins] — pick random winners (admins only)
import { zukoGuard } from '../lib/zuko.admin.js'
import { zukoActivity, zukoEntryFor, zukoCount, zukoTz, zukoIsAdm, zukoIsBot, zukoMention, zukoTag } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'giveaway',
  aliases: ['raffle'],
  desc: 'Random winners. Usage: .giveaway [number] [active] [admins]  (active = chatted in 7d, admins = include admins)',
  async run(z) {
    const g = await zukoGuard(z)
    if (!g) return
    const flags = z.args.map((a) => a.toLowerCase())
    const n = Math.min(10, Math.max(1, parseInt(flags.find((a) => /^\d+$/.test(a))) || 1))
    const a = zukoActivity(z.session.number, z.jid)
    const tz = zukoTz(z.session.number, z.jid)
    let pool = g.meta.participants.filter((p) => !zukoIsBot(z, p))
    if (!flags.includes('admins')) pool = pool.filter((p) => !zukoIsAdm(p))
    if (flags.includes('active')) pool = pool.filter((p) => zukoCount(zukoEntryFor(a, p), 7, tz) > 0)
    if (!pool.length) return z.reply('😕 Nobody is eligible for the draw.')
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]] }
    const winners = pool.slice(0, n)
    await z.sock.sendMessage(z.jid, {
      text: zukoBox('🎁', 'GIVEAWAY WINNER' + (winners.length > 1 ? 'S' : ''), [`🎉 Congratulations!`, '', ...winners.map((p, i) => `${i + 1}. ${zukoTag(p)}`), '', `_drawn from ${pool.length} eligible member${pool.length === 1 ? '' : 's'}_`]),
      mentions: winners.map(zukoMention)
    }, { quoted: z.msg })
  }
}
