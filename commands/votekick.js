// ⟦ZUKO⟧ .votekick @user — members vote; the bot removes them at the vote target (needs bot admin)
//        .votekick yes | status | cancel (admin) | set <n> (admin)
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGroup, zukoTargets } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoPIds, zukoIsAdm, zukoIsBot, zukoMention, zukoTag } from '../lib/zuko.activity.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoBox } from '../lib/zuko.frame.js'

const votes = new Map() // `${ns}|${gid}` -> { p, voters:Set, need, until }
const TTL = 10 * 60 * 1000

export default {
  name: 'votekick',
  desc: 'Vote to remove a member. Usage: .votekick @user · .votekick yes · status · (admins) cancel · set <n>',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const ns = z.session.number
    const k = `${ns}|${z.jid}`
    const g = await zukoGroup(z)
    const need = zukoGet(ns, `vk:${z.jid}`, 5)
    const sub = (z.args[0] || '').toLowerCase()
    let v = votes.get(k)
    if (v && Date.now() > v.until) { votes.delete(k); v = null }
    const voter = zukoNumber(z.sender)

    if (sub === 'set') {
      if (!g.senderAdmin) return z.reply('⛔ Group admins only.')
      const n = parseInt(z.args[1])
      if (!n || n < 2 || n > 50) return z.reply('Usage: .votekick set <votes needed, 2–50>')
      zukoSet(ns, `vk:${z.jid}`, n)
      return z.reply(`✅ Votes needed to kick: *${n}*`)
    }
    if (sub === 'cancel') {
      if (!g.senderAdmin) return z.reply('⛔ Group admins only.')
      if (!v) return z.reply('No vote is running.')
      votes.delete(k)
      return z.reply('🛑 Vote cancelled.')
    }
    if (sub === 'status' || (!sub && !zukoTargets(z).length)) {
      if (!v) return z.reply(`🗳️ No vote running. Start one with .votekick @user (needs *${need}* votes).`)
      return z.sock.sendMessage(z.jid, { text: `🗳️ Vote to kick ${zukoTag(v.p)}: *${v.voters.size}/${v.need}*\nVote with .votekick yes`, mentions: [zukoMention(v.p)] }, { quoted: z.msg })
    }

    const finish = async () => {
      votes.delete(k)
      try {
        await z.sock.groupParticipantsUpdate(z.jid, [v.p.id], 'remove')
        await z.sock.sendMessage(z.jid, { text: `👢 The group voted — ${zukoTag(v.p)} has been removed.`, mentions: [zukoMention(v.p)] })
      } catch (e) { await z.reply(/forbidden|not-authorized|403/i.test(e?.message || '') ? '🤖 Vote passed, but I need to be a group admin to remove them.' : `❌ Could not remove them: ${e?.message || e}`) }
    }

    if (sub === 'yes') {
      if (!v) return z.reply('No vote is running.')
      if (zukoPIds(v.p).includes(voter)) return z.reply('😅 You can\'t vote on your own removal.')
      if (v.voters.has(voter)) return z.reply('✅ You already voted.')
      v.voters.add(voter)
      if (v.voters.size >= v.need) return finish()
      return z.reply(`🗳️ Vote counted: *${v.voters.size}/${v.need}*`)
    }

    // start a new vote
    if (v) return z.reply('🗳️ A vote is already running. Use .votekick status')
    const target = zukoNumber(zukoTargets(z)[0])
    const p = g.meta.participants.find((x) => zukoPIds(x).includes(target))
    if (!p) return z.reply('⚠️ That person is not in this group.')
    if (zukoIsBot(z, p)) return z.reply('😅 Nice try — I\'m not voting myself out.')
    if (zukoIsAdm(p)) return z.reply('🛡️ Admins can\'t be vote-kicked.')
    if (zukoPIds(p).some((i) => [ns, zukoCfg.owner].includes(i))) return z.reply('👑 The owner can\'t be vote-kicked.')
    if (zukoPIds(p).includes(voter)) return z.reply('😅 You can\'t start a vote on yourself.')
    v = { p, voters: new Set([voter]), need, until: Date.now() + TTL }
    votes.set(k, v)
    if (v.voters.size >= v.need) return finish()
    await z.sock.sendMessage(z.jid, {
      text: zukoBox('🗳️', 'VOTE KICK', [`Remove ${zukoTag(p)}?`, `Votes needed: *${need}*  ·  so far: *1*`, 'Vote with *.votekick yes*', '_Expires in 10 minutes._']),
      mentions: [zukoMention(p)]
    }, { quoted: z.msg })
  }
}
