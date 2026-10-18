// ⟦ZUKO⟧ .sudo add @user | .sudo del @user | .sudo list — trusted users who can use owner commands
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoTargets } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoFont, ZUKO_BRAND } from '../lib/zuko.frame.js'

// every number a person is known by (phone + LID) so matching works in groups and DMs
async function aliasesOf(z, jid) {
  const num = zukoNumber(jid)
  const out = new Set([num])
  if (z.isGroup) {
    try {
      const meta = await z.sock.groupMetadata(z.jid)
      const p = meta.participants.find((x) => [x.id, x.phoneNumber, x.lid].filter(Boolean).map(zukoNumber).includes(num))
      if (p) [p.id, p.phoneNumber, p.lid].filter(Boolean).forEach((i) => out.add(zukoNumber(i)))
    } catch {}
  }
  return [...out]
}

export default {
  name: 'sudo',
  aliases: ['addsudo', 'sudolist'],
  owner: true,
  desc: 'Manage sudo users. Usage: .sudo add @user | .sudo del @user | .sudo list',
  async run(z) {
    // only the real owner manages sudo — a sudo user can't promote others or remove the owner
    if (!z.isRealOwner) return z.reply('⛔ Only the bot owner can manage sudo users.')

    const ns = z.session.number
    const list = zukoGet(ns, 'sudo', [])
    let sub = (z.args[0] || '').toLowerCase()
    const typed = z.args.find((a) => a.replace(/\D/g, '').length > 6)?.replace(/\D/g, '')
    const target = zukoTargets(z)[0]

    if (!sub || sub === 'list') {
      if (!list.length) return z.reply(`👑 ${zukoFont('No sudo users yet')}.\n\nUsage:\n${z.prefix}sudo add @user\n${z.prefix}sudo del @user`)
      const shown = [...new Set(list.filter((n) => n.length < 15))]
      return z.reply(`👑 *${zukoFont('SUDO USERS')}*\n\n${(shown.length ? shown : list).map((n) => `• +${n}`).join('\n')}\n\n   ${ZUKO_BRAND}`)
    }
    if (!['add', 'del', 'remove', 'rm'].includes(sub)) sub = 'add' // ".sudo @user" = add

    if (!target && !typed) return z.reply(`Usage: ${z.prefix}sudo add @user (or reply, or a number)\n${z.prefix}sudo del @user\n${z.prefix}sudo list`)
    const ids = await aliasesOf(z, target || `${typed}@s.whatsapp.net`)
    if (typed && target) ids.push(typed)

    if (ids.some((i) => [ns, zukoCfg.owner].includes(i))) return z.reply('😅 The owner already has full access.')

    if (sub === 'add') {
      if (ids.every((i) => list.includes(i))) return z.reply('👑 Already a sudo user.')
      zukoSet(ns, 'sudo', [...new Set([...list, ...ids])])
      const phone = ids.find((i) => i.length < 15) || ids[0]
      return z.sock.sendMessage(z.jid, {
        text: `👑 *${zukoFont('SUDO GRANTED')}*\n\n@${phone} ${zukoFont('can now use owner commands')}.\n\n   ${ZUKO_BRAND}`,
        mentions: [`${phone}@s.whatsapp.net`]
      }, { quoted: z.msg })
    }

    if (!ids.some((i) => list.includes(i))) return z.reply('🤷 That person is not a sudo user.')
    zukoSet(ns, 'sudo', list.filter((n) => !ids.includes(n)))
    const phone = ids.find((i) => i.length < 15) || ids[0]
    await z.sock.sendMessage(z.jid, {
      text: `🔻 *${zukoFont('SUDO REMOVED')}*\n\n@${phone} ${zukoFont('no longer has owner access')}.`,
      mentions: [`${phone}@s.whatsapp.net`]
    }, { quoted: z.msg })
  }
}
