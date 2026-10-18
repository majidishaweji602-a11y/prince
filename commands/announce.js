// ⟦ZUKO⟧ .announce <text> — styled announcement that pings everyone (admins only). Reply to an image/video to attach it.
import { zukoGuard, zukoGetMedia, zukoQuoted } from '../lib/zuko.admin.js'
import { zukoMention } from '../lib/zuko.activity.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'announce',
  aliases: ['announcement'],
  desc: 'Post an announcement that tags everyone. Usage: .announce <text> (reply to media to attach it)',
  async run(z) {
    const g = await zukoGuard(z)
    if (!g) return
    if (!z.text) return z.reply('Usage: .announce <your announcement>')
    const text = zukoBox('📢', 'ANNOUNCEMENT', [z.text, '', `— @${zukoNumber(z.sender)}`])
    const mentions = [...g.meta.participants.map(zukoMention), z.sender]
    const q = zukoQuoted(z)
    if (q && Object.keys(q).some((k) => /^(image|video)Message$/.test(k))) {
      const media = await zukoGetMedia(z)
      if (media?.type === 'imageMessage') return z.sock.sendMessage(z.jid, { image: media.buffer, caption: text, mentions })
      if (media?.type === 'videoMessage') return z.sock.sendMessage(z.jid, { video: media.buffer, caption: text, mentions })
    }
    await z.sock.sendMessage(z.jid, { text, mentions })
  }
}
