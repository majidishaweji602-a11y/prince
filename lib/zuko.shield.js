// ⟦ZUKO⟧ shared engine for antilink / antitag / antigroupmention
// - admins, owner, sudo and the bot itself are NEVER punished
// - modes: warn (delete + warning, kick at limit) · delete (silent delete) · kick (delete + remove instantly)
import { proto, generateWAMessageFromContent } from '@rennzsync/baileys'
import { zukoIsGroupStatus } from './zuko.antibot.js'
import { zukoGet, zukoSet } from './zuko.store.js'
import { zukoNumber } from './zuko.utils.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoPIds, zukoIsAdm } from './zuko.activity.js'
import { zukoGuard } from './zuko.admin.js'
import { zukoLog } from './zuko.utils.js'

const DEFAULT_LIMIT = 3
const metaCache = new Map() // jid -> { ts, meta }

async function getMeta(sock, jid) {
  const hit = metaCache.get(jid)
  if (hit && Date.now() - hit.ts < 30_000) return hit.meta
  const meta = await sock.groupMetadata(jid)
  metaCache.set(jid, { ts: Date.now(), meta })
  if (metaCache.size > 200) metaCache.delete(metaCache.keys().next().value)
  return meta
}

/** true when the bot's own account is an admin of the group (needed to delete other people's messages) */
export async function zukoBotIsAdmin(sock, jid) {
  try {
    const meta = await getMeta(sock, jid)
    const me = [sock.user?.id, sock.user?.lid].filter(Boolean).map(zukoNumber)
    const p = meta.participants.find((x) => zukoPIds(x).some((i) => me.includes(i)))
    return zukoIsAdm(p)
  } catch { return null } // unknown
}

const nagged = new Map() // jid -> last time we told the group the bot needs admin
async function nagNotAdmin(sock, jid, msg) {
  if (Date.now() - (nagged.get(jid) || 0) < 600_000) return
  nagged.set(jid, Date.now())
  await sock.sendMessage(jid, { text: '⚠️ I can\'t delete messages here because I\'m *not a group admin*. Make this number an admin so the anti-* protections work.' }, { quoted: msg }).catch(() => {})
}

/** true when the sender must be left alone: bot/owner/sudo or a group admin */
export async function zukoIsExempt(sock, session, jid, msg) {
  if (msg.key.fromMe) return true
  const ns = session.number
  const ids = [msg.key.participant, msg.key.participantAlt].filter(Boolean).map(zukoNumber)
  if (ids.some((i) => [ns, zukoCfg.owner, ...zukoGet(ns, 'sudo', [])].includes(i))) return true
  try {
    const meta = await getMeta(sock, jid)
    const p = meta.participants.find((x) => zukoPIds(x).some((i) => ids.includes(i)))
    return zukoIsAdm(p)
  } catch (e) {
    zukoLog.warn(`zukoIsExempt: group metadata failed for ${jid}: ${e?.message || e} — treating sender as exempt`)
    return true // can't verify → don't risk punishing an admin
  }
}

/** Delete ordinary messages or revoke a group-status post with WhatsApp's group-status metadata. */
export async function zukoDeleteMessage(sock, jid, msg, feature) {
  if (zukoIsGroupStatus(msg.message)) {
    // Group-status revokes require the author's LID when WhatsApp supplies one.
    // Group status stanzas can expose the PN and LID in either participant field,
    // so prefer the LID explicitly instead of assuming participant is always correct.
    const authorIds = [msg.key.participant, msg.key.participantAlt].filter(Boolean)
    const author = authorIds.find((id) => String(id).endsWith('@lid')) ||
      msg.key.participantAlt || msg.key.participant
    if (!msg.key.id || !author) throw new Error('group status is missing its message id or author')
    const revokeKey = {
      remoteJid: jid,
      id: msg.key.id,
      fromMe: false,
      participant: author
    }
    const revoke = {
      protocolMessage: {
        key: revokeKey,
        type: proto.Message.ProtocolMessage.Type.REVOKE
      }
    }
    const generated = generateWAMessageFromContent(jid, revoke, { userJid: sock.user?.id })
    await sock.relayMessage(jid, generated.message, {
      messageId: generated.key.id,
      additionalAttributes: { edit: '8' },
      additionalNodes: [{
        tag: 'meta',
        attrs: { is_group_status: 'true', origin: 'group_status' }
      }]
    })
    zukoLog.info?.(`${feature}: group status revoke sent in ${jid} for ${msg.key.id}`)
    return
  }

  const delKey = { ...msg.key, remoteJid: jid, fromMe: false }
  try {
    await sock.sendMessage(jid, { delete: delKey })
  } catch (e) {
    zukoLog.warn(`${feature}: delete failed in ${jid}: ${e?.message || e} — retrying as raw revoke`)
    await sock.relayMessage(jid, { protocolMessage: { key: delKey, type: proto.Message.ProtocolMessage.Type.REVOKE } }, {})
  }
}

