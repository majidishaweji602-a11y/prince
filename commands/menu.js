// ⟦ZUKO⟧ .menu — AURA MENU
// 100% automatic: count and list come from the loaded commands — nothing to edit here.
// A new command is placed by (1) its own `category` field (ai|media|fun|shield|group|lore|stats|tools|system),
// (2) the REALMS lists below, (3) name/description guessing, (4) ✨ EXTRAS as the last resort.

import { zukoHub } from '../core/zuko.hub.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoFont, ZUKO_BRAND } from '../lib/zuko.frame.js'
import { zukoUptime } from '../lib/zuko.utils.js'

const BOT_NAME = '𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸'
const BOT_TAGLINE = 'Small Name. Unlimited Power.'

// ── realms: icon, title, command names ──────────────────────
const REALMS = [
  { icon: '🧠', key: 'ai', title: 'AI REALM', cmds: ['ai', 'claude', 'gemini', 'aio'] },
  {
    icon: '📥', key: 'media', title: 'MEDIA VAULT',
    cmds: ['play', 'playvideo', 'download', 'tourl', 'toimage', 'toaudio', 'sticker', 'tts', 'qr', 'getpp', 'savestatus', 'vv']
  },
  {
    icon: '🎮', key: 'fun', title: 'FUN ARENA',
    cmds: ['ttt', '8ball', 'dice', 'flip', 'joke', 'fact', 'quote', 'poll', 'giveaway']
  },
  {
    icon: '🛡️', key: 'shield', title: 'SHIELD CORE',
    cmds: [
      'antilink', 'antibadword', 'antibug', 'antidelete', 'antiedit', 'antitag', 'antimention', 'antigroupmention', 'antisticker', 'antigroupstatus', 'antibot',
      'antipromote', 'antidemote', 'anticall', 'mediaonly', 'textonly', 'lock', 'unlock', 'slowmode',
      'mute', 'unmute', 'warn', 'warnings', 'resetwarn', 'jail', 'unjail', 'ban', 'unban', 'bancheck', 'bannido', 'delayperma'
    ]
  },
  {
    icon: '👑', key: 'group', title: 'GROUP COMMAND',
    cmds: [
      'add', 'kick', 'votekick', 'promote', 'demote', 'tagall', 'tagadmins', 'hidetag', 'membertag',
      'welcome', 'goodbye', 'groupname', 'groupdesc', 'grouplink', 'resetgrouplink', 'setgrouppic',
      'invite', 'announce', 'closetime', 'ephemeral', 'pin', 'timezonegroup', 'groupstatus'
    ]
  },
  {
    icon: '📜', key: 'lore', title: 'GROUP LORE',
    cmds: [
      'rules', 'setrules', 'groupnotice', 'groupfaq', 'adminnotes', 'groupinfo', 'listadmins', 'membercount',
      'memberroles', 'groupbackup', 'grouprestore', 'groupcalendar', 'event', 'birthday', 'requests', 'report'
    ]
  },
  {
    icon: '📊', key: 'stats', title: 'PULSE & STATS',
    cmds: ['topchatters', 'groupstats', 'grouprecap', 'activity', 'listactive', 'inactive', 'streak', 'afk', 'peek']
  },
  {
    icon: '🧰', key: 'tools', title: 'POWER TOOLS',
    cmds: [
      'calc', 'translate', 'define', 'weather', 'currency', 'crypto', 'livescore', 'time',
      'bible', 'quran', 'vowel', 'shorten', 'password', 'base64', 'remind', 'note', 'jid', 'checkwa', 'github', 'channel', 'inspect'
    ]
  },
  {
    icon: '⚙️', key: 'system', title: 'CORE SYSTEM',
    cmds: [
      'ping', 'alive', 'runtime', 'owner', 'mode', 'settings', 'setprefix', 'setbio', 'setpp', 'setprofilename',
      'autobio', 'autoreact', 'autoread', 'autotyping', 'autorecording', 'alwaysonline', 'pair', 'listpair', 'sudo', 'block', 'unblock',
      'broadcast', 'join', 'leave', 'groups', 'grouppost', 'restart', 'update', 'chatbot'
    ]
  }
]

