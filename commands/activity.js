// ⟦ZUKO⟧ .activity [@user] — someone's message counts
import { zukoActivity, zukoEntryFor, zukoCount, zukoTz, zukoPIds, zukoIsBot, zukoMention, zukoTag, zukoDur } from '../lib/zuko.activity.js'
import { zukoTargets } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'activity',
  aliases: ['myactivity', 'rank'],
  desc: 'Message stats for you or a tagged member. Usage: .activity [@user]',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const meta = await z.sock.groupMetadata(z.jid)
    const num = zukoNumber(zukoTargets(z)[0] || z.sender)
    const p = meta.participants.find((x) => zukoPIds(x).includes(num))
    if (!p) return z.reply('⚠️ That person is not in this group.')
    const a = zukoActivity(z.session.number, z.jid)
    const tz = zukoTz(z.session.number, z.jid)
    const u = zukoEntryFor(a, p)
    if (!u) return z.sock.sendMessage(z.jid, { text: `📊 No messages tracked for ${zukoTag(p)} yet.`, mentions: [zukoMention(p)] }, { quoted: z.msg })
    const ranked = meta.participants.filter((x) => !zukoIsBot(z, x)).map((x) => zukoCount(zukoEntryFor(a, x), Infinity, tz)).sort((x, y) => y - x)
    const rank = ranked.indexOf(u.total) + 1
    await z.sock.sendMessage(z.jid, {
      text: zukoBox('📈', 'ACTIVITY', [
        zukoTag(p),
        `💬 Today *${zukoCount(u, 1, tz)}* · Week *${zukoCount(u, 7, tz)}* · Month *${zukoCount(u, 30, tz)}*`,
        `📦 Total: *${u.total}*  ·  🏅 Rank: *#${rank}* of ${ranked.length}`,
        `🕒 Last message: ${zukoDur(Date.now() - u.last)} ago`
      ]),
      mentions: [zukoMention(p)]
    }, { quoted: z.msg })
  }
}
