import { zukoCfg } from '../config/zuko.config.js'
import { zukoUptime } from '../lib/zuko.utils.js'

export default {
  name: 'alive',
  desc: 'Check that the bot is online',
  async run(z) {
    await z.buttons({
      text: `✅ *${zukoCfg.botName} is alive*\n\n⏱️ Uptime: *${zukoUptime(process.uptime())}*\n🔧 Mode: *${z.mode}*\n🔣 Prefix: *${z.prefix || 'none'}*`,
      buttons: [{ id: `${z.prefix}menu`, text: '📜 Menu' }, { id: `${z.prefix}ping`, text: '🏓 Ping' }]
    })
  }
}
