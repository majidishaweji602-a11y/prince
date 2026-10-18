// ⟦ZUKO⟧ .streak [@user] — consecutive days active in this group
import { zukoActivity, zukoEntryFor, zukoTz, zukoDay, zukoDayShift, zukoPIds, zukoMention, zukoTag } from '../lib/zuko.activity.js'
import { zukoTargets } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'streak',
  aliases: ['streaks'],
  desc: 'Your daily chat streak. Usage: .streak [@user]',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const meta = await z.sock.groupMetadata(z.jid)
    const num = zukoNumber(zukoTargets(z)[0] || z.sender)
    const p = meta.participants.find((x) => zukoPIds(x).includes(num))
    if (!p) return z.reply('⚠️ That person is not in this group.')
    const u = zukoEntryFor(zukoActivity(z.session.number, z.jid), p)
    const days = new Set(Object.keys(u?.days || {}))
    const tz = zukoTz(z.session.number, z.jid)
    const today = zukoDay(Date.now(), tz)
    let cur = 0
    let d = days.has(today) ? today : zukoDayShift(today, -1)
    while (days.has(d)) { cur++; d = zukoDayShift(d, -1) }
    let best = 0, run = 0, prev = null
    for (const day of [...days].sort()) {
      run = prev && zukoDayShift(prev, 1) === day ? run + 1 : 1
      best = Math.max(best, run)
      prev = day
    }
    await z.sock.sendMessage(z.jid, {
      text: zukoBox('🔥', 'CHAT STREAK', [zukoTag(p), `🔥 Current: *${cur}* day${cur === 1 ? '' : 's'}`, `🏅 Best (last 60d): *${best}*`, cur ? '_Keep it going — chat today!_' : '_Chat today to start a streak!_']),
      mentions: [zukoMention(p)]
    }, { quoted: z.msg })
  }
}