const SPARK = '✧･ﾟ: *✧･ﾟ:*  ⟡  *:･ﾟ✧*:･ﾟ✧'
const RULE = '▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔'

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Africa/Lagos' }).format(new Date())) % 24
  if (h < 5) return ['🌌', 'Night Owl']
  if (h < 12) return ['🌅', 'Good Morning']
  if (h < 17) return ['☀️', 'Good Afternoon']
  if (h < 21) return ['🌇', 'Good Evening']
  return ['🌙', 'Good Night']
}

// Guess a realm for commands nobody placed by hand (keeps new files out of EXTRAS when it is obvious)
function guessRealm(name, c) {
  const d = String(c?.desc || '')
  if (/^anti/.test(name)) return 'shield'
  if (/^auto/.test(name)) return 'system'
  if (/^group/.test(name)) return 'group'
  if (/^sticker/.test(name)) return 'media'
  if (/\b(download|tiktok|instagram|facebook|youtube|video|audio|lyrics|image|photo)\b/i.test(d)) return 'media'
  if (/\b(AI|GPT|Gemini|Claude|chatbot)\b/.test(d)) return 'ai'
  return null
}
const realmKey = (v) => {
  const k = String(v || '').toLowerCase().trim()
  return REALMS.find((r) => r.key === k || r.title.toLowerCase() === k)?.key || null
}

function realm(icon, title, tags, tail = '') {
  return [
    `╭─❖ ${icon} *${zukoFont(title)}* ❖${tail}`,
    ...tags.map((r) => `│ ${r}`),
    '╰─────────────⟡'
  ].join('\n')
}

