// ⟦ZUKO⟧ .channel — official WhatsApp channel (target of the menu's "View Channel" button)
import { zukoCfg } from '../config/zuko.config.js'
import { zukoFont, ZUKO_BRAND } from '../lib/zuko.frame.js'
import { zukoSendUrlButton } from '../core/zuko.buttons.js'

export default {
  name: 'channel',
  aliases: ['support', 'updates'],
  desc: 'Open the official WhatsApp channel',
  async run(zuko) {
    const body =
      `📢 *${zukoFont('OFFICIAL CHANNEL')}*\n\n` +
      `${zukoFont('Follow for updates, drops & news')}\n\n` +
      `   ${ZUKO_BRAND}`

    // 1) real "tap to open" button  2) fallback: plain link (WhatsApp shows a channel preview)
    const sent = await zukoSendUrlButton(zuko, { text: body, label: '📢 Follow Channel', url: zukoCfg.channelUrl })
    if (!sent) {
      await zuko.sock.sendMessage(zuko.jid, { text: `${body}\n\n${zukoCfg.channelUrl}` }, { quoted: zuko.msg })
    }
  }
}
