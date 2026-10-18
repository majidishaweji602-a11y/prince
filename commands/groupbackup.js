// ⟦ZUKO⟧ .groupbackup — save this group's name, description, settings and bot data (admins)
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGuard } from '../lib/zuko.admin.js'
import { zukoFmt, zukoTz } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export const ZUKO_BACKUP_KEYS = (gid) => ['welcome', 'goodbye', 'notice', 'faq', 'anotes', 'events', 'bday', 'tz', 'slow', 'only', 'vk'].map((k) => `${k}:${gid}`)

export default {
  name: 'groupbackup',
  desc: 'Save the group name, description, lock settings and bot data. Restore with .grouprestore',
  async run(z) {
    const g = await zukoGuard(z)
    if (!g) return
    const ns = z.session.number
    const data = {}
    for (const k of ZUKO_BACKUP_KEYS(z.jid)) { const v = zukoGet(ns, k, undefined); if (v !== undefined && v !== null) data[k] = v }
    zukoSet(ns, `gbackup:${z.jid}`, {
      at: Date.now(),
      subject: g.meta.subject,
      desc: g.meta.desc || '',
      announce: !!g.meta.announce,
      restrict: !!g.meta.restrict,
      data
    })
    await z.reply(zukoBox('💾', 'GROUP BACKUP SAVED', [
      `*${g.meta.subject}*`,
      `📦 ${Object.keys(data).length} bot setting${Object.keys(data).length === 1 ? '' : 's'} + name, description, locks`,
      `🕒 ${zukoFmt(Date.now(), zukoTz(ns, z.jid))}`,
      '_Restore any time with .grouprestore_'
    ]))
  }
}