export default {
  name: 'menu',
  aliases: ['help', 'commands'],
  desc: 'Display the 𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸I aura menu',

  async run(zuko) {
    const prefix = zuko.prefix || '.'

    // unique loaded commands (aliases collapsed), menu itself hidden
    const all = new Map()
    for (const c of zukoHub.commands.values()) if (c.name !== 'menu') all.set(c.name, c)
    const total = all.size

    const tag = (name) => `✦ ${prefix}${name}${all.get(name)?.owner ? '👑' : ''}`

    // sehemu za orodha ya kuchagua (single_select): kila realm = section, kila command = row
    const row = (n) => ({
      title: `${prefix}${n}`.slice(0, 24),
      description: all.get(n)?.owner ? '👑 owner only' : String(all.get(n)?.desc || '').slice(0, 72),
      id: `${prefix}${n}`
    })
    const sections = []

    // ── auto-placement: own `category` → hand-made lists → guess → EXTRAS ──
    const listedIn = new Map()
    REALMS.forEach((r) => r.cmds.forEach((n) => { if (!listedIn.has(n)) listedIn.set(n, r.key) }))
    const byRealm = new Map(REALMS.map((r) => [r.key, []]))
    const extras = []
    for (const [name, c] of all) {
      const key = realmKey(c.category) || listedIn.get(name) || guessRealm(name, c)
      if (key) byRealm.get(key).push(name)
      else extras.push(name)
    }
    extras.sort()

    const blocks = []
    for (const r of REALMS) {
      const names = byRealm.get(r.key).sort((x, y) => {
        const ix = r.cmds.indexOf(x), iy = r.cmds.indexOf(y)
        return (ix < 0 ? 1e9 : ix) - (iy < 0 ? 1e9 : iy) || x.localeCompare(y)
      })
      if (!names.length) continue
      blocks.push(realm(r.icon, r.title, names.map(tag), ` _${names.length}_`))
      sections.push({ title: `${r.icon} ${r.title}`.slice(0, 24), rows: names.map(row) })
    }
    if (extras.length) {
      blocks.push(realm('✨', 'EXTRAS', extras.map(tag), ` _${extras.length}_`))
      sections.push({ title: '✨ EXTRAS', rows: extras.map(row) })
    }

    const [emoji, hello] = greeting()
    const now = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos'
    }).format(new Date())
    const mode = String(zuko.mode ?? 'public').toUpperCase()
    const owner = zuko.session?.number ?? 'Connected'
    const up = zukoUptime(process.uptime())

    const text = [
      SPARK,
      `   ${ZUKO_BRAND}`,
      `        ◈ *${zukoFont(BOT_NAME)}* ◈`,
      SPARK,
      '',
      `${emoji} *${zukoFont(hello)}* — ${zukoFont('your aura is loaded')} 🔮`,
      '',
      `╭─❖ 🔮 *${zukoFont('AURA STATUS')}* ❖`,
      `│ ◈ ${zukoFont('Mode')}     ➜ *${mode}*`,
      `│ ◈ ${zukoFont('Prefix')}   ➜ *${prefix}*`,
      `│ ◈ ${zukoFont('Owner')}    ➜ *${owner}*`,
      `│ ◈ ${zukoFont('Uptime')}   ➜ *${up}*`,
      `│ ◈ ${zukoFont('Time')}     ➜ *${now}*`,
      `│ ◈ ${zukoFont('Powers')}   ➜ *${total}*`,
      '╰─────────────⟡',
      '',
      RULE,
      ...blocks.flatMap((b) => [b, '']),
      RULE,
      '',
      `👑 ${zukoFont('= owner only')}   💡 ${zukoFont('Try')} ➜ *${prefix}ping*`,
      '',
      `⚡ ${zukoFont(BOT_TAGLINE)}`,
      `   ${ZUKO_BRAND}`
    ].join('\n')

    // ── .menu → ujumbe mfupi + batani 4; .menu all → orodha kamili ──
    const showAll = String(zuko.args?.[0] || '').toLowerCase() === 'all'

    const shortText = [
      SPARK,
      `   ${ZUKO_BRAND}`,
      `        ◈ *${zukoFont(BOT_NAME)}* ◈`,
      SPARK,
      '',
      `${emoji} *${zukoFont(hello)}* — ${zukoFont('your aura is loaded')} 🔮`,
      '',
      `╭─❖ 🔮 *${zukoFont('AURA STATUS')}* ❖`,
      `│ ◈ ${zukoFont('Mode')}     ➜ *${mode}*`,
      `│ ◈ ${zukoFont('Prefix')}   ➜ *${prefix}*`,
      `│ ◈ ${zukoFont('Uptime')}   ➜ *${up}*`,
      `│ ◈ ${zukoFont('Powers')}   ➜ *${total}*`,
      '╰─────────────⟡',
      '',
      `👇 ${zukoFont('Chagua batani hapa chini')}`,
      '',
      `⚡ ${zukoFont(BOT_TAGLINE)}`
    ].join('\n')

    // Namba ya owner kwa batani ya HELP (wa.me), au link maalum kupitia HELP_URL
    const ownerNum = String(zukoCfg.owners?.[0] || zuko.session?.number || '').replace(/\D/g, '')
    const helpUrl = process.env.HELP_URL || zukoCfg.helpUrl || (ownerNum ? `https://wa.me/${ownerNum}` : null)

    const buttons = [
      { text: `📜 MENU (${total})`, sections },
      helpUrl ? { url: helpUrl, text: '🆘 HELP' } : { id: `${prefix}owner`, text: '🆘 HELP' },
      { url: zukoCfg.channelUrl, text: '📢 CHANNEL' },
      // CONNECT BOT → inaendesha .connect (maelezo + link ya pair)
      { id: `${prefix}connect`, text: '🔗 CONNECT BOT' }
    ]

    return zuko.buttons({
      header: { thumb: zukoCfg.menuThumb, title: BOT_NAME, subtitle: BOT_TAGLINE },
      image: zukoCfg.menuImage,
      text: showAll ? text : shortText,
      buttons
    })
  }
  }
