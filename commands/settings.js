// ⟦ZUKO⟧ .settings — control panel for this linked account (PRINCE MINI · SYSTEM SETTINGS)
import { zukoGet } from '../lib/zuko.store.js'
import { DEFAULT_ON as CHATBOT_ON } from '../lib/zuko.chatbot.js'
import { zukoHub } from '../core/zuko.hub.js'

// `.status like|view|react|save [on|off]` → the matching status command
const STATUS_SUB = {
  like: 'autolikestatus', view: 'autoviewstatus', seen: 'autoviewstatus',
  react: 'autostatusreact', save: 'savestatus'
}

// [key, default] — grouped like the control-panel design
const SECTIONS = [
  { title: '🛡️ SECURITY SYSTEM', items: [
    ['antilink', false], ['antisticker', false], ['antibot', false], ['antigroupstatus', false], ['antitag', false],
    ['antimention', false], ['antigroupmention', false], ['antibadword', false], ['antipromote', false],
    ['antidemote', false], ['antidelete', false], ['antiedit', false], ['anticall', false]
  ] },
  { title: '🤖 AUTOMATION SYSTEM', items: [
    ['autoreact', false], ['autoread', false], ['autotyping', false], ['autorecording', false], ['alwaysonline', false], ['autobio', true]
  ] },
  { title: '📸 STATUS & MEDIA', items: [
    ['savestatus', false], ['autoviewstatus', false], ['autolikestatus', false], ['autostatusreact', false], ['viewonce', true]
  ] },
  { title: '💬 CHAT CONTROL', items: [['chatbot', CHATBOT_ON]] } // PUBLIC MODE is appended below
]

const pad2 = (n) => String(n).padStart(2, '0')
const LINE = '━━━━━━━━━━━━━━━━━━'

// Convert any stored value into a correct true/false
const toBool = (v, def = false) => {
  if (v === undefined || v === null) return def
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v !== 0
  if (typeof v === 'object') return def
  const s = String(v).trim().toLowerCase()
  if (['on', 'true', '1', 'yes', 'enable', 'enabled'].includes(s)) return true
  if (['off', 'false', '0', 'no', 'disable', 'disabled', ''].includes(s)) return false
  return def
}

export default {
  name: 'settings',
  aliases: ['config', 'status'],
  owner: true,
  desc: 'Show all settings for this account',
  async run(z) {
    const target = STATUS_SUB[(z.args[0] || '').toLowerCase()]
    if (z.command === 'status' && target && zukoHub.commands.get(target)) {
      return zukoHub.commands.get(target).run({ ...z, args: z.args.slice(1), text: z.args.slice(1).join(' ') })
    }
    const ns = z.session.number
    const p = zukoGet(ns, 'prefix', undefined)
    const prefix = p === '' ? 'none' : p || '. ! # /'
    const isPublic = z.mode !== 'private'

    const row = (label, on) => `${on ? '🟢' : '🔴'} ${label.toUpperCase()} — *${on ? 'ON' : 'OFF'}*`
    let active = 0
    let total = 0
    const blocks = SECTIONS.map((sec, i) => {
      const rows = sec.items.map(([k, d]) => {
        const on = toBool(zukoGet(ns, k, d), d)
        total++; if (on) active++
        return row(k, on)
      })
      if (i === SECTIONS.length - 1) { // chat control also carries the bot mode
        total++; if (isPublic) active++
        rows.push(row('public mode', isPublic))
      }
      return `*${pad2(i + 1)} — ${sec.title}*\n${rows.join('\n')}`
    })

    const banned = (zukoGet(ns, 'banned', []) || []).length
    const badwords = (zukoGet(ns, 'badwords', []) || []).length
    const header =
      `👑 *PRINCE MINI*  🟢 ONLINE\n*SYSTEM SETTINGS*\n_ULTIMATE CONTROL PANEL_\n${LINE}\n` +
      `${isPublic ? '🌍 BOT MODE: *PUBLIC*' : '🔒 BOT MODE: *PRIVATE*'}\n` +
      `🔣 PREFIX: *${prefix}*\n` +
      `⚡ ACTIVE FEATURES: *${pad2(active)} / ${pad2(total)}*\n` +
      `🚫 BANNED USERS: *${pad2(banned)}*\n` +
      `🛑 BANNED WORDS: *${pad2(badwords)}*\n${LINE}`

    const footer = `${LINE}\n👑 *POWERED BY PRINCE*\n_SECURITY • AUTOMATION • PERFORMANCE_\nTo change settings, use the corresponding command, e.g. *${z.prefix}antilink*\nStatus: *${z.prefix}status like|view|react|save on|off*`

    await z.reply(`${header}\n\n${blocks.join('\n\n')}\n\n${footer}`)
  }
}
