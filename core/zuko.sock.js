// ⟦ZUKO⟧ zuko.sock — builds and babysits one WhatsApp socket per linked number
import { zukoStartAlwaysOnline, zukoStopAlwaysOnline } from '../lib/zuko.presence.js'
import { zukoCard } from '../lib/zuko.frame.js'
import pino from 'pino'
import {
  zukoMakeSock, zukoKeyStore, zukoLatestVersion, zukoLatestWaWebVersion, ZukoDisconnect, ZukoBrowsers
} from './zuko.baileys.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoAuth, zukoIsRegistered, zukoIsLinked, zukoListNumbers, zukoDeleteAuth } from './zuko.auth.js'
import { zukoHub } from './zuko.hub.js'
import { zukoHandle, zukoHandleRevoke } from './zuko.handler.js'
import { zukoFollowChannels, zukoAutoJoinGroups } from './zuko.newsletter.js'
import { zukoSleep, zukoLog } from '../lib/zuko.utils.js'
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import fs from 'node:fs'
import { zukoSendButtons } from './zuko.buttons.js'
import { zukoUpdateNotice } from '../lib/zuko.updater.js'
import { zukoRequestPairingCode as zukoRunPairingCode } from './zuko.pairing-retry.js'

const logger = pino({ level: 'silent' })

// ── debug ring buffer (read it in the browser at /api/debug) ──
const mask = (n) => String(n).replace(/\d(?=\d{3})/g, '*')
function dbg(msg) {
  const buf = (zukoHub.debugLog ??= [])
  buf.push(`${new Date().toISOString().slice(11, 19)} ${msg}`)
  if (buf.length > 120) buf.shift()
  zukoLog.info('[pair-debug] ' + msg)
}

// Recent messages, so WhatsApp retry requests can be answered (getMessage) instead of
// leaving the other side stuck on "Waiting for this message".
const MSG_CACHE_MAX = 1500
const msgCache = new Map()
// Keep complete WebMessageInfo envelopes for .vv so media retry/re-upload
// has the original key, participant and view-once wrapper available.
const vvMessageCache = (globalThis.__zukoRecentMessages ??= new Map())
const VV_CACHE_MAX = 3000
function zukoRemember(msg, number) {
  const id = msg?.key?.id
  if (!id || !msg.message) return
  msgCache.delete(id)
  msgCache.set(id, msg.message)
  if (msgCache.size > MSG_CACHE_MAX) msgCache.delete(msgCache.keys().next().value)

  const jid = msg?.key?.remoteJid
  if (number && jid) {
    const cacheKey = `${number}:${jid}:${id}`
    vvMessageCache.delete(cacheKey)
    vvMessageCache.set(cacheKey, msg)
    while (vvMessageCache.size > VV_CACHE_MAX) {
      vvMessageCache.delete(vvMessageCache.keys().next().value)
    }
  }
}

// Minimal bounded FIFO cache with the get/set/del/flushAll shape Baileys expects.
// A separate cache exists per socket, so keep this small to avoid multiplying
// thousands of retry entries by the number of linked accounts.
const RETRY_CACHE_MAX = 500
function zukoRetryCache() {
  const m = new Map()
  return {
    get: (k) => m.get(k),
    set: (k, v) => {
      if (m.has(k)) m.delete(k)
      while (m.size >= RETRY_CACHE_MAX) m.delete(m.keys().next().value)
      m.set(k, v)
    },
    del: (k) => { m.delete(k) },
    flushAll: () => m.clear()
  }
}

// Welcome DM is re-sent to every linked user each 7 hours.
const WELCOME_EVERY_MS = 7 * 60 * 60 * 1000

