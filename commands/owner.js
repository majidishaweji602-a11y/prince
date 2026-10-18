// ⟦ZUKO⟧ .owner
import { zukoCfg } from '../config/zuko.config.js'

export default {
  name: 'owner',
  aliases: ['creator'],
  desc: 'Bot owner contact',
  async run(zuko) {
    const num = zuko.session.number
    const vcard = `BEGIN:VCARD\nVERSION:3.0\nFN:${zukoCfg.botName} Owner\nTEL;type=CELL;waid=${num}:+${num}\nEND:VCARD`
    await zuko.sock.sendMessage(zuko.jid, { contacts: { displayName: 'Owner', contacts: [{ vcard }] } }, { quoted: zuko.msg })
  }
}