/** delete the message, then apply the configured punishment */
export async function zukoPunish(sock, session, jid, msg, feature, reason) {
  const ns = session.number
  const mode = zukoGet(ns, `${feature}:mode`, 'warn')
  const limit = zukoGet(ns, `${feature}:limit`, DEFAULT_LIMIT)
  const target = msg.key.participant
  const num = zukoNumber(msg.key.participantAlt || target)

  // Antibot must stay silent and take no action unless this bot is a group admin.
  // Without admin rights WhatsApp cannot delete the offending message, so never warn/kick.
  if (feature === 'antibot' && (await zukoBotIsAdmin(sock, jid)) !== true) return

  if (zukoIsGroupStatus(msg.message)) {
    // WhatsApp only permits another member's group-status revoke when this account is a group admin.
    if ((await zukoBotIsAdmin(sock, jid)) !== true) {
      await nagNotAdmin(sock, jid, msg)
      return
    }
  }

  try {
    await zukoDeleteMessage(sock, jid, msg, feature)
  } catch (e) {
    zukoLog.warn(`${feature}: delete/revoke failed in ${jid}: ${e?.message || e}`)
    // Do not issue warnings/kicks for a group status that WhatsApp did not
    // confirm as revoked. Keep the failure visible in Heroku logs.
    if (zukoIsGroupStatus(msg.message)) return
  }

  if (!target || mode === 'delete') return

  if (mode === 'kick') {
    await sock.sendMessage(jid, { text: `🚫 @${num} was removed — ${reason}.`, mentions: [target] }).catch(() => {})
    await sock.groupParticipantsUpdate(jid, [target], 'remove').catch(() => {})
    return
  }

  // warn mode — shares the same store as .warn / .warnings / .resetwarn
  const all = zukoGet(ns, 'warns', {})
  const grp = (all[jid] ??= {})
  grp[num] = (grp[num] || 0) + 1
  const count = grp[num]
  if (count >= limit) delete grp[num]
  zukoSet(ns, 'warns', all)

  if (count >= limit) {
    await sock.sendMessage(jid, { text: `🚫 @${num} reached *${limit}/${limit}* warnings (${reason}) and is being removed.`, mentions: [target] }).catch(() => {})
    await sock.groupParticipantsUpdate(jid, [target], 'remove').catch(() => {})
  } else {
    await sock.sendMessage(jid, { text: `⚠️ *WARNING* @${num}\nReason: ${reason}\nWarnings: *${count}/${limit}*`, mentions: [target] }).catch(() => {})
  }
}

/** builds a command with: on|off|warn|delete|kick|limit <n> (+ optional extra setting) */
export function zukoShieldCommand({ name, aliases, desc, label, extra }) {
  return {
    name,
    aliases,
    desc,
    async run(z) {
      if (!(await zukoGuard(z))) return
      const ns = z.session.number
      const sub = (z.args[0] || '').toLowerCase()
      const val = z.args[1]

      if (sub === 'off') {
        zukoSet(ns, name, false)
        // Antibot OFF is intentionally silent; preserve the existing reply for other shields.
        if (name === 'antibot') return
        return z.reply(`🛡️ ${name} is now *OFF* (mode: ${zukoGet(ns, `${name}:mode`, 'warn')}).`)
      }

      if (sub === 'on') {
        zukoSet(ns, name, true)
        const warn = (await zukoBotIsAdmin(z.sock, z.jid)) === false ? '\n\n⚠️ I am *not a group admin* yet — make me admin so I can delete messages or remove members.' : ''
        if (name !== 'antibot') {
          return z.reply(`🛡️ ${name} is now *ON* (mode: ${zukoGet(ns, `${name}:mode`, 'warn')}).${warn}`)
        }
        return z.reply(`🛡️ *${name.toUpperCase()} ENABLED*\n\nChoose an action: `.concat(
          `\n1️⃣ .${name} delete — delete message silently`,
          `\n2️⃣ .${name} warn — delete message and warn; kick at warning limit`,
          `\n3️⃣ .${name} kick — delete message and remove sender immediately`,
          `\n\nCurrent mode: *${zukoGet(ns, `${name}:mode`, 'warn').toUpperCase()}*${warn}`
        ))
      }

      if (['warn', 'delete', 'kick'].includes(sub)) {
        zukoSet(ns, `${name}:mode`, sub)
        return z.reply(`🛡️ ${name} mode set to *${sub}*.`)
      }

      if (sub === 'limit') {
        const n = zukoNumber(val)
        if (!n || n < 1 || n > 20) return z.reply('Usage: .' + name + ' limit 1-20')
        zukoSet(ns, `${name}:limit`, n)
        return z.reply(`🛡️ ${name} warning limit set to *${n}*.`)
      }

      if (extra) return extra(z, sub, val)
      return z.reply(`Usage: .${name} on/off | warn | delete | kick | limit <n>`)
    }
  }
}
