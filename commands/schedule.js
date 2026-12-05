// ⟦ZUKO⟧ .schedule 30m message — persistent scheduled WhatsApp messages
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoHub } from '../core/zuko.hub.js'

const MAX_TASKS = 30
const TICK_MS = 5000
const DURATION = /^(\d+)(m|h|d)$/i

function parseWhen(value) {
  const m = String(value || '').match(DURATION)
  if (m) {
    const n = Number(m[1])
    const unit = m[2].toLowerCase()
    const ms = n * ({ m: 60000, h: 3600000, d: 86400000 }[unit])
    if (ms < 60000 || ms > 30 * 86400000) return null
    return Date.now() + ms
  }
  const d = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/)
  if (!d) return null
  const nums = d.slice(1).map(Number)
  const [y, mo, day, hh, mm] = nums
  if (mo < 1 || mo > 12 || day < 1 || day > 31 || hh > 23 || mm > 59) return null
  const at = Date.UTC(y, mo - 1, day, hh - 3, mm)
  const check = new Date(at + 3 * 3600000)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== day) return null
  return at > Date.now() ? at : null
}

async function deliverDue() {
  for (const [number, session] of zukoHub.sessions) {
    if (!session?.opened || !session.sock) continue
    const tasks = zukoGet(number, 'scheduledMessages', [])
    if (!tasks.length) continue
    const due = tasks.filter(t => t.at <= Date.now())
    if (!due.length) continue
    zukoSet(number, 'scheduledMessages', tasks.filter(t => t.at > Date.now()))
    for (const task of due) {
      try {
        await session.sock.sendMessage(task.jid, { text: '⏰ *Scheduled message*\n\n' + task.text })
      } catch (e) { console.error('[schedule] delivery failed:', e?.message || e) }
    }
  }
}

if (!globalThis.__zukoScheduleTimer) {
  globalThis.__zukoScheduleTimer = setInterval(() => deliverDue().catch(e => console.error('[schedule]', e)), TICK_MS)
  globalThis.__zukoScheduleTimer.unref?.()
}

export default {
  name: 'schedule',
  aliases: ['schedulemsg', 'sched'],
  category: 'tools',
  desc: 'Schedule a WhatsApp message. .schedule 30m Hello; .schedule list; .schedule cancel 1',
  async run(z) {
    const number = z.session.number
    const sub = String(z.args[0] || '').toLowerCase()
    const tasks = zukoGet(number, 'scheduledMessages', [])
    if (sub === 'list') {
      if (!tasks.length) return z.reply('📭 No scheduled messages.')
      return z.reply('🗓️ *Scheduled messages*\n\n' + tasks.map((t, i) => {
        const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Dar_es_Salaam', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(t.at))
        return (i + 1) + '. ' + when + '\n   ' + t.text.slice(0, 100)
      }).join('\n\n'))
    }
    if (sub === 'cancel') {
      const i = Number(z.args[1]) - 1
      if (!Number.isInteger(i) || i < 0 || !tasks[i]) return z.reply('Usage: .schedule cancel 1')
      zukoSet(number, 'scheduledMessages', tasks.filter((_, k) => k !== i))
      return z.reply('🗑️ Scheduled message cancelled.')
    }
    const dateAndTime = /^\\d{4}-\\d{2}-\\d{2}$/.test(z.args[0] || '') && /^\\d{2}:\\d{2}$/.test(z.args[1] || '')
    const at = parseWhen(dateAndTime ? z.args[0] + ' ' + z.args[1] : z.args[0])
    const text = z.args.slice(dateAndTime ? 2 : 1).join(' ').trim()
    if (!at || !text) return z.reply(
      '🗓️ *Schedule a message*\n\n' +
      '• .schedule 30m Habari za jioni\n' +
      '• .schedule 2h Meeting inaanza\n' +
      '• .schedule 2026-12-06 08:30 Habari za asubuhi\n' +
      '• .schedule list\n• .schedule cancel 1\n\n' +
      'Tarehe hutumia saa za Tanzania (EAT). Muda: dakika 1 hadi siku 30.'
    )
    if (tasks.length >= MAX_TASKS) return z.reply('❌ Limit is 30 scheduled messages per linked account.')
    const id = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8)
    const next = [...tasks, { id, at, jid: z.jid, text: text.slice(0, 3000) }].sort((a, b) => a.at - b.at)
    zukoSet(number, 'scheduledMessages', next)
    const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Dar_es_Salaam', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at))
    return z.reply('✅ Message scheduled for *' + when + '* (Tanzania time).\nUse .schedule list to view or .schedule cancel 1 to cancel.')
  }
}