// Welcome DM: sent on first link, then again every 7 hours to the owner's own chat the first time a number links successfully.
// Photo on top + info text + CHANNEL button at the bottom.
async function zukoWelcomeDm(session, sock) {
  const number = session.number
  const last = zukoGet(number, 'welcomeAt', 0)
  if (zukoGet(number, 'welcomed', false) && Date.now() - last < WELCOME_EVERY_MS) return
  zukoSet(number, 'welcomed', true) // mark first, so a quick reconnect can't send it twice
  zukoSet(number, 'welcomeAt', Date.now())
  await zukoSleep(3000)
  const p = zukoCfg.prefixes[0]
  const text = [
    '┌──❀──┐',
    '✿ *𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸* ✿',
    '└──❀──┘',
    '',
    '🌸 *Your bot is being activated* 🌸',
    '⏳ *It takes 03 minutes to activate.*',
    '',
    `✨ *After 03 minutes,* use the "${p}alive" command.`,
    '⚠️ If the bot does not activate:',
    '   ▸ Log out and re-link.',
    '',
    '━━━━━━━━━━━━━━━━━━',
    '',
    '⚙️ *Changing Settings:*',
    `➠ To change settings, use the "${p}settings" command.`,
    '',
    '➠ *When logging into the web:*',
    '   Enter your country code and phone number without the leading 0',
    '   (Ex: 255712345678)',
    '',
    '➠ To apply new settings to the bot:',
    '   ⏳ *It takes 03 minutes.*',
    '',
    '📢 You are joined to our channel & group automatically.',
    '   Tap Channel / Group below if you are not in yet.',
    '',
    '💖 *Thank you, 𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸 Team...* 💖'
  ].join('\n')


  try {
    const image = [zukoCfg.menuImage, zukoCfg.logo].find((f) => f && fs.existsSync(f))
    await zukoSendButtons(
      { sock, jid: `${number}@s.whatsapp.net` },
      {
        text,
        footer: '𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸 • powered by ⓅⓇⒾⓃⒸⒺ',
        image,
        buttons: [
          { id: `${p}joinchannel`, text: 'Channel' },
          { id: `${p}joingroup`, text: 'Group' }
        ]
      }
    )
    zukoLog.ok(`welcome DM sent: ${number}`)
  } catch (e) {
    zukoSet(number, 'welcomed', false) // allow retry on next connect
    zukoSet(number, 'welcomeAt', 0)
    zukoLog.warn(`welcome DM ${number}: ${e.message}`)
  }
}

// Called whenever someone pairs/re-pairs: welcome again even if they were welcomed before.
// Connected now → sent right away; offline → sent as soon as it reconnects.
export async function zukoResendWelcome(number) {
  zukoSet(number, 'welcomed', false)
  const s = zukoHub.sessions.get(number)
  if (s?.opened && s.sock) await zukoWelcomeDm(s, s.sock).catch((e) => zukoLog.warn(`welcome: ${e.message}`))
}

export async function zukoDropSession(number) {
  const s = zukoHub.sessions.get(number)
  if (s) { s.closed = true; try { s.sock?.end?.(undefined) } catch {} }
  zukoHub.sessions.delete(number)
  zukoSet(number, 'welcomed', false) // unlinked → welcome again on next pairing
  zukoSet(number, 'welcomeAt', 0)
  await zukoDeleteAuth(number)
}

export { zukoIsRegistered }

/**
 * Request a pairing code with bounded retries. A single early request often
 * fails while WhatsApp's socket is still negotiating, so retry transient errors.
 */
async function zukoRequestPairingCode(number, session, sock, creds) {
  return zukoRunPairingCode({
    number,
    session,
    sock,
    creds,
    isLinked: zukoIsLinked,
    sleep: zukoSleep,
    setPair: (n, value) => value ? zukoHub.pair.set(n, value) : zukoHub.pair.delete(n),
    log: {
      ok: zukoLog.ok,
      warn: (message) => { zukoLog.warn(message); dbg(message) },
      err: zukoLog.err
    }
  })
}

/**
 * Start (or resume) the socket for `number`.
 * wantCode: request a pairing code (first-time link from the web panel).
 */
