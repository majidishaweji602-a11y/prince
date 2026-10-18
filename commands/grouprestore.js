// ⟦ZUKO⟧ .grouprestore — restore the last .groupbackup of this group (admins; bot must be admin)
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGuard } from '../lib/zuko.admin.js'
import { zukoFmt, zukoTz } from '../lib/zuko.activity.js'
import { zukoBox } from '../lib/zuko.frame.js'

export default {
  name: 'grouprestore',
  desc: 'Restore the last group backup (name, description, locks, bot settings)',
  async run(z) {
    const g = await zukoGuard(z)
    if (!g) return
    const ns = z.session.number
    const b = zukoGet(ns, `gbackup:${z.jid}`, null)
    if (!b) return z.reply('💾 No backup found. Create one with .groupbackup')
    const done = []
    const failed = []
    const attempt = async (label, fn) => { try { await fn(); done.push(label) } catch { failed.push(label) } }
    if (b.subject && b.subject !== g.meta.subject) await attempt('name', () => z.sock.groupUpdateSubject(z.jid, b.subject))
    if ((b.desc || '') !== (g.meta.desc || '')) await attempt('description', () => z.sock.groupUpdateDescription(z.jid, b.desc || undefined))
    if (b.announce !== !!g.meta.announce) await attempt('chat lock', () => z.sock.groupSettingUpdate(z.jid, b.announce ? 'announcement' : 'not_announcement'))
    if (b.restrict !== !!g.meta.restrict) await attempt('info lock', () => z.sock.groupSettingUpdate(z.jid, b.restrict ? 'locked' : 'unlocked'))
    for (const [k, v] of Object.entries(b.data || {})) zukoSet(ns, k, v)
    done.push(`${Object.keys(b.data || {}).length} bot settings`)
    await z.reply(zukoBox('♻️', 'GROUP RESTORED', [
      `From backup of ${zukoFmt(b.at, zukoTz(ns, z.jid))}`,
      `✅ ${done.join(', ')}`,
      ...(failed.length ? [`❌ Failed: ${failed.join(', ')}`] : [])
    ]))
  }
}
