// ⟦ZUKO⟧ .unjail @user | .unjail all — release members from jail
import { zukoGuard, zukoTargets } from '../lib/zuko.admin.js'
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoFont, ZUKO_BRAND } from '../lib/zuko.frame.js'

export default {
  name: 'unjail',
  aliases: ['release', 'free'],
  desc: 'Release a jailed member. Usage: .unjail @user | .unjail all',
  async run(z) {
    const g = await zukoGuard(z)
    if (!g) return
    const key = `jail:${z.jid}`
    const list = zukoGet(z.session.number, key, [])
    if (!list.length) return z.reply('🚔 Nobody is in jail.')

    if (z.args[0]?.toLowerCase() === 'all') {
      zukoSet(z.session.number, key, [])
      return z.reply(`🔓 ${zukoFont('Jailbreak! Everyone has been released')} (${list.length}).\n\n   ${ZUKO_BRAND}`)
    }

    const targets = zukoTargets(z)
    if (!targets.length) return z.reply(`Usage: ${z.prefix}unjail @user  (or reply to them)  |  ${z.prefix}unjail all`)
    const num = zukoNumber(targets[0])
    // match by any known id; also try the group roster so LID/phone forms both work
    const p = g.meta.participants.find((x) => [x.id, x.phoneNumber, x.lid].filter(Boolean).map(zukoNumber).includes(num))
    const known = new Set([num, ...(p ? [p.id, p.phoneNumber, p.lid].filter(Boolean).map(zukoNumber) : [])])
    const entry = list.find((j) => j.ids.some((i) => known.has(i)))
    if (!entry) return z.reply('🤷 That member is not in jail.')

    zukoSet(z.session.number, key, list.filter((j) => j !== entry))
    const mention = `${entry.ids.find((i) => i.length < 15) || entry.ids[0]}@s.whatsapp.net`
    await z.sock.sendMessage(z.jid, {
      text:
        `🔓 *${zukoFont('RELEASED')}*\n\n` +
        `@${mention.split('@')[0]} ${zukoFont('is free to talk again. Behave this time')}! 🕊️\n\n   ${ZUKO_BRAND}`,
      mentions: [mention]
    }, { quoted: z.msg })
  }
}