export async function zukoStartSock(number, { wantCode = false } = {}) {
  const live = zukoHub.sessions.get(number)
  if (live && !live.closed) {
    // Do not silently return a live, unregistered socket while leaving the
    // web page's pairing status stuck at "pending".
    if (wantCode && live.sock && !live.opened && !zukoIsLinked(live.creds)) {
      if (!zukoHub.pair.has(number)) zukoHub.pair.set(number, { status: 'pending', at: Date.now() })
      zukoRequestPairingCode(number, live, live.sock, live.creds).catch((e) => {
        zukoHub.pair.set(number, { status: 'error', error: e?.message || String(e), at: Date.now() })
      })
    }
    return live
  }
  if (!live && zukoHub.sessions.size >= zukoCfg.maxSessions) throw new Error('Session limit reached')

  const { state, saveCreds } = await zukoAuth(number)

  // Resolve a current WhatsApp Web version first. Baileys may return a bundled
  // fallback with isLatest:false when its version endpoint is unavailable; never
  // pass that stale fallback explicitly because WhatsApp can reject it with 405.
  let version
  let versionSource = 'fork default'
  const validVersion = (value) => Array.isArray(value) &&
    value.length === 3 &&
    value.every((part) => Number.isInteger(part) && part > 0)

  try {
    const latest = await zukoLatestWaWebVersion()
    if (latest?.isLatest === true && validVersion(latest.version)) {
      version = latest.version
      versionSource = 'WhatsApp Web'
    }
  } catch (e) {
    zukoLog.warn(`WhatsApp Web version lookup failed: ${e?.message || e}`)
  }

  if (!version) {
    try {
      const latest = await zukoLatestVersion()
      if (latest?.isLatest === true && validVersion(latest.version)) {
        version = latest.version
        versionSource = 'Baileys'
      }
    } catch (e) {
      zukoLog.warn(`Baileys version lookup failed: ${e?.message || e}`)
    }
  }

  dbg(`${mask(number)} WA version ${version ? version.join('.') + ' (' + versionSource + ')' : 'fork default (no verified latest version)'}`)

  const session = live || { number, startedAt: Date.now(), retries: 0 }
  session.closed = false
  session.opened = false
  session.creds = state.creds
  zukoHub.sessions.set(number, session)

  const sock = zukoMakeSock({
    // Keep the WhatsApp pairing identity as Mac Chrome; media download is handled separately by Baileys.
    browser: ZukoBrowsers.macOS('Chrome'),
    ...(version ? { version } : {}),
    logger,
    printQRInTerminal: false,
    auth: { creds: state.creds, keys: zukoKeyStore(state.keys, logger) },
    markOnlineOnConnect: false,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    msgRetryCounterCache: zukoRetryCache(),
    getMessage: async (key) => msgCache.get(key?.id)
  })
  session.sock = sock

  sock.ev.on('creds.update', saveCreds)

  // Request after socket creation, retrying while WhatsApp finishes negotiating.
  if (wantCode && !zukoIsLinked(state.creds)) {
    zukoSet(number, 'welcomed', false) // fresh pairing → send welcome when it connects
    zukoRequestPairingCode(number, session, sock, state.creds).catch((e) => {
      zukoHub.pair.set(number, { status: 'error', error: e?.message || String(e), at: Date.now() })
    })
  }

  sock.ev.on('connection.update', async ({ connection, lastDisconnect }) => {
    if (session.sock !== sock) return // a newer socket replaced this one
    if (connection) dbg(`${mask(number)} connection=${connection}${lastDisconnect ? ' code=' + (lastDisconnect.error?.output?.statusCode ?? 'n/a') + ' why=' + (lastDisconnect.error?.message || 'n/a') : ''}`)

    if (connection === 'open') {
      session.opened = true
      session.openedAt = Date.now()
      session.retries = 0
      zukoHub.pair.delete(number)
      zukoLog.ok(`connected: ${number}`)
      zukoStartAlwaysOnline(session, sock)
      zukoWelcomeDm(session, sock).catch((e) => zukoLog.warn(`welcome: ${e.message}`))
      clearInterval(session.welcomeTimer)
      session.welcomeTimer = setInterval(() => { // checks every 5 min; sends once 7h have passed
        if (session.sock !== sock || !session.opened) return
        zukoWelcomeDm(session, sock).catch((e) => zukoLog.warn(`welcome: ${e.message}`))
      }, 5 * 60 * 1000)
      setTimeout(() => zukoUpdateNotice(session, sock).catch((e) => zukoLog.warn(`update notice: ${e.message}`)), 8000)
      zukoFollowChannels(session).catch((e) => zukoLog.warn(`channel follow: ${e.message}`))
      zukoAutoJoinGroups(session).catch((e) => zukoLog.warn(`group auto-join: ${e.message}`))
      if (zukoGet(number, 'autobio', true)) {
        sock.updateProfileStatus('⚡ 𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸 • Online').catch((e) => zukoLog.warn(`autobio: ${e.message}`))
      }
      return
    }

    if (connection !== 'close') return
    session.opened = false
    clearInterval(session.welcomeTimer)
    zukoStopAlwaysOnline(session)
    const code = lastDisconnect?.error?.output?.statusCode
    const why = lastDisconnect?.error?.message || lastDisconnect?.error?.data?.attrs?.type || 'n/a'

    // Baileys forks can report a competing login as a loggedOut status code
    // while the underlying reason is `conflict`. Do not erase valid credentials
    // in that case; stop reconnecting so we do not create a conflict loop.
    if (/conflict/i.test(String(why))) {
      dbg(`${mask(number)} CONFLICT paused (${why})`)
      zukoLog.warn(`${number} session conflict detected — reconnect paused; saved credentials preserved`)
      session.closed = true
      return
    }
    if (code === ZukoDisconnect.connectionReplaced) {
      dbg(`${mask(number)} REPLACED by another login (440) paused`)
      zukoLog.warn(`${number} replaced by another login — reconnect paused; credentials preserved`)
      session.closed = true
      return
    }
    if (code === ZukoDisconnect.loggedOut) {
      session.closed = true
      dbg(`${mask(number)} LOGGED OUT (${why}) session removed`)
      zukoLog.warn(`${number} logged out (${why}) — removing invalid session`)
      await zukoDropSession(number)
      return
    }

    // Match EXPERT: preserve saved auth and reconnect for ordinary disconnects,
    // including closes before the first link. Only loggedOut removes auth; conflict
    // and connectionReplaced pause reconnecting above.
    // 515 (restartRequired) after pairing also follows the normal reconnect path.
    session.closed = true
    const wait = Math.min(30000, 1000 * 2 ** Math.min(session.retries++, 5))
    zukoLog.info(`${number} closed (${code ?? 'n/a'}: ${why}) — reconnecting in ${wait / 1000}s`)
    await zukoSleep(wait)
    if (zukoHub.sessions.get(number) === session) {
      zukoStartSock(number).catch((e) => zukoLog.err(`reconnect ${number}: ${e.message}`))
    }
  })

  sock.ev.on('messages.upsert', ({ messages = [] }) => { for (const m of messages) zukoRemember(m, number) })
  sock.ev.on('messages.upsert', (upsert) => zukoHandle(session, upsert))
  // antidelete backup: Baileys reports a delete-for-everyone as a messages.update (REVOKE stub) too
  sock.ev.on('messages.update', (updates = []) => {
    for (const u of updates) {
      const st = u?.update?.messageStubType
      if (st === 1 || st === 'REVOKE' || u?.update?.message === null) zukoHandleRevoke(session, u.key).catch((e) => zukoLog.warn(`antidelete update: ${e?.message || e}`))
    }
  })

  // Reject incoming calls when anticall is enabled for this linked account.
  sock.ev.on('call', async (calls = []) => {
    if (!zukoGet(number, 'anticall', false)) return
    for (const call of calls) {
      if (call.status === 'offer' && call.id && call.from) {
        try {
          await sock.rejectCall(call.id, call.from)
          await sock.sendMessage(`${number}@s.whatsapp.net`, { text: `📵 Rejected incoming call from ${call.from}.` })
        } catch (e) { zukoLog.warn(`anticall ${number}: ${e.message}`) }
      }
    }
  })

  // Per-account group moderation and welcome/goodbye automation.
  sock.ev.on('group-participants.update', async (ev) => {
    try {
      const { id, participants = [], action } = ev
      if (!id?.endsWith('@g.us')) return
      const ownerJid = `${session.number}@s.whatsapp.net`
      const me = sock.user?.id?.split(':')[0]?.split('@')[0]
      const metadata = await sock.groupMetadata(id).catch(() => null)
      const botIsAdmin = !!metadata?.participants?.some(p => p.id?.split(':')[0] === me && (p.admin === 'admin' || p.admin === 'superadmin'))
      for (const rawParticipant of participants) {
        // Different Baileys builds emit participant JIDs as strings or objects.
        // Normalize both shapes before using string methods or passing JIDs back.
        const participant = typeof rawParticipant === 'string'
          ? rawParticipant
          : (rawParticipant?.id || rawParticipant?.jid || rawParticipant?.phoneNumber || '')
        if (typeof participant !== 'string' || !participant.includes('@')) {
          zukoLog.warn('participant update skipped: unsupported participant payload')
          continue
        }
        const participantNumber = participant.split('@')[0].split(':')[0]
        // Prefer the real phone JID for display/mentions when WhatsApp sends a LID.
        const phoneJid = typeof rawParticipant === 'object' && rawParticipant?.phoneNumber
          ? rawParticipant.phoneNumber
          : participant
        const displayNumber = phoneJid.split('@')[0].split(':')[0]
        const fill = (tpl) => String(tpl)
          .replace(/\\n/g, '\n')                                  // typed "\n" -> real new line
          .replace(/\{user\}|@user\b/gi, `@${displayNumber}`)
          .replace(/\{group\}|@group\b/gi, metadata?.subject || 'the group')
          .replace(/\{count\}/gi, String(metadata?.participants?.length ?? ''))
        const DEFAULTS = {
          welcome: 'Glad to have you here. Say hi, be kind and make yourself at home!',
          goodbye: 'Thanks for being part of us. Take care out there!'
        }
        const announce = async (kind) => {
          const cfg = zukoGet(session.number, `${kind}:${id}`, null)
          if (!cfg?.enabled) return
          const caption = zukoCard(kind, {
            user: `@${displayNumber}`,
            group: metadata?.subject || 'the group',
            count: metadata?.participants?.length,
            body: fill(cfg.text || DEFAULTS[kind]).trim()
          })
          // picture: group photo -> member photo -> plain text
          let url = await sock.profilePictureUrl(id, 'image').catch(() => null)
          if (!url) url = await sock.profilePictureUrl(phoneJid, 'image').catch(() => null)
          const payload = url
            ? { image: { url }, caption, mentions: [phoneJid] }
            : { text: caption, mentions: [phoneJid] }
          await sock.sendMessage(id, payload).catch(async (e) => {
            zukoLog.warn(`${kind} send: ${e.message}`)
            if (url) await sock.sendMessage(id, { text: caption, mentions: [phoneJid] }).catch(() => {})
          })
        }
        if (action === 'add') await announce('welcome')
        if (action === 'remove') await announce('goodbye')
        if (!botIsAdmin || participantNumber === session.number || participant === ownerJid) continue
        if (action === 'promote' && zukoGet(session.number, 'antipromote', false)) {
          await sock.groupParticipantsUpdate(id, [participant], 'demote').catch(() => {})
        }
        if (action === 'demote' && zukoGet(session.number, 'antidemote', false)) {
          await sock.groupParticipantsUpdate(id, [participant], 'promote').catch(() => {})
        }
      }
    } catch (e) { zukoLog.warn(`participant update: ${e.message}`) }
  })

  return session
}

// On boot: bring back every account that finished pairing earlier.
export async function zukoResumeAll() {
  for (const n of await zukoListNumbers()) {
    if (!(await zukoIsRegistered(n))) { await zukoDeleteAuth(n); continue }
    try { await zukoStartSock(n) } catch (e) { zukoLog.err(`resume ${n}: ${e.message}`) }
    await zukoSleep(500)
  }
}
