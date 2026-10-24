// ⟦ZUKO⟧ .menu — AURA MENU
// Auto-sorts every loaded command into realms. New command files appear
// automatically (unlisted ones land in ✨ EXTRAS) — nothing to edit here.

import { zukoHub } from '../core/zuko.hub.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoFont, ZUKO_BRAND } from '../lib/zuko.frame.js'
import { zukoUptime } from '../lib/zuko.utils.js'

const BOT_NAME = '𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸'
const BOT_TAGLINE = 'Small Name. Unlimited Power.'

// ── realms: icon, title, command names ──────────────────────
const REALMS = [
  { icon: '🧠', title: 'AI REALM', cmds: ['ai', 'claude', 'gemini', 'aio'] },
  {
    icon: '📥', title: 'MEDIA VAULT',
    cmds: ['play', 'playvideo', 'download', 'tourl', 'toimage', 'toaudio', 'sticker', 'tts', 'qr', 'getpp', 'savestatus', 'vv']
  },
  {
    icon: '🎮', title: 'FUN ARENA',
    cmds: ['ttt', '8ball', 'dice', 'flip', 'joke', 'fact', 'quote', 'poll', 'giveaway']
  },
  {
    icon: '🛡️', title: 'SHIELD CORE',
    cmds: [
      'antilink', 'antibadword', 'antibug', 'antidelete', 'antiedit', 'antitag', 'antigroupmention', 'antisticker', 'antigroupstatus',
      'antipromote', 'antidemote', 'anticall', 'mediaonly', 'textonly', 'lock', 'unlock', 'slowmode',
      'mute', 'unmute', 'warn', 'warnings', 'resetwarn', 'jail', 'unjail', 'ban', 'unban', 'bancheck', 'bannido', 'delayperma'
    ]
  },
  {
    icon: '👑', title: 'GROUP COMMAND',
    cmds: [
      'add', 'kick', 'votekick', 'promote', 'demote', 'tagall', 'tagadmins', 'hidetag', 'membertag',
      'welcome', 'goodbye', 'groupname', 'groupdesc', 'grouplink', 'resetgrouplink', 'setgrouppic',
      'invite', 'announce', 'closetime', 'ephemeral', 'pin', 'timezonegroup', 'groupstatus'
    ]
  },
  {
    icon: '📜', title: 'GROUP LORE',
    cmds: [
      'rules', 'setrules', 'groupnotice', 'groupfaq', 'adminnotes', 'groupinfo', 'listadmins', 'membercount',
      'memberroles', 'groupbackup', 'grouprestore', 'groupcalendar', 'event', 'birthday', 'requests', 'report'
    ]
  },
  {
    icon: '📊', title: 'PULSE & STATS',
    cmds: ['topchatters', 'groupstats', 'grouprecap', 'activity', 'listactive', 'inactive', 'streak', 'afk', 'peek']
  },
  {
    icon: '🧰', title: 'POWER TOOLS',
    cmds: [
      'calc', 'translate', 'define', 'weather', 'currency', 'crypto', 'livescore', 'time',
      'shorten', 'password', 'base64', 'remind', 'note', 'jid', 'checkwa', 'github', 'channel', 'inspect'
    ]
  },
  {
    icon: '⚙️', title: 'CORE SYSTEM',
    cmds: [
      'ping', 'alive', 'runtime', 'owner', 'mode', 'settings', 'setprefix', 'setbio', 'setpp', 'setprofilename',
      'autobio', 'autoreact', 'autoread', 'autotyping', 'pair', 'listpair', 'sudo', 'block', 'unblock',
      'broadcast', 'join', 'leave', 'groups', 'grouppost', 'restart'
    ]
  }
]

const SPARK = '✧･ﾟ: *✧･ﾟ:*  ⟡  *:･ﾟ✧*:･ﾟ✧'
const RULE = '▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔'

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: (process.env.BOT_TZ || 'Africa/Dar_es_Salaam') }).format(new Date())) % 24
  if (h < 5) return ['🌌', 'Night Owl']
  if (h < 12) return ['🌅', 'Good Morning']
  if (h < 17) return ['☀️', 'Good Afternoon']
  if (h < 21) return ['🌇', 'Good Evening']
  return ['🌙', 'Good Night']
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

    const placed = new Set()
    const blocks = []
    for (const r of REALMS) {
      const names = r.cmds.filter((n) => all.has(n))
      names.forEach((n) => placed.add(n))
      if (names.length) {
        blocks.push(realm(r.icon, r.title, names.map(tag), ` _${names.length}_`))
        sections.push({ title: `${r.icon} ${r.title}`.slice(0, 24), rows: names.map(row) })
      }
    }
    // anything new / unlisted still shows up
    const extras = [...all.keys()].filter((n) => !placed.has(n)).sort()
    if (extras.length) {
      blocks.push(realm('✨', 'EXTRAS', extras.map(tag), ` _${extras.length}_`))
      sections.push({ title: '✨ EXTRAS', rows: extras.map(row) })
    }

    const [emoji, hello] = greeting()
    const now = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: (process.env.BOT_TZ || 'Africa/Dar_es_Salaam')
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
    // Link ya kupair bot (PAIR_URL au zukoCfg.pairUrl); ikikosekana inaendesha amri ya pair
    const pairUrl = process.env.PAIR_URL || zukoCfg.pairUrl || 'https://prince-mini-bot.vercel.app/'

    const buttons = [
      { text: '📜 MENU', sections },
      helpUrl ? { url: helpUrl, text: '🆘 HELP' } : { id: `${prefix}owner`, text: '🆘 HELP' },
      { url: zukoCfg.channelUrl, text: '📢 CHANNEL' },
      pairUrl ? { url: pairUrl, text: '🔗 CONNECT BOT' } : { id: `${prefix}pair`, text: '🔗 CONNECT BOT' }
    ]

    return zuko.buttons({
      header: { thumb: zukoCfg.menuThumb, title: BOT_NAME, subtitle: BOT_TAGLINE },
      image: zukoCfg.menuImage,
      text: showAll ? text : shortText,
      buttons
    })
  }
      }
