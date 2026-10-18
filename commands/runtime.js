// ⟦ZUKO⟧ .runtime
import os from 'node:os'
import { zukoHub } from '../core/zuko.hub.js'
import { zukoUptime, zukoBytes } from '../lib/zuko.utils.js'

export default {
  name: 'runtime',
  aliases: ['uptime', 'rt'],
  desc: 'How long the bot has been running',
  async run(zuko) {
    const up = zukoUptime(process.uptime())
    const mine = zukoHub.sessions.get(zuko.session.number)
    const link = mine?.openedAt ? zukoUptime((Date.now() - mine.openedAt) / 1000) : '—'
    const linked = [...zukoHub.sessions.values()].filter((s) => s.opened).length

    await zuko.buttons({
      text:
        `⏱️ *Runtime*\n\n` +
        `🟢 Bot uptime: *${up}*\n` +
        `🔗 This link: *${link}*\n` +
        `👥 Linked accounts: *${linked}*\n` +
        `💾 RAM: *${zukoBytes(process.memoryUsage().rss)}* / ${zukoBytes(os.totalmem())}\n` +
        `🧩 Node: *${process.version}*`,
      buttons: [
        { id: '.runtime', text: '🔄 Refresh' },
        { id: '.ping', text: '🏓 Ping' }
      ]
    })
  }
}
