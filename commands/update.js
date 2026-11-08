// ⟦ZUKO⟧ .update — keep every linked account on the newest code
import { zukoCfg } from '../config/zuko.config.js'
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import {
  zukoVersion, zukoUpdateConfigured, zukoUpdateAuto, zukoCheckUpdate, zukoApplyUpdate, zukoRestartSoon
} from '../lib/zuko.updater.js'

export default {
  name: 'update',
  aliases: ['upgrade', 'sasisha'],
  owner: true,
  desc: 'Update the bot for all linked users',
  async run(z) {
    const p = z.prefix
    const sub = (z.args[0] || '').toLowerCase()
    const val = (z.args[1] || '').toLowerCase()
    const main = z.session.number === zukoCfg.owner

    if (sub === 'notice') {
      if (!['on', 'off'].includes(val)) return z.reply(`Usage: ${p}update notice on|off`)
      zukoSet(z.session.number, 'update:notice', val === 'on')
      return z.reply(`🔔 Update notices: *${val.toUpperCase()}*`)
    }

    if (!main) return z.reply('⛔ Only the main owner (OWNER_NUMBER) can update the shared server. Updates reach your bot automatically.')

    if (sub === 'auto') {
      if (!['on', 'off'].includes(val)) return z.reply(`Usage: ${p}update auto on|off`)
      zukoSet(zukoCfg.owner, 'update:auto', val === 'on')
      return z.reply(`♻️ Auto-update: *${val.toUpperCase()}*${zukoUpdateConfigured() ? '' : '\n⚠️ UPDATE_REPO is not set yet.'}`)
    }

    if (sub === 'now' || sub === 'apply') {
      await z.reply('⏳ Inapakua update kutoka GitHub…')
      try {
        const r = await zukoCheckUpdate()
        if (r.status === 'latest') return z.reply(`✅ Tayari uko kwenye toleo jipya (v${zukoVersion()}, ${r.sha.slice(0, 7)}).`)
        const u = await zukoApplyUpdate()
        if (u.heroku) return z.reply(`🚀 Heroku build imeanza (${u.sha.slice(0, 7)}).\nBot itajisasisha na kuanza upya yenyewe ndani ya dakika 1–3; watumiaji wote wataunganishwa tena wenyewe.`)
        await z.reply(`✅ Update imewekwa (${u.files} faili${u.installed ? ', packages mpya zimewekwa' : ''}) → ${u.sha.slice(0, 7)}\n♻️ Naanza upya… watumiaji wote wataunganishwa tena wenyewe.`)
        zukoRestartSoon()
      } catch (e) { await z.reply(`❌ Update imeshindwa: ${e.message}`) }
      return
    }

    let line = 'unknown'
    if (zukoUpdateConfigured()) {
      try { const r = await zukoCheckUpdate(); line = { baseline: 'baseline saved (no update yet)', latest: 'up to date', available: 'NEW UPDATE available' }[r.status] } catch (e) { line = e.message }
    } else line = 'UPDATE_REPO not set'
    await z.reply(
      `🔄 *Update*\nVersion: *v${zukoVersion()}*\nStatus: ${line}\nAuto-update: *${zukoUpdateAuto() ? 'ON' : 'OFF'}*\n` +
      `Notices (this account): *${zukoGet(z.session.number, 'update:notice', true) ? 'ON' : 'OFF'}*\n\n` +
      `${p}update now — update + restart\n${p}update auto on|off\n${p}update notice on|off`
    )
  }
                                                             }
