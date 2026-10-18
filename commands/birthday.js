// ⟦ZUKO⟧ .birthday set DD/MM | remove | today | month | list
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGroup, zukoTargets } from '../lib/zuko.admin.js'
import { zukoNumber } from '../lib/zuko.utils.js'
import { zukoTz, zukoDay } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const tag = (b) => `@${zukoNumber(b.jid)}`

function parseDM(s = '') {
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})$/)
  if (!m) return null
  const d = +m[1], mo = +m[2]
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(2024, mo, 0)).getUTCDate()) return null
  return { d, m: mo }
}

export default {
  name: 'birthday',
  aliases: ['bday', 'birthdayboard'],
  desc: 'Group birthdays. Usage: .birthday set 14/02 | remove | today | month | list',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const ns = z.session.number
    const key = `bday:${z.jid}`
    const data = zukoGet(ns, key, {})
    const sub = (z.args[0] || 'list').toLowerCase()
    const tz = zukoTz(ns, z.jid)
    const [Y, M, D] = zukoDay(Date.now(), tz).split('-').map(Number)
    const todayUTC = Date.UTC(Y, M - 1, D)
    const until = (b) => {
      let t = Date.UTC(Y, b.m - 1, b.d)
      if (t < todayUTC) t = Date.UTC(Y + 1, b.m - 1, b.d)
      return Math.round((t - todayUTC) / 86400000)
    }
    const show = (title, rows) => z.sock.sendMessage(z.jid, { text: zukoBox('🎂', title, rows), mentions: rows.length ? Object.values(data).map((b) => b.jid) : [] }, { quoted: z.msg })

    if (sub === 'set' || sub === 'remove') {
      const target = zukoTargets(z)[0]
      let who = z.sender
      if (target && zukoNumber(target) !== zukoNumber(z.sender)) {
        const g = await zukoGroup(z)
        if (!g.senderAdmin) return z.reply('⛔ Only admins can set or remove someone else\'s birthday.')
        who = target
      }
      const id = zukoNumber(who)
      if (sub === 'remove') {
        if (!data[id]) return z.reply('🤷 No birthday saved for that person.')
        delete data[id]
        zukoSet(ns, key, data)
        return z.reply('🗑️ Birthday removed.')
      }
      const dm = parseDM(z.args.find((a) => /^\d/.test(a)))
      if (!dm) return z.reply('Usage: .birthday set 14/02  (day/month)')
      data[id] = { jid: who, ...dm }
      zukoSet(ns, key, data)
      return z.sock.sendMessage(z.jid, { text: `🎂 Saved: @${id} — *${dm.d} ${MONTHS[dm.m - 1]}*`, mentions: [who] }, { quoted: z.msg })
    }

    const all = Object.values(data)
    if (!all.length) return z.reply('🎂 No birthdays saved. Members can use .birthday set 14/02')
    if (sub === 'today') {
      const rows = all.filter((b) => b.d === D && b.m === M).map((b) => `🎉 ${tag(b)} — happy birthday!`)
      return rows.length ? show('BIRTHDAY TODAY', rows) : z.reply('🎂 No birthdays today.')
    }
    if (sub === 'month') {
      const rows = all.filter((b) => b.m === M).sort((a, b) => a.d - b.d).map((b) => `${String(b.d).padStart(2, '0')} ${MONTHS[b.m - 1]} — ${tag(b)}`)
      return rows.length ? show(`${MONTHS[M - 1].toUpperCase()} BIRTHDAYS`, rows) : z.reply('🎂 No birthdays this month.')
    }
    const rows = all.map((b) => ({ b, n: until(b) })).sort((x, y) => x.n - y.n).slice(0, 8)
      .map(({ b, n }) => `${tag(b)} — ${b.d} ${MONTHS[b.m - 1]} ${n === 0 ? '(today! 🎉)' : `(in ${n}d)`}`)
    show('UPCOMING BIRTHDAYS', rows)
  }
}
