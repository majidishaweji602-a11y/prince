// ⟦ZUKO⟧ .timezonegroup [Area/City] — timezone used for events, birthdays and activity days
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGroup } from '../lib/zuko.admin.js'
import { zukoFmt, zukoTz } from '../lib/zuko.activity.js'

export default {
  name: 'timezonegroup',
  aliases: ['grouptz'],
  desc: 'Show or set the group timezone. Usage: .timezonegroup [Africa/Lagos]',
  async run(z) {
    if (!z.isGroup) return z.reply('👥 Groups only.')
    const ns = z.session.number
    if (!z.text) {
      const tz = zukoTz(ns, z.jid)
      return z.reply(`🕒 Group timezone: *${tz}*\nLocal time now: ${zukoFmt(Date.now(), tz)}\n\nAdmins: .timezonegroup Africa/Lagos`)
    }
    const g = await zukoGroup(z)
    if (!g.senderAdmin) return z.reply('⛔ Group admins only.')
    const want = z.args[0]
    const real = Intl.supportedValuesOf('timeZone').find((t) => t.toLowerCase() === want.toLowerCase())
    if (!real) return z.reply('❌ Unknown timezone. Use the Area/City form, e.g. Africa/Lagos, Europe/London, America/New_York.')
    zukoSet(ns, `tz:${z.jid}`, real)
    await z.reply(`✅ Group timezone set to *${real}*\nLocal time now: ${zukoFmt(Date.now(), real)}`)
  }
}
