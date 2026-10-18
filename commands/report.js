// ⟦ZUKO⟧ .report [reason] — reply to a message to alert the group admins
import { zukoCtx } from '../lib/zuko.admin.js'
import { zukoIsAdm, zukoMention, zukoQuotedText } from '../lib/zuko.activity.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'report',
  desc: 'Report a message to the admins. Reply to it with .report [reason]',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const c = zukoCtx(z)
    if (!c?.stanzaId) return z.reply('↩️ Reply to the message you want to report.')
    const meta = await z.sock.groupMetadata(z.jid)
    const admins = meta.participants.filter(zukoIsAdm)
    const snippet = zukoQuotedText(z).slice(0, 150)
    const quoted = { key: { remoteJid: z.jid, fromMe: false, id: c.stanzaId, participant: c.participant }, message: c.quotedMessage }
    const lines = [
      `📣 Reported by @${zukoNumber(z.sender)}`,
      ...(c.participant ? [`👤 Against: @${zukoNumber(c.participant)}`] : []),
      `📝 Reason: ${z.text || 'No reason given'}`,
      ...(snippet ? [`💬 "${snippet}"`] : []),
      '', admins.map((p) => `@${zukoNumber(zukoMention(p))}`).join(' ')
    ]
    await z.sock.sendMessage(z.jid, { text: zukoBox('🚨', 'REPORT', lines), mentions: [z.sender, ...(c.participant ? [c.participant] : []), ...admins.map(zukoMention)] }, { quoted })
    await z.react('✅')
  }
}
