// ⟦ZUKO⟧ message router — text, button taps, list taps → command
import { zukoCfg } from '../config/zuko.config.js'
import { zukoHub, zukoRecordCmdError } from './zuko.hub.js'
import { zukoReactChannel } from './zuko.newsletter.js'
import { zukoSendButtons } from './zuko.buttons.js'
import { zukoNumber, zukoLog } from '../lib/zuko.utils.js'
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoGroupHooks } from '../lib/zuko.grouphooks.js'
import { zukoGroup } from '../lib/zuko.admin.js'
import { zukoIsExempt, zukoPunish } from '../lib/zuko.shield.js'
import { zukoLooksLikeBot, zukoIsOwnSession, zukoIsGroupStatus } from '../lib/zuko.antibot.js'
import { zukoStatusPoster } from '../lib/zuko.status.js'
import { zukoPresenceOnMessage } from '../lib/zuko.presence.js'
import { antibugScan } from '../commands/antibug.js'
import { zukoChatbot, zukoTranslateText } from '../lib/zuko.chatbot.js'
import fs from 'node:fs'
import path from 'node:path'

// peel ephemeral / view-once / edited wrappers
function unwrap(m) {
  let cur = m
  for (let i = 0; i < 5 && cur; i++) {
    const inner =
      cur.ephemeralMessage?.message ||
      cur.viewOnceMessage?.message ||
      cur.viewOnceMessageV2?.message ||
      cur.viewOnceMessageV2Extension?.message ||
      cur.documentWithCaptionMessage?.message ||
      cur.editedMessage?.message?.protocolMessage?.editedMessage
    if (!inner) break
    cur = inner
  }
  return cur
}

// text typed by the user OR the id of the button/row they tapped
export function zukoText(m) {
  if (!m) return ''
  if (m.conversation) return m.conversation
  if (m.extendedTextMessage?.text) return m.extendedTextMessage.text
  if (m.imageMessage?.caption) return m.imageMessage.caption
  if (m.videoMessage?.caption) return m.videoMessage.caption
  if (m.buttonsResponseMessage?.selectedButtonId) return m.buttonsResponseMessage.selectedButtonId
  if (m.templateButtonReplyMessage?.selectedId) return m.templateButtonReplyMessage.selectedId
  if (m.listResponseMessage?.singleSelectReply?.selectedRowId) return m.listResponseMessage.singleSelectReply.selectedRowId
  const flow = m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson
  if (flow) { try { return JSON.parse(flow).id || '' } catch {} }
  return ''
}

