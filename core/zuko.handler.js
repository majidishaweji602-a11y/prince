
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
import { zukoPresenceOnMessage } from '../lib/zuko.presence.js'
import { antibugScan } from '../commands/antibug.js'
import { zukoChatbot } from '../lib/zuko.chatbot.js'
import fs from 'node:fs'
import path from 'node:path'

// Peel ephemeral / view-once / edited wrappers.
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
  if (flow) {
    try { return JSON.parse(flow).id || '' } catch {}
  }
  return ''
}

const BACKSLASH_SPECIALS = /[.*+?^${}()|[\]\\]/g

function hasBadWord(text, words) {
  const t = text.toLowerCase()
  return words.some((w) => {
    const esc = w.replace(BACKSLASH_SPECIALS, '\\$&')
    return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}($|[^\\p{L}\\p{N}])`, 'u').test(t)
  })
}

const recentMessages = globalThis.__zukoRecentMessages ??= new Map()
const mediaType = (m) => m && Object.keys(m).find(k => /^(image|video|audio|sticker|document)Message$/.test(k))

const unwrapViewOnce = (m) => {
  let cur = m
  for (let i = 0; i < 5 && cur; i++) {
    const inner = cur.viewOnceMessage?.message ||
      cur.viewOnceMessageV2?.message ||
      cur.viewOnceMessageV2Extension?.message ||
      cur.ephemeralMessage?.message
    if (!inner) break
    cur = inner
  }
  return cur
}

// Text of a message (plain, caption, button/list reply) — used by antidelete.
function messageText(content) {
  const m = unwrapViewOnce(content || {})
  return m?.conversation ||
    m?.extendedTextMessage?.text ||
    m?.imageMessage?.caption ||
    m?.videoMessage?.caption ||
    m?.documentMessage?.caption ||
    m?.buttonsResponseMessage?.selectedDisplayText ||
    m?.listResponseMessage?.title || ''
}

// antidelete: bring a deleted message back — to the owner's DM (mode "dm") or into the same chat (mode "chat").
async function sendDeletedCopy(session, cached, chatJid) {
  const sock = session.sock
  const mode = zukoGet(session.number, 'antidelete:mode', 'chat') // same default the .antidelete command shows
  const dest = mode === 'chat' ? chatJid : `${session.number}@s.whatsapp.net`

  const inner = unwrapViewOnce(cached?.message || {})
  if (!inner || inner.protocolMessage || inner.reactionMessage) return

  const rawSender = cached.key?.participant || chatJid
  const sender = String(rawSender).endsWith('@lid') && cached.key?.participantAlt
    ? cached.key.participantAlt
    : rawSender
  const mentions = [rawSender]
  const num = zukoNumber(sender)
  const text = messageText(cached.message)

  let where = ''
  if (mode !== 'chat') {
    if (chatJid.endsWith('@g.us')) {
      let subject = chatJid
      try { subject = (await sock.groupMetadata(chatJid)).subject || chatJid } catch {}
      where = `\n💬 ${subject}`
    } else {
      where = '\n💬 Private chat'
    }
  }
  const head = `🗑️ *Deleted message*\n👤 @${num}${where}`
  const body = text ? `\n\n${text}` : ''

  try {
    const t = mediaType(inner)
    if (!t) {
      await sock.sendMessage(dest, { text: head + (body || '\n\n(unsupported message type)'), mentions })
      return
    }

    const { downloadContentFromMessage } = await import('@rennzsync/baileys')
    const stream = await downloadContentFromMessage(inner[t], t.replace('Message', '').toLowerCase())
    const chunks = []
    for await (const c of stream) chunks.push(c)
    const buffer = Buffer.concat(chunks)
    const caption = head + body

    if (t === 'imageMessage') await sock.sendMessage(dest, { image: buffer, caption, mentions })
    else if (t === 'videoMessage') await sock.sendMessage(dest, { video: buffer, caption, mimetype: inner[t].mimetype || 'video/mp4', mentions })
    else if (t === 'documentMessage') await sock.sendMessage(dest, { document: buffer, mimetype: inner[t].mimetype, fileName: inner[t].fileName || 'deleted-file', caption, mentions })
    else {
      await sock.sendMessage(dest, { text: head, mentions })
      if (t === 'audioMessage') await sock.sendMessage(dest, { audio: buffer, mimetype: inner[t].mimetype || 'audio/mpeg', ptt: !!inner[t].ptt })
      else if (t === 'stickerMessage') await sock.sendMessage(dest, { sticker: buffer })
    }
  } catch (e) {
    zukoLog.warn(`antidelete failed: ${e.message}`)
    try { await sock.sendMessage(dest, { text: head + body + '\n\n(media could not be recovered)', mentions }) } catch {}
  }
}

async function sendOwnerCopy(session, original, title, body) {
  const sock = session.sock
  const ownerJid = `${session.number}@s.whatsapp.net`

  try {
    const content = original?.message || {}
    const m = content.ephemeralMessage?.message ||
      content.viewOnceMessageV2?.message ||
      content.viewOnceMessage?.message || content

    const t = mediaType(m)
    await sock.sendMessage(ownerJid, { text: `${title}\n${body}` })

    if (t) {
      const { downloadContentFromMessage } = await import('@rennzsync/baileys')
      const stream = await downloadContentFromMessage(
        m[t],
        t.replace('Message', '').toLowerCase()
      )

      const chunks = []
      for await (const c of stream) chunks.push(c)
      const buffer = Buffer.concat(chunks)

      const payload = t === 'imageMessage'
        ? { image: buffer, caption: m[t].caption || title }
        : t === 'videoMessage'
          ? { video: buffer, caption: m[t].caption || title }
          : t === 'audioMessage'
            ? { audio: buffer, mimetype: m[t].mimetype || 'audio/mpeg' }
            : t === 'stickerMessage'
              ? { sticker: buffer }
              : {
                  document: buffer,
                  mimetype: m[t].mimetype,
                  fileName: m[t].fileName || 'deleted-media'
                }

      await sock.sendMessage(ownerJid, payload)
    }
  } catch (e) {
    zukoLog.warn(`owner archive failed: ${e.message}`)
  }
}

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

async function sendOwnerMedia(session, original) {
  try {
    const m = unwrapViewOnce(original?.message || {})
    const t = mediaType(m)
    if (!t) return false

    const { downloadContentFromMessage } = await import('@rennzsync/baileys')
    const stream = await downloadContentFromMessage(
      m[t],
      t.replace('Message', '').toLowerCase()
    )

    const chunks = []
    for await (const c of stream) chunks.push(c)
    const buffer = Buffer.concat(chunks)

    const cap = m[t].caption ? { caption: m[t].caption } : {}
    const payload =
      t === 'imageMessage' ? { image: buffer, ...cap } :
      t === 'videoMessage' ? { video: buffer, ...cap } :
      t === 'audioMessage' ? { audio: buffer, mimetype: m[t].mimetype || 'audio/mpeg', ptt: !!m[t].ptt } :
      t === 'stickerMessage' ? { sticker: buffer } :
      { document: buffer, mimetype: m[t].mimetype, fileName: m[t].fileName || 'file' }

    await session.sock.sendMessage(`${session.number}@s.whatsapp.net`, payload)
    return true
  } catch (e) {
    zukoLog.warn(`secret vv failed: ${e.message}`)
    return false
  }
}

// Status actions are tracked separately so a failed action can be retried.
const statusCompleted = globalThis.__princeStatusCompleted ??= new Set()
const statusPending = globalThis.__princeStatusPending ??= new Set()

export async function zukoHandle(session, upsert) {
  // Cache incoming messages for media commands.
  for (const m of upsert.messages || []) {
    if (m?.message && m.key?.id && m.key.remoteJid && m.key.remoteJid !== 'status@broadcast') {
      const k = `${session.number}:${m.key.remoteJid}:${m.key.id}`
      recentMessages.delete(k)
      recentMessages.set(k, m)

      if (recentMessages.size > 2000) {
        recentMessages.delete(recentMessages.keys().next().value)
      }
    }
  }

  const freshStatus = upsert.type === 'append' && (upsert.messages || []).some((m) =>
    m?.key?.remoteJid === 'status@broadcast' &&
    !m.key.fromMe &&
    (Date.now() / 1000 - Number(m.messageTimestamp || 0)) < 600
  )

  if (upsert.type !== 'notify' && !freshStatus) return

  const { sock } = session

  for (const msg of upsert.messages || []) {
    let cmdRunning = false
    let runningCmd = null

    try {
      if (!msg?.message || !msg.key) continue

      const jid = msg.key.remoteJid
      if (!jid) continue

      if (!msg.key.fromMe && (await antibugScan(session, msg))) continue

      const protocol = msg.message.protocolMessage

      if (protocol?.key && (
        ['REVOKE', 'MESSAGE_EDIT'].includes(String(protocol.type)) ||
        protocol.type === 0 ||
        protocol.type === 14
      )) {
        const oldKey = protocol.key
        // WhatsApp sometimes omits protocol.key.remoteJid, or sends the phone-number form while the chat was cached
        // under its LID (private chats). Try every chat id we know, then fall back to a lookup by message id.
        const tryChats = [...new Set([oldKey.remoteJid, jid, msg.key.remoteJidAlt, oldKey.remoteJidAlt].filter(Boolean))]
        let cached
        for (const c of tryChats) { cached = recentMessages.get(`${session.number}:${c}:${oldKey.id}`); if (cached) break }
        if (!cached && oldKey.id) {
          const prefix = `${session.number}:`, suffix = `:${oldKey.id}`
          for (const k of recentMessages.keys()) { if (k.startsWith(prefix) && k.endsWith(suffix)) { cached = recentMessages.get(k); break } }
        }
        const deletedChat = cached?.key?.remoteJid || oldKey.remoteJid || jid

        if (
          (protocol.type === 'REVOKE' || protocol.type === 0) &&
          zukoGet(session.number, 'antidelete', false) &&
          cached
        ) {
          if (!cached.key?.fromMe) await sendDeletedCopy(session, cached, deletedChat)
        }

        if (protocol.type === 'MESSAGE_EDIT' && zukoGet(session.number, 'antiedit', false)) {
          await sendOwnerCopy(session, msg, '✏️ Edited message (new version)', `Chat: ${oldKey.remoteJid}`)
          if (cached) {
            await sendOwnerCopy(session, cached, '✏️ Edited message (previous version)', `Chat: ${oldKey.remoteJid}`)
          }
        }
        continue
      }

      // ================= STATUS VIEW / LIKE =================
      if (jid === 'status@broadcast') {
        const both = zukoGet(session.number, 'autostatusreact', false)
        const doLike = both || zukoGet(session.number, 'autolikestatus', false)
        const doView = doLike || zukoGet(session.number, 'autoviewstatus', false)
        const poster = msg.key.participant || msg.participant || msg.key.participantAlt || msg.key.participantPn
        zukoLog.info?.(`status seen: id=${msg.key.id} from=${poster || 'UNKNOWN'} fromMe=${!!msg.key.fromMe} view=${doView} like=${doLike} type=${upsert.type}`)

        if (doView && !msg.key.fromMe && msg.key.id && poster) {
          const dedupe = `${session.number}:${msg.key.id}`
          const viewKey = `${dedupe}:view`
          const likeKey = `${dedupe}:like`

          if (!statusPending.has(dedupe)) {
            const needsView = !statusCompleted.has(viewKey)
            const needsLike = doLike && !statusCompleted.has(likeKey)

            if (needsView || needsLike) {
              statusPending.add(dedupe)

              if (statusCompleted.size > 4000) {
                statusCompleted.delete(statusCompleted.values().next().value)
              }

              const emojis = zukoGet(
                session.number,
                'autostatusreact:emojis',
                ['❤️', '🔥', '😍', '💯', '✨', '👏', '😂', '🙌']
              )

              const reactionText = emojis[Math.floor(Math.random() * emojis.length)]

              setTimeout(async () => {
                try {
                  // VIEW
                  if (needsView) {
                    let viewed = false

                    try {
                      // On LID-migrated accounts WhatsApp may reject a status receipt addressed with one form of the
                      // poster's id (error 479, Baileys issues #2931/#2794). Send the read receipt for every known
                      // form of the poster (LID and phone number); the extra one is harmless.
                      const posters = [...new Set([
                        poster,
                        msg.key.participantAlt,
                        msg.key.participantPn,
                        msg.participantAlt
                      ].filter(Boolean))]

                      for (const who of posters) {
                        await sock.sendReceipt('status@broadcast', who, [msg.key.id], 'read')
                      }
                      zukoLog.info?.(`autoviewstatus: read receipt sent for ${msg.key.id} as ${posters.join(' + ')}`)
                      viewed = true
                    } catch (e) {
                      zukoLog.warn(`autoviewstatus receipt failed: ${e?.message || e}`)
                    }

                    if (!viewed) {
                      try {
                        await sock.readMessages([msg.key])
                        viewed = true
                      } catch (e) {
                        zukoLog.warn(`autoviewstatus readMessages failed: ${e?.message || e}`)
                      }
                    }

                    if (viewed) statusCompleted.add(viewKey)

                    zukoLog.info?.(
                      `autoviewstatus: ${viewed ? 'viewed' : 'FAILED to view'} status ${msg.key.id}`
                    )
                  }

                  // LIKE
                  if (needsLike) {
                    const bare = (j) => j
                      ? `${String(j).split('@')[0].split(':')[0]}@${String(j).split('@')[1] || 's.whatsapp.net'}`
                      : null

                    const own = `${session.number}@s.whatsapp.net`
                    let posterPn = [
                      msg.key.participantAlt,
                      poster
                    ].find((j) => j && j.endsWith('@s.whatsapp.net'))

                    if (!posterPn && poster.endsWith('@lid')) {
                      try {
                        posterPn = await sock.signalRepository?.lidMapping?.getPNForLID?.(poster)
                      } catch (e) {
                        zukoLog.warn(`LID mapping failed: ${e?.message || e}`)
                      }
                    }

                    const posterLid = poster.endsWith('@lid') ? poster : null
                    const ownLid = bare(sock.user?.lid)

                    const lists = [
                      [bare(posterPn), own],
                      [bare(posterPn), bare(posterLid), own, ownLid],
                      [bare(posterLid), ownLid, own]
                    ]
                      .map((l) => [...new Set(l.filter(Boolean))])
                      .filter((l) => l.length > 1)

                    const reactKey = {
                      remoteJid: 'status@broadcast',
                      id: msg.key.id,
                      participant: poster,
                      fromMe: false
                    }

                    let liked = false

                    // sendMessage resolves once the stanza is written; WhatsApp can still reject it afterwards with
                    // <ack error="400"/>. Wait briefly and look at the rejection recorded by the socket's ack listener.
                    const rejectedAfter = async (sent) => {
                      const id = sent?.key?.id
                      if (!id) return null
                      await new Promise((r) => setTimeout(r, 2500))
                      return globalThis.__zukoAckErrors?.get(id) || null
                    }

                    for (const list of lists) {
                      try {
                        const sent = await sock.sendMessage(
                          'status@broadcast',
                          { react: { text: reactionText, key: reactKey } },
                          { statusJidList: list }
                        )
                        const err = await rejectedAfter(sent)
                        if (err) {
                          zukoLog.warn(`autolikestatus: broadcast reaction rejected (error ${err}), trying next route`)
                          continue
                        }
                        liked = true
                        break
                      } catch (e) {
                        zukoLog.warn(
                          `autolikestatus send failed: ${e?.message || e}`
                        )
                      }
                    }

                    // Fallback: send the reaction straight to the person who posted the status.
                    if (!liked) {
                      for (const target of [...new Set([bare(posterPn), posterLid].filter(Boolean))]) {
                        try {
                          const sent = await sock.sendMessage(target, { react: { text: reactionText, key: reactKey } })
                          const err = await rejectedAfter(sent)
                          if (err) {
                            zukoLog.warn(`autolikestatus: direct reaction to ${target} rejected (error ${err})`)
                            continue
                          }
                          liked = true
                          zukoLog.info?.(`autolikestatus: reacted via direct message to ${target}`)
                          break
                        } catch (e) {
                          zukoLog.warn(`autolikestatus direct send failed: ${e?.message || e}`)
                        }
                      }
                    }

                    if (liked) statusCompleted.add(likeKey)

                    zukoLog.info?.(
                      `autolikestatus: ${liked ? 'reacted' : 'FAILED to react'} status ${msg.key.id}`
                    )
                  }
                } finally {
                  // Failed actions remain eligible for retry on a later status event.
                  statusPending.delete(dedupe)
                }
              }, 1500 + Math.floor(Math.random() * 2500))
            }
          }
        }

        if (zukoGet(session.number, 'savestatus', false) && !msg.key.fromMe) {
          const senderJid = msg.key.participant || msg.key.remoteJid
          await sendOwnerCopy(
            session,
            msg,
            '📥 Saved WhatsApp status',
            `From: ${senderJid}`
          )
        }
        continue
      }
      // =============== END STATUS VIEW / LIKE ===============

      const reaction = msg.message.reactionMessage

      if (
        reaction?.text === '🌚' &&
        reaction?.key?.id &&
        zukoGet(session.number, 'viewonce', true)
      ) {
        const targetKey = `${session.number}:${reaction.key.remoteJid || jid}:${reaction.key.id}`
        const target = recentMessages.get(targetKey)

        if (target) {
          await sendOwnerCopy(
            session,
            target,
            '🌚 Secret view-once',
            `Chat: ${reaction.key.remoteJid || jid}`
          )
        }
        continue
      }

      const cacheKey = `${session.number}:${jid}:${msg.key.id}`
      recentMessages.set(cacheKey, msg)

      if (recentMessages.size > 2000) {
        recentMessages.delete(recentMessages.keys().next().value)
      }

      if (zukoGet(session.number, 'autoread', false) && !msg.key.fromMe) {
        try { await sock.readMessages([msg.key]) } catch {}
      }

      await zukoPresenceOnMessage(sock, session, msg)

      if (zukoGet(session.number, 'autoreact', false) && !msg.key.fromMe) {
        const emojis = ['❤️', '🔥', '👍', '😂', '✨', '💯']
        try {
          await sock.sendMessage(jid, {
            react: { text: emojis[Math.floor(Math.random() * emojis.length)], key: msg.key }
          })
        } catch {}
      }

      if (jid.endsWith('@g.us') && !msg.key.fromMe) {
        const c = unwrap(msg.message)

        if (zukoGet(session.number, 'antisticker', false) && (c.stickerMessage || c.lottieStickerMessage)) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antisticker', 'stickers are not allowed')
            continue
          }
        }

        const abTxt = zukoText(c).trim()
        const looksLikeBotCmd = /^[.!#\/$+~,;?&*%][a-z][\w-]*(\s|$)/i.test(abTxt)

        const abCtx = Object.values(c || {}).find(
          (v) => v && typeof v === 'object' && v.contextInfo
        )?.contextInfo

        const talksToBot = !!abCtx && (
          zukoHub.sessions.has(zukoNumber(abCtx.participant)) ||
          (abCtx.stanzaId && zukoLooksLikeBot({ key: { id: abCtx.stanzaId } }, null)) ||
          (abCtx.mentionedJid || []).some((j) => zukoHub.sessions.has(zukoNumber(j)))
        )

        if (zukoGet(session.number, 'antibot', false) && (
          looksLikeBotCmd || talksToBot || zukoLooksLikeBot(msg, c)
        )) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antibot', 'bots are not allowed here')
            continue
          }
        }

        const gsCtx = Object.values(c || {}).find(
          (v) => v && typeof v === 'object' && v.contextInfo
        )?.contextInfo

        if (
          zukoGet(session.number, 'antigroupstatus', false) &&
          (zukoIsGroupStatus(c, gsCtx) || zukoIsGroupStatus(msg.message, gsCtx))
        ) {
          const exempt = await zukoIsExempt(sock, session, jid, msg)
          zukoLog.info?.(`antigroupstatus: group status detected in ${jid} from ${msg.key.participant} (exempt=${exempt})`)

          if (!exempt) {
            await zukoPunish(sock, session, jid, msg, 'antigroupstatus', 'group status posts are not allowed')
            continue
          }
        }

        const txt = zukoText(c)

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

        const ctxInfo = Object.values(c || {}).find(
          (v) => v && typeof v === 'object' && v.contextInfo
        )?.contextInfo

        const mentions = ctxInfo?.mentionedJid || []

        if (zukoGet(session.number, 'antitag', false) && mentions.length >= zukoGet(session.number, 'antitag:max', 5)) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antitag', 'mass tagging is not allowed')
            continue
          }
        }

        if (zukoGet(session.number, 'antimention', false) && mentions.length >= 1) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antimention', 'mentioning members is not allowed')
            continue
          }
        }

        const groupMentioned =
          (ctxInfo?.groupMentions?.length > 0) ||
          !!c.groupMentionedMessage ||
          !!c.groupStatusMentionMessage

        if (zukoGet(session.number, 'antigroupmention', false) && groupMentioned) {
          if (!(await zukoIsExempt(sock, session, jid, msg))) {
            await zukoPunish(sock, session, jid, msg, 'antigroupmention', 'group mentions are not allowed')
            continue
          }
        }
      }

      if (zukoReactChannel(session, msg)) continue

      if (jid.endsWith('@g.us') && !msg.key.fromMe) {
        const jailed = zukoGet(session.number, `jail:${jid}`, [])

        if (jailed.length) {
          const who = [msg.key.participant, msg.key.participantAlt]
            .filter(Boolean)
            .map(zukoNumber)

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

      if (raw === '🌚') {
        const fromOwner = !!msg.key.fromMe ||
          zukoNumber(msg.key.participant || jid) === session.number

        const ctx = Object.values(content || {}).find(
          (v) => v && typeof v === 'object' && v.contextInfo
        )?.contextInfo

        if (fromOwner && ctx?.stanzaId) {
          const cached = recentMessages.get(`${session.number}:${jid}:${ctx.stanzaId}`)
          const target = cached || (
            ctx.quotedMessage
              ? {
                  key: {
                    remoteJid: jid,
                    id: ctx.stanzaId,
                    participant: ctx.participant
                  },
                  message: ctx.quotedMessage
                }
              : null
          )

          if (target && isViewOnce(target.message) && await sendOwnerMedia(session, target)) {
            try { await sock.sendMessage(jid, { delete: msg.key }) } catch {}
            continue
          }
        }
      }

      {
        const key = raw.replace(/\uFE0F/g, '')
        const entry = Object.entries(zukoCfg.secretVideos || {}).find(
          ([emoji]) => emoji.replace(/\uFE0F/g, '') === key
        )

        if (entry) {
          const senderNum = zukoNumber(msg.key.participant || jid)
          const isOwnerMsg = !!msg.key.fromMe ||
            [session.number, ...zukoCfg.owners].includes(senderNum)

          if (isOwnerMsg || !zukoGet(session.number, 'banned', []).includes(senderNum)) {
            const file = path.join(zukoCfg.assetsDir, path.basename(entry[1]))

            if (fs.existsSync(file)) {
              try {
                await sock.sendMessage(jid, {
                  video: { url: file },
                  mimetype: 'video/mp4'
                }, { quoted: msg })
              } catch (e) {
                zukoLog.warn(`secret video failed: ${e?.message || e}`)
              }
            } else {
              zukoLog.warn(`secret video missing: ${file}`)
            }
            continue
          }
        }
      }

      {
        const word = raw.trim().toLowerCase().replace(/[.!?]+$/, '')

        if (['bot', 'freebot', 'free bot', 'prince'].includes(word)) {
          const senderNum = zukoNumber(msg.key.participant || jid)
          const isOwnerMsg = !!msg.key.fromMe ||
            [session.number, ...zukoCfg.owners].includes(senderNum)

          const blocked = zukoGet(session.number, 'banned', []).includes(senderNum)
          const privateMode = zukoGet(session.number, 'mode', 'public') === 'private'

          if (isOwnerMsg || (!blocked && !privateMode)) {
            const link = process.env.PAIR_LINK || 'https://prince-mini-bot.vercel.app/'

            try {
              await sock.sendMessage(jid, {
                text: `🤖 *𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸 BOT*\n\nUnataka bot yako mwenyewe? Pair hapa:\n🔗 ${link}\n\n1️⃣ Fungua link\n2️⃣ Weka namba yako (na country code)\n3️⃣ Ingiza pairing code kwenye WhatsApp → Linked devices`
              }, { quoted: msg })
            } catch (e) {
              zukoLog.warn(`pair link failed: ${e?.message || e}`)
            }
            continue
          }
        }
      }

      if (await zukoChatbot({ sock, session, jid, msg, raw })) continue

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
      zukoLog.info?.(`cmd: "${name}" known=${zukoHub.commands.has(name?.toLowerCase())} fromMe=${!!msg.key.fromMe} jid=${jid}`)
      const cmd = zukoHub.commands.get(name?.toLowerCase())
      if (!cmd) continue

      const sender = msg.key.participant || (msg.key.fromMe ? sock.user?.id : jid)

      const zuko = {
        sock,
        session,
        msg,
        jid,
        sender,
        prefix,
        command: name?.toLowerCase(),
        args,
        text: args.join(' '),
        isGroup: jid.endsWith('@g.us'),
        isRealOwner: !!msg.key.fromMe ||
          [session.number, ...zukoCfg.owners].includes(zukoNumber(sender)),
        isSudo: zukoGet(session.number, 'sudo', []).includes(zukoNumber(sender)),
        isOwner: !!msg.key.fromMe ||
          [session.number, ...zukoCfg.owners, ...zukoGet(session.number, 'sudo', [])].includes(zukoNumber(sender)),
        isAdmin: false,
        mode: zukoGet(session.number, 'mode', 'public'),
        reply: (text) => sock.sendMessage(jid, { text }, { quoted: msg }),
        react: (emoji) => sock.sendMessage(jid, {
          react: { text: emoji, key: msg.key }
        }),
        buttons: (opts) => zukoSendButtons(zuko, opts)
      }

      if (zuko.mode === 'private' && !zuko.isOwner) continue
      if (!zuko.isOwner && zukoGet(session.number, 'banned', []).includes(zukoNumber(sender))) continue
      if (zukoGet(session.number, 'autotyping', false)) {
        try { await sock.sendPresenceUpdate('composing', jid) } catch {}
      }

      if (cmd.owner && !zuko.isOwner) {
        await zuko.reply('⛔ Owner only.')
        continue
      }

      zuko.isAdmin = zuko.isOwner

      if (zuko.isGroup) {
        try {
          const g = await zukoGroup({ ...zuko, isAdmin: undefined })
          zuko.groupMeta = g.meta
          zuko.isAdmin = g.senderAdmin
        } catch {}
      }

      cmdRunning = true
      runningCmd = cmd
      await cmd.run(zuko)

    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)

      if (cmdRunning && runningCmd) {
        try { zukoRecordCmdError(runningCmd, e) } catch {}
      }

      if (cmdRunning) {
        const text = /forbidden|not-authorized|403|admin/i.test(message)
          ? '🤖 I need to be a group admin to do that.'
          : `❌ Something went wrong: ${message.slice(0, 120)}`

        try {
          await sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg })
        } catch {}
      }

      const stack = e instanceof Error && e.stack
        ? e.stack.split('\n').slice(0, 6).join('\n')
        : ''

      zukoLog.err(`handler error: ${message}${stack ? `\n${stack}` : ''}`)
    }
  }
}
