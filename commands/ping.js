// ⟦ZUKO⟧ .ping
import fs from 'node:fs'
import os from 'node:os'
import { zukoHub } from '../core/zuko.hub.js'
import { zukoDbPing, zukoUsingDb } from '../core/zuko.auth.js'
import { zukoUptime, zukoBytes } from '../lib/zuko.utils.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoAllStats } from '../lib/zuko.servers.js'

const dot = (ms) => (ms < 300 ? '🟢' : ms < 700 ? '🟡' : ms < 1500 ? '🟠' : '🔴')

// Real WhatsApp logo — hosted URL, works with the new readThumb resolver
const WHATSAPP_THUMB = 'https://upload.wikimedia.org/wikipedia/commons/6/6b/WhatsApp.svg'

// Containers (Railway) report the whole host's RAM; prefer the container's own limit.
function memLimit() {
  for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try {
      const n = Number(fs.readFileSync(f, 'utf8').trim())
      if (Number.isFinite(n) && n > 0 && n < os.totalmem()) return n
    } catch {}
  }
  return os.totalmem()
}

// WhatsApp timestamps arrive as numbers or protobuf Long objects
function sentAt(ts) {
  const n = typeof ts === 'object' && ts ? (ts.toNumber?.() ?? Number(ts)) : Number(ts)
  return Number.isFinite(n) && n > 0 ? n * 1000 : null
}

export default {
  name: 'ping',
  aliases: ['p'],
  desc: 'Bot speed and server status',
  async run(zuko) {
    // how long the incoming command took to reach the bot
    const sent = sentAt(zuko.msg.messageTimestamp)
    const age = sent ? Date.now() - sent : null
    const delivery = age !== null && age >= 0 && age < 60_000 ? `${age} ms` : '—'

    // time a real round trip to WhatsApp with a silent reaction
    const t0 = Date.now()
    await zuko.sock.sendMessage(zuko.jid, { react: { text: '🏓', key: zuko.msg.key } })
    const ms = Date.now() - t0

    // Database and server totals are independent; fetch them together.
    const [db, all] = await Promise.all([
      zukoUsingDb ? zukoDbPing().then((ms) => `${ms} ms`).catch(() => '❌ down') : Promise.resolve(null),
      zukoAllStats().catch(() => null)
    ])

    const linked = [...zukoHub.sessions.values()].filter((s) => s.opened).length
    const commands = new Set([...zukoHub.commands.values()].map((c) => c.name)).size

    const text = [
      '╭━━━━━━━━━━━━━━━━━━━━╮',
      '┃  🏓 𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸  •  PONG*',
      '╰━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '╭──❖ ⚡ *SPEED*',
      `│ ◈ Latency  » *${ms} ms* ${dot(ms)}`,
      `│ ◈ Delivery » *${delivery}*`,
      ...(db ? [`│ ◈ Database » *${db}*`] : []),
      '╰───────────────❖',
      '',
      '╭──❖ 🖥️ *SERVER*',
      `│ ◈ Uptime » *${zukoUptime(process.uptime())}*`,
      `│ ◈ RAM    » *${zukoBytes(process.memoryUsage().rss)}* / ${zukoBytes(memLimit())}`,
      `│ ◈ Node   » *${process.version}*`,
      '╰───────────────❖',
      '',
      '╭──❖ 👥 *PEOPLE CONNECTED*',
      ...(all
        ? [`│ ◈ Total  » *${all.total}* people`, `│ ◈ Online » *${all.online}* now`, `│ ◈ Servers » *${all.reachable}/${all.count}*`]
        : [`│ ◈ This server » *${linked}* online`]),
      '╰───────────────❖',
      '',
      `✦ *${linked}* accounts here  ✦  *${commands}* commands`
    ].join('\n')

    await zuko.buttons({
      image: WHATSAPP_THUMB,
      header: {
        title: 'WhatsApp',
        subtitle: 'Ping · Pong',
        thumb: WHATSAPP_THUMB
      },
      text,
      buttons: [{ url: zukoCfg.channelUrl, text: '📢 VIEW CHANNEL' }]
    })
  }
}