// whole-word, case-insensitive match against the account's banned-word list
const BACKSLASH_SPECIALS = /[.*+?^${}()|[\]\\]/g
function hasBadWord(text, words) {
  const t = text.toLowerCase()
  return words.some((w) => {
    const esc = w.replace(BACKSLASH_SPECIALS, '\\$&')
    return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}($|[^\\p{L}\\p{N}])`, 'u').test(t)
  })
}

const recentMessages = globalThis.__zukoRecentMessages ??= new Map()
// second index by message id only: a delete notice can name the chat as LID or PN, so the chat-keyed lookup can miss
const recentById = globalThis.__zukoRecentById ??= new Map()
const handledRevokes = new Set()
const pendingRevokes = new Set()

function rememberRecentMessage(session, msg) {
  if (!msg?.key?.id || !msg.message || msg.message.protocolMessage) return
  const ns = session.number
  recentMessages.set(`${ns}:${msg.key.remoteJid}:${msg.key.id}`, msg)
  recentById.set(`${ns}:${msg.key.id}`, msg)
  // Keep antidelete history bounded across all linked accounts. These maps
  // retain full Baileys message objects, which can be large for media messages.
  if (recentById.size > 1200) recentById.delete(recentById.keys().next().value)
  if (recentMessages.size > 1200) recentMessages.delete(recentMessages.keys().next().value)
}

/** antidelete: copy a deleted message to the owner's DM. Safe to call from both event paths. */
export async function zukoHandleRevoke(session, oldKey) {
  if (!oldKey?.id || !zukoGet(session.number, 'antidelete', false)) return
  const dk = `${session.number}:${oldKey.id}`
  if (handledRevokes.has(dk) || pendingRevokes.has(dk)) return
  const cached = recentMessages.get(`${session.number}:${oldKey.remoteJid}:${oldKey.id}`) || recentById.get(dk)
  if (!cached) {
    zukoLog.info?.(`antidelete: ${oldKey.id} deleted but it was not in cache (arrived before the bot started?)`)
    return
  }
  if (cached.key?.fromMe) return
  pendingRevokes.add(dk)
  try {
    const delivered = await sendDeletedCopy(session, cached, oldKey)
    if (delivered) {
      handledRevokes.add(dk)
      if (handledRevokes.size > 1000) handledRevokes.delete(handledRevokes.values().next().value)
    }
  } finally {
    pendingRevokes.delete(dk)
  }
}

/** Antidelete delivery: same chat by default; use .antidelete dm for owner DM. */
async function sendDeletedCopy(session, original, oldKey) {
  const sock = session.sock
  const mode = zukoGet(session.number, 'antidelete:mode', 'chat')
  const chatJid = original?.key?.remoteJid || oldKey?.remoteJid
  const dest = mode === 'dm' ? `${session.number}@s.whatsapp.net` : chatJid
  if (!dest) return false

  const content = original?.message || {}
  const m = unwrapViewOnce(content)
  const t = mediaType(m)
  const sender = original?.key?.participantAlt || original?.key?.participant || original?.key?.remoteJid || 'unknown'
  const body = m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || m.documentMessage?.caption || ''
  const header = `🗑️ Deleted message\\nFrom: ${sender}`
  try {
    await sock.sendMessage(dest, { text: body ? `${header}\\n\\n${body}` : header })
  } catch (e) {
    zukoLog.warn(`antidelete text delivery failed: ${e?.message || e}`)
    return false
  }

  // A failed media download must not lose the text copy or cause duplicate text on retry.
  if (t) {
    try {
      const { downloadContentFromMessage } = await import('@rennzsync/baileys')
      const stream = await downloadContentFromMessage(m[t], t.replace('Message', '').toLowerCase())
      const chunks = []
      for await (const c of stream) chunks.push(c)
      const buffer = Buffer.concat(chunks)
      const payload = t === 'imageMessage' ? { image: buffer, caption: m[t].caption || '' } :
        t === 'videoMessage' ? { video: buffer, caption: m[t].caption || '' } :
        t === 'audioMessage' ? { audio: buffer, mimetype: m[t].mimetype || 'audio/mpeg', ptt: !!m[t].ptt } :
        t === 'stickerMessage' ? { sticker: buffer } :
        { document: buffer, mimetype: m[t].mimetype, fileName: m[t].fileName || 'deleted-media' }
      await sock.sendMessage(dest, payload)
    } catch (e) {
      zukoLog.warn(`antidelete media recovery failed: ${e?.message || e}`)
    }
  }
  return true
}

const mediaType = (m) => m && Object.keys(m).find(k => /^(image|video|audio|sticker|document)Message$/.test(k))

// Download media from the complete WhatsApp message so Baileys can normalize
// view-once wrappers and request a fresh media URL when the original URL expires.
async function downloadMessageBuffer(sock, original, media, type) {
  try {
    const { downloadMediaMessage } = await import('@rennzsync/baileys')
    if (typeof downloadMediaMessage === 'function' && original?.message) {
      return await downloadMediaMessage(
        original,
        'buffer',
        {},
        { reuploadRequest: (message) => sock.updateMediaMessage(message) }
      )
    }
  } catch (e) {
    zukoLog.warn(`view-once modern media download failed; trying legacy downloader: ${e?.message || e}`)
  }
  const { downloadContentFromMessage } = await import('@rennzsync/baileys')
  const stream = await downloadContentFromMessage(media, type)
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks)
}
const unwrapViewOnce = (m) => {
  let cur = m
  for (let i = 0; i < 5 && cur; i++) {
    const inner = cur.viewOnceMessage?.message || cur.viewOnceMessageV2?.message ||
      cur.viewOnceMessageV2Extension?.message || cur.ephemeralMessage?.message
    if (!inner) break
    cur = inner
  }
  return cur
}

async function sendOwnerCopy(session, original, title, body) {
  const sock = session.sock
  const ownerJid = `${session.number}@s.whatsapp.net`
  try {
    const content = original?.message || {}
    const m = unwrapViewOnce(content)
    const t = mediaType(m)
    await sock.sendMessage(ownerJid, { text: `${title}\n${body}` })
    if (t) {
      const buffer = await downloadMessageBuffer(sock, original, m[t], t.replace('Message','').toLowerCase())
      const payload = t === 'imageMessage' ? { image: buffer, caption: m[t].caption || title } :
        t === 'videoMessage' ? { video: buffer, caption: m[t].caption || title } :
        t === 'audioMessage' ? { audio: buffer, mimetype: m[t].mimetype || 'audio/mpeg' } :
        t === 'stickerMessage' ? { sticker: buffer } :
        { document: buffer, mimetype: m[t].mimetype, fileName: m[t].fileName || 'deleted-media' }
      await sock.sendMessage(ownerJid, payload)
    }
  } catch (e) { zukoLog.warn(`owner archive failed: ${e.message}`) }
}

// true if the message is a view-once photo/video/voice note
function isViewOnce(m) {
  let cur = m
  for (let i = 0; i < 5 && cur; i++) {
    if (cur.viewOnceMessage || cur.viewOnceMessageV2 || cur.viewOnceMessageV2Extension) return true
    const t = mediaType(cur)
    if (t && cur[t]?.viewOnce) return true
    cur = cur.ephemeralMessage?.message
  }
  return false
}

// Send ONLY the media to the owner's DM — no header text, no extra caption. Returns true on success.
async function sendOwnerMedia(session, original) {
  try {
    const m = unwrapViewOnce(original?.message || {})
    const t = mediaType(m)
    if (!t) return false
    const buffer = await downloadMessageBuffer(session.sock, original, m[t], t.replace('Message', '').toLowerCase())
    const cap = m[t].caption ? { caption: m[t].caption } : {}
    const payload =
      t === 'imageMessage' ? { image: buffer, ...cap } :
      t === 'videoMessage' ? { video: buffer, ...cap } :
      t === 'audioMessage' ? { audio: buffer, mimetype: m[t].mimetype || 'audio/mpeg', ptt: !!m[t].ptt } :
      t === 'stickerMessage' ? { sticker: buffer } :
      { document: buffer, mimetype: m[t].mimetype, fileName: m[t].fileName || 'file' }
    await session.sock.sendMessage(`${session.number}@s.whatsapp.net`, payload)
    return true
  } catch (e) { zukoLog.warn(`secret vv failed: ${e.message}`); return false }
}

const statusReacted = new Set()

export async function zukoHandle(session, upsert) {
  // Statuses that arrive while reconnecting come as 'append'; still process fresh ones.
  const freshStatus = upsert.type === 'append' && (upsert.messages || []).some((m) => {
    if (m?.key?.remoteJid !== 'status@broadcast' || m.key.fromMe) return false
    const timestamp = Number(m.messageTimestamp || 0)
    if (!Number.isFinite(timestamp) || timestamp <= 0) return true
    const age = Date.now() / 1000 - timestamp
    return age >= -300 && age <= 86400
  })
  // Cache append/history messages too: Baileys can deliver a message in an offline
  // batch first, then emit its revoke later through messages.update.
  if (upsert.type !== 'notify' && !freshStatus) {
    for (const msg of upsert.messages || []) rememberRecentMessage(session, msg)
    return
  }
  const { sock } = session

  for (const msg of upsert.messages || []) {
    let cmdRunning = false
    let runningCmd = null
    try {
      if (!msg?.message || !msg.key) continue
      const jid = msg.key.remoteJid
      if (!jid) continue

      // antibug: crash payloads are dropped (and deleted) before anything else touches them
      if (!msg.key.fromMe && (await antibugScan(session, msg))) continue

      // Archive revoke/edit protocol events for the linked account owner.
      const protocol = msg.message.protocolMessage
      if (protocol?.key && ([ 'REVOKE', 'MESSAGE_EDIT' ].includes(String(protocol.type)) || protocol.type === 0 || protocol.type === 14)) {
        const oldKey = protocol.key
        const cacheKey = `${session.number}:${oldKey.remoteJid}:${oldKey.id}`
        const cached = recentMessages.get(cacheKey)
        if (protocol.type === 'REVOKE' || protocol.type === 0) await zukoHandleRevoke(session, oldKey)
        if (protocol.type === 'MESSAGE_EDIT' && zukoGet(session.number, 'antiedit', false)) {
          await sendOwnerCopy(session, msg, '✏️ Edited message (new version)', `Chat: ${oldKey.remoteJid}`)
          if (cached) await sendOwnerCopy(session, cached, '✏️ Edited message (previous version)', `Chat: ${oldKey.remoteJid}`)
        }
        continue
      }
      if (jid === 'status@broadcast') {
        // Auto view / auto like status. `autostatusreact` (old combined switch) enables both.
        const both = zukoGet(session.number, 'autostatusreact', false)
        const doLike = both || zukoGet(session.number, 'autolikestatus', false)
        const doView = doLike || zukoGet(session.number, 'autoviewstatus', false)
        // Baileys v7 status events may carry the publisher as a LID while
        // exposing the phone-number JID in an alternate-address field.
        // Prefer that PN for the status receipt participant when available.
        const { poster, posterPn } = zukoStatusPoster(msg)
        if (doView && !msg.key.fromMe && msg.key.id && poster) {
          const dedupe = `${session.number}:${msg.key.id}`
          if (!statusReacted.has(dedupe)) {
            statusReacted.add(dedupe)
            if (statusReacted.size > 1000) statusReacted.delete(statusReacted.values().next().value)
            const emojis = zukoGet(session.number, 'autostatusreact:emojis', ['❤️','🔥','😍','💯','✨','👏','😂','🙌'])
            const text = emojis[Math.floor(Math.random() * emojis.length)]
            setTimeout(async () => {
              // Baileys' public sendReceipt API creates the normal read stanza.
              // For LID-addressed status events, use the PN alternate JID as the
              // participant: upstream Baileys issue #2931 documents rejected
              // status receipts when the LID is used here.
              const receiptPoster = posterPn || poster
              const receiptKey = { ...msg.key, participant: receiptPoster }
              let viewed = false
              try {
                if (typeof sock.sendReceipt !== 'function') {
                  throw new Error('Baileys socket does not expose sendReceipt')
                }
                await sock.sendReceipt('status@broadcast', receiptPoster, [msg.key.id], 'read')
                viewed = true
              } catch (e) {
                zukoLog.warn(`autoviewstatus sendReceipt failed: ${e?.message || e}`)
                try {
                  await sock.readMessages([receiptKey])
                  viewed = true
                } catch (e2) {
                  zukoLog.warn(`autoviewstatus readMessages fallback failed: ${e2?.message || e2}`)
                }
              }
              zukoLog.info?.(`autoviewstatus: ${viewed ? 'receipt submitted' : 'FAILED'} status ${msg.key.id} from ${poster} (receipt participant: ${receiptPoster})`)
              if (!doLike) return
              // 2) LIKE: WhatsApp identifies posters by LID. The status audience needs plain (device-less) JIDs,
              //    so resolve LID → phone number through Baileys' LID map and try a few audience shapes.
              const bare = (j) => (j ? `${String(j).split('@')[0].split(':')[0]}@${String(j).split('@')[1] || 's.whatsapp.net'}` : null)
              const own = `${session.number}@s.whatsapp.net`
              let likePosterPn = [msg.key.participantAlt, poster].find((j) => j && j.endsWith('@s.whatsapp.net'))
              if (!likePosterPn && poster.endsWith('@lid')) {
                try { likePosterPn = await sock.signalRepository?.lidMapping?.getPNForLID?.(poster) } catch {}
              }
              const posterLid = poster.endsWith('@lid') ? poster : null
              const ownLid = bare(sock.user?.lid)
              const lists = [
                [bare(likePosterPn), own],
                [bare(likePosterPn), bare(posterLid), own, ownLid],
                [bare(posterLid), ownLid, own]
              ].map((l) => [...new Set(l.filter(Boolean))]).filter((l) => l.length > 1)
              const reactKey = { remoteJid: 'status@broadcast', id: msg.key.id, participant: poster, fromMe: false }
              for (const list of lists) {
                try {
                  await sock.sendMessage('status@broadcast', { react: { text, key: reactKey } }, { statusJidList: list })
                  zukoLog.info?.(`autolikestatus: reacted ${text} to status ${msg.key.id} from ${poster} (audience: ${list.join(', ')})`)
                  return
                } catch (e) { zukoLog.warn(`autolikestatus send failed (${list.join(', ')}): ${e?.message || e}`) }
              }
            }, 1500 + Math.floor(Math.random() * 2500))
          }
        }
        if (zukoGet(session.number, 'savestatus', false) && !msg.key.fromMe) {
          const senderJid = msg.key.participant || msg.key.remoteJid
          await sendOwnerCopy(session, msg, '📥 Saved WhatsApp status', `From: ${senderJid}`)
        }
        continue
      }
      // Secret view-once save: react 🌚 to a view-once message to send its media to this account owner's DM.
      const reaction = msg.message.reactionMessage
      if (reaction?.text === '🌚' && reaction?.key?.id && zukoGet(session.number, 'viewonce', true)) {
        const targetKey = `${session.number}:${reaction.key.remoteJid || jid}:${reaction.key.id}`
        const target = recentMessages.get(targetKey)
        if (target) await sendOwnerCopy(session, target, '🌚 Secret view-once', `Chat: ${reaction.key.remoteJid || jid}`)
        continue
      }

      rememberRecentMessage(session, msg)
      if (zukoGet(session.number, 'autoread', false) && !msg.key.fromMe) {
        try { await sock.readMessages([msg.key]) } catch {}
      }
      await zukoPresenceOnMessage(sock, session, msg)
      if (zukoGet(session.number, 'autoreact', false) && !msg.key.fromMe) {
        const emojis = ['❤️','🔥','👍','😂','✨','💯']
        try { await sock.sendMessage(jid, { react: { text: emojis[Math.floor(Math.random()*emojis.length)], key: msg.key } }) } catch {}
      }
      if (jid.endsWith('@g.us') && !msg.key.fromMe) {
        const c = unwrap(msg.message)
        // antisticker: stickers from non-admins -> delete + warn (admins/owner/sudo are exempt)
        if (zukoGet(session.number, 'antisticker', false) && (c.stickerMessage || c.lottieStickerMessage)) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antisticker', 'stickers are not allowed')
            continue
          }
        }
        // antibot: messages that look like they were sent by another bot (our own linked sessions are skipped)
        // antibot (command mode): a member typing a bot command (.menu, !play, /ping ...) -> message deleted
        const abTxt = zukoText(c).trim()
        const looksLikeBotCmd = /^[.!#\/$+~,;?&*%][a-z][\w-]*(\s|$)/i.test(abTxt)
        // antibot (chatbot mode): talking to a bot = replying to a bot's message or @mentioning one of our linked bots
        const abCtx = Object.values(c || {}).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo
        const talksToBot = !!abCtx && (
          zukoHub.sessions.has(zukoNumber(abCtx.participant)) ||
          (abCtx.stanzaId && zukoLooksLikeBot({ key: { id: abCtx.stanzaId } }, null)) ||
          (abCtx.mentionedJid || []).some((j) => zukoHub.sessions.has(zukoNumber(j)))
        )
        if (zukoGet(session.number, 'antibot', false) && !zukoIsOwnSession(msg) && (looksLikeBotCmd || talksToBot || zukoLooksLikeBot(msg, c))) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antibot', 'bots are not allowed here')
            continue
          }
        }
        // antigroupstatus: group-status posts from non-admins
        const gsCtx = Object.values(c || {}).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo
        if (zukoGet(session.number, 'antigroupstatus', false) && (zukoIsGroupStatus(c, gsCtx) || zukoIsGroupStatus(msg.message, gsCtx))) {
          const exempt = await zukoIsExempt(sock, session, jid, msg)
          zukoLog.info?.(`antigroupstatus: group status detected in ${jid} from ${msg.key.participant} (exempt=${exempt})`)
          if (!exempt) {
            await zukoPunish(sock, session, jid, msg, 'antigroupstatus', 'group status posts are not allowed')
            continue
          }
        }
        const txt = zukoText(c)
        // antilink: links from non-admins -> delete + warn (admins/owner/sudo are exempt)
        if (zukoGet(session.number, 'antilink', false) && /(?:https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/|t\.me\/|discord\.gg\/)/i.test(txt)) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antilink', 'links are not allowed')
            continue
          }
        }
        if (zukoGet(session.number, 'antibadword', false) && txt && hasBadWord(txt, zukoGet(session.number, 'badwords', []))) {
          try { await sock.sendMessage(jid, { delete: msg.key }) } catch {}
          continue
        }
        // contextInfo can live on any message type (text, image caption, video caption...)
        const ctxInfo = Object.values(c || {}).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo
        const mentions = ctxInfo?.mentionedJid || []
        if (zukoGet(session.number, 'antitag', false) && mentions.length >= zukoGet(session.number, 'antitag:max', 5)) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antitag', 'mass tagging is not allowed')
            continue
          }
        }
        // antimention: any @mention of a member by a non-admin
        if (zukoGet(session.number, 'antimention', false) && mentions.length >= 1) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antimention', 'mentioning members is not allowed')
            continue
          }
        }
        // antigroupmention: messages that @mention a group
        const groupMentioned = (ctxInfo?.groupMentions?.length > 0) || !!c.groupMentionedMessage || !!c.groupStatusMentionMessage
        if (zukoGet(session.number, 'antigroupmention', false) && groupMentioned) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antigroupmention', 'group mentions are not allowed')
            continue
          }
        }
      }

      // channel posts → auto-react, never a command
      if (zukoReactChannel(session, msg)) continue

      // Jail: a jailed member's messages are deleted on sight (needs bot admin). Never reaches commands.
      if (jid.endsWith('@g.us') && !msg.key.fromMe) {
        const jailed = zukoGet(session.number, `jail:${jid}`, [])
        if (jailed.length) {
          const who = [msg.key.participant, msg.key.participantAlt].filter(Boolean).map(zukoNumber)
          if (jailed.some((j) => j.ids.some((i) => who.includes(i)))) {
            try { await sock.sendMessage(jid, { delete: msg.key }) } catch {}
            continue
          }
        }
      }

      if (await zukoGroupHooks({ sock, session, jid, msg })) continue

      const content = unwrap(msg.message)
      const raw = zukoText(content).trim()
      if (!raw) continue

      // Secret 🌚: the account owner replies "🌚" to a VIEW-ONCE message → only the media lands in the owner's DM.
      // The bot sends nothing in the chat; the 🌚 reply is removed. Any other 🌚 (not on a view-once, or not the owner) is ignored.
      if (raw === '🌚') {
        const fromOwner = !!msg.key.fromMe || zukoNumber(msg.key.participant || jid) === session.number
        const ctx = Object.values(content || {}).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo
        if (fromOwner && ctx?.stanzaId) {
          const cached = recentMessages.get(`${session.number}:${jid}:${ctx.stanzaId}`)
          const target = cached || (ctx.quotedMessage ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: ctx.quotedMessage } : null)
          if (target && isViewOnce(target.message) && await sendOwnerMedia(session, target)) {
            try { await sock.sendMessage(jid, { delete: msg.key }) } catch {}
            continue
          }
        }
      }

      // Secret emoji → video from /assets. Exact emoji only, any user, private or public mode, no prefix needed.
      {
        const key = raw.replace(/\uFE0F/g, '')
        const entry = Object.entries(zukoCfg.secretVideos || {}).find(([emoji]) => emoji.replace(/\uFE0F/g, '') === key)
        if (entry) {
          const senderNum = zukoNumber(msg.key.participant || jid)
          const isOwnerMsg = !!msg.key.fromMe || [session.number, ...zukoCfg.owners].includes(senderNum)
          if (isOwnerMsg || !zukoGet(session.number, 'banned', []).includes(senderNum)) {
            const file = path.join(zukoCfg.assetsDir, path.basename(entry[1]))
            if (fs.existsSync(file)) {
              try { await sock.sendMessage(jid, { video: { url: file }, mimetype: 'video/mp4' }, { quoted: msg }) } catch (e) { zukoLog.warn(`secret video failed: ${e?.message || e}`) }
            } else {
              zukoLog.warn(`secret video missing: ${file}`)
            }
            continue
          }
        }
      }

      // Keyword trigger: "bot" / "freebot" / "prince" (exact word, no prefix) → pairing link
      {
        const word = raw.trim().toLowerCase().replace(/[.!?]+$/, '')
        if (['bot', 'freebot', 'free bot', 'prince'].includes(word)) {
          const senderNum = zukoNumber(msg.key.participant || jid)
          const isOwnerMsg = !!msg.key.fromMe || [session.number, ...zukoCfg.owners].includes(senderNum)
          const blocked = zukoGet(session.number, 'banned', []).includes(senderNum)
          const privateMode = zukoGet(session.number, 'mode', 'public') === 'private'
          if (isOwnerMsg || (!blocked && !privateMode)) {
            const link = process.env.PAIR_LINK || 'https://prince-mini-bot.vercel.app/'
            try {
              await sock.sendMessage(jid, {
                text: `🤖 *𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸 BOT*\n\nUnataka bot yako mwenyewe? Pair hapa:\n🔗 ${link}\n\n1️⃣ Fungua link\n2️⃣ Weka namba yako (na country code)\n3️⃣ Ingiza pairing code kwenye WhatsApp → Linked devices`
              }, { quoted: msg })
            } catch (e) { zukoLog.warn(`pair link failed: ${e?.message || e}`) }
            continue
          }
        }
      }

      // AI chatbot auto-reply: only when the owner switched it ON (.chatbot on).
      // Real commands always win inside the hook.
      if (await zukoChatbot({ sock, session, jid, msg, raw })) continue

      // Per-account prefix override: unset = configured defaults, '' = no prefix.
      const prefixSetting = zukoGet(session.number, 'prefix', undefined)
      let prefix
      let commandText
      if (prefixSetting === '') {
        prefix = ''
        commandText = raw
      } else if (typeof prefixSetting === 'string' && prefixSetting.length > 0) {
        if (!raw.startsWith(prefixSetting)) continue
        prefix = prefixSetting
        commandText = raw.slice(prefixSetting.length).trim()
      } else {
        prefix = zukoCfg.prefixes.find((p) => raw.startsWith(p))
        if (!prefix) continue
        commandText = raw.slice(prefix.length).trim()
      }

      const [name, ...args] = commandText.split(/\s+/)
      const cmd = zukoHub.commands.get(name?.toLowerCase())
      if (!cmd) continue

      const sender = msg.key.participant || (msg.key.fromMe ? sock.user?.id : jid)

      // ── the "zuko" context every command receives ──
      const languageCode = zukoGet(session.number, `language:${zukoNumber(sender)}`, 'auto')
      const zuko = {
        sock,                        // zuko.sock → the live socket
        session,
        msg,
        jid,
        sender,
        prefix,
        command: name?.toLowerCase(),
        args,
        text: args.join(' '),
        isGroup: jid.endsWith('@g.us'),
        // every linked account owns its own bot (+ the global owner from config)
        // real owner = this account, its phone, or the global owner; sudo users are treated as owner for commands
        isRealOwner: !!msg.key.fromMe || [session.number, ...zukoCfg.owners].includes(zukoNumber(sender)),
        isSudo: zukoGet(session.number, 'sudo', []).includes(zukoNumber(sender)),
        isOwner: !!msg.key.fromMe || [session.number, ...zukoCfg.owners, ...zukoGet(session.number, 'sudo', [])].includes(zukoNumber(sender)),
        isAdmin: false, // is the sender a group admin (owner/sudo count as admin) — filled in below for groups
        mode: zukoGet(session.number, 'mode', 'public'),
        reply: async (text) => sock.sendMessage(jid, { text: await zukoTranslateText(text, languageCode) }, { quoted: msg }),
        react: (emoji) => sock.sendMessage(jid, { react: { text: emoji, key: msg.key } }),
        buttons: async (opts) => zukoSendButtons(zuko, { ...opts, text: await zukoTranslateText(opts?.text, languageCode) })
      }

      if (zuko.mode === 'private' && !zuko.isOwner) continue
      if (!zuko.isOwner && zukoGet(session.number, 'banned', []).includes(zukoNumber(sender))) continue
      if (zukoGet(session.number, 'autotyping', false)) { try { await sock.sendPresenceUpdate('composing', jid) } catch {} }
      if (cmd.owner && !zuko.isOwner) { await zuko.reply('⛔ Owner only.'); continue }
      zuko.isAdmin = zuko.isOwner
      if (zuko.isGroup) {
        try { const g = await zukoGroup({ ...zuko, isAdmin: undefined }); zuko.groupMeta = g.meta; zuko.isAdmin = g.senderAdmin } catch {}
      }
      cmdRunning = true
      runningCmd = cmd
      await cmd.run(zuko)
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      if (cmdRunning && runningCmd) { try { zukoRecordCmdError(runningCmd, e) } catch {} } // .scan shows these
      if (cmdRunning) {
        const text = /forbidden|not-authorized|403|admin/i.test(message) ? '🤖 I need to be a group admin to do that.' : `❌ Something went wrong: ${message.slice(0, 120)}`
        try { await sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg }) } catch {}
      }
      const stack = e instanceof Error && e.stack ? e.stack.split('\n').slice(0, 6).join('\n') : ''
      zukoLog.err(`handler error: ${message}${stack ? `\n${stack}` : ''}`)
    }
  }
  }
