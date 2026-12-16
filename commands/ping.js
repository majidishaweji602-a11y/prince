// ⟦ZUKO⟧ .ping — PRINCE MINI SYSTEM MONITOR
import fs from 'node:fs'
import os from 'node:os'
import { zukoHub } from '../core/zuko.hub.js'
import { zukoDbPing, zukoUsingDb } from '../core/zuko.auth.js'
import { zukoUptime, zukoBytes } from '../lib/zuko.utils.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoAllStats } from '../lib/zuko.servers.js'

const dot = (ms) => (ms == null ? '⚪' : ms < 300 ? '🟢' : ms < 700 ? '🟡' : ms < 1500 ? '🟠' : '🔴')
const ramState = (percent) => percent >= 90 ? '🔴 HIGH' : percent >= 75 ? '🟡 WATCH' : '🟢 NORMAL'
const deliveryDot = (ms) => (ms == null ? '⚪' : ms < 500 ? '🟢' : ms < 1200 ? '🟡' : ms < 2500 ? '🟠' : '🔴')
const meter = (percent) => {
  const filled = Math.max(0, Math.min(10, Math.round(percent / 10)))
  return '▰'.repeat(filled) + '▱'.repeat(10 - filled)
}
const line = '━━━━━━━━━━━━━━━━━━━━━━'

// Containers report the whole host's RAM; prefer the container's own limit.
function memLimit() {
  for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try {
      const n = Number(fs.readFileSync(f, 'utf8').trim())
      if (Number.isFinite(n) && n > 0 && n < os.totalmem()) return n
    } catch {}
  }
  return os.totalmem()
}

// WhatsApp timestamps arrive as numbers or protobuf Long objects.
function sentAt(ts) {
  const n = typeof ts === 'object' && ts ? (ts.toNumber?.() ?? Number(ts)) : Number(ts)
  return Number.isFinite(n) && n > 0 ? n * 1000 : null
}

export default {
  name: 'ping',
  aliases: ['p'],
  desc: 'Bot speed and server status',
  async run(zuko) {
    const sent = sentAt(zuko.msg.messageTimestamp)
    const age = sent ? Date.now() - sent : null
    const validAge = age !== null && age >= 0 && age < 60_000 ? age : null
    const delivery = validAge !== null ? `${validAge} ms` : '—'

    const t0 = Date.now()
    let ms = null
    try {
      await zuko.sock.sendMessage(zuko.jid, { react: { text: '🏓', key: zuko.msg.key } })
      ms = Date.now() - t0
    } catch { /* Keep diagnostics available if the reaction fails. */ }

    const [db, all] = await Promise.all([
      zukoUsingDb ? zukoDbPing().then((value) => `${value} ms`).catch(() => 'DOWN') : Promise.resolve(null),
      zukoAllStats().catch(() => null)
    ])

    const linked = [...zukoHub.sessions.values()].filter((s) => s.opened).length
    const commands = new Set([...zukoHub.commands.values()].map((c) => c.name)).size
    const ramUsed = process.memoryUsage().rss
    const ramMax = memLimit()
    const ramPercent = ramMax > 0 ? Math.round(ramUsed / ramMax * 100) : 0
    const ramLabel = `${zukoBytes(ramUsed)} / ${zukoBytes(ramMax)}`

    const text = [
      '╭━━━━━━━━━━━━━━━━━━━━━━━━╮',
      '┃   🏓 *PRINCE MINI • PONG*',
      '┃   _LIVE SYSTEM DIAGNOSTICS_',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '┌─ ⚡ *PERFORMANCE*',
      `│ WhatsApp       *${ms == null ? 'N/A' : ms + ' ms'}*  ${dot(ms)}`,
      `│ Message delay *${delivery}*  ${deliveryDot(validAge)}`,
      ...(db !== null ? [`│ Database       *${db}*  ${db === 'DOWN' ? '🔴' : Number.parseInt(db, 10) < 200 ? '🟢' : '🟡'}`] : []),
      '└────────────────────────',
      '',
      '┌─ 🖥️ *SERVER HEALTH*',
      `│ Memory  *${ramPercent}%*  ${ramState(ramPercent)}`,
      `│ ${meter(ramPercent)}`,
      `│ ${ramLabel}`,
      `│ Uptime  *${zukoUptime(process.uptime())}*`,
      `│ Runtime *Node ${process.version}*`,
      '└────────────────────────',
      '',
      '┌─ 🌐 *BOT NETWORK*',
      ...(all
        ? [`│ Users          *${all.total}*`, `│ Online         *${all.online}*`, `│ Public servers *${all.reachable}/${all.count}*`]
        : [`│ Linked here    *${linked}*`]),
      '└────────────────────────',
      '',
      `✦ *${linked}* linked on this server  •  *${commands}* commands`,
      line,
      '_PRINCE MINI  |  POWERED FOR PERFORMANCE_'
    ].join('\n')

    // Send the diagnostic card as a real image message first. The classic
    // quick-reply button builder does not attach its `image` option.
    let imageSent = false
    try {
      if (zukoCfg.menuImage && fs.existsSync(zukoCfg.menuImage)) {
        await zuko.sock.sendMessage(zuko.jid, {
          image: fs.readFileSync(zukoCfg.menuImage),
          caption: text
        }, { quoted: zuko.msg })
        imageSent = true
      }
    } catch (e) {
      console.warn('[ping] image card failed:', e?.message || e)
    }

    // Keep the reply available even when the image asset is missing or fails.
    if (!imageSent) {
      try {
        await zuko.buttons({ text, buttons: [{ id: `${zuko.prefix || '.'}menu`, text: '🔙 BACK TO MENU' }] })
        return
      } catch (e) {
        console.warn('[ping] button card failed:', e?.message || e)
        await zuko.reply(text)
        return
      }
    }

    try {
      await zuko.buttons({
        text: '⚡ *PRINCE MINI*\nSystem report generated successfully.',
        buttons: [{ id: `${zuko.prefix || '.'}menu`, text: '🔙 BACK TO MENU' }]
      })
    } catch (e) {
      console.warn('[ping] back button failed:', e?.message || e)
      await zuko.reply(`🔙 Open menu with ${zuko.prefix || '.'}menu`)
    }
  }
}
