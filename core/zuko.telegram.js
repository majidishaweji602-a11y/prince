// PRINCE MINI BOT — Telegram interface for requesting WhatsApp pairing codes.
// Uses the existing Baileys socket and shared pairing registry; never logs the bot token.
import axios from 'axios'
import { zukoHub } from './zuko.hub.js'
import { zukoStartSock, zukoIsRegistered, zukoDropSession, zukoResendWelcome } from './zuko.sock.js'
import { zukoListNumbers } from './zuko.auth.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoLog } from '../lib/zuko.utils.js'

const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim()
const api = token ? axios.create({
  baseURL: `https://api.telegram.org/bot${token}/`,
  timeout: 35000
}) : null
const VALID = /^\d{7,15}$/
const lastRequest = new Map()
const ownerByNumber = new Map()
const numberByChat = new Map()
const deliveredCodes = new Map()
let offset = 0
let stopped = false
let started = false

async function send(chatId, text) {
  try {
    await api.post('sendMessage', { chat_id: chatId, text, disable_web_page_preview: true })
  } catch (e) {
    zukoLog.warn(`Telegram send failed: ${e?.response?.data?.description || e.message}`)
  }
}

function help() {
  return [
    '👑 PRINCE MINI BOT',
    '',
    'Kuunganisha WhatsApp kupitia Telegram:',
    '1. Tuma /pair 255XXXXXXXXX',
    '2. Subiri pairing code.',
    '3. WhatsApp → Linked devices → Link a device → Link with phone number.',
    '4. Ingiza code uliyopewa.',
    '',
    'Tuma /status kuangalia hali.',
    'Tumia namba yako mwenyewe tu. Usimpe mtu mwingine pairing code yako.'
  ].join('\n')
}

async function pair(chatId, rawNumber) {
  const number = String(rawNumber || '').replace(/\D/g, '')
  if (!VALID.test(number) || number.startsWith('0')) {
    return send(chatId, 'Namba si sahihi. Tumia country code bila 0 ya mwanzo. Mfano: /pair 255712345678')
  }
  const now = Date.now()
  if (now - (lastRequest.get(chatId) || 0) < 60000) {
    return send(chatId, 'Subiri dakika moja kabla ya ombi jingine la pairing.')
  }
  const otherOwner = ownerByNumber.get(number)
  if (otherOwner && String(otherOwner) !== String(chatId)) {
    return send(chatId, 'Ombi la namba hii tayari linaendelea kupitia akaunti nyingine ya Telegram.')
  }
  const existing = zukoHub.pair.get(number)
  if (existing?.status === 'ready' && existing.code) {
    ownerByNumber.set(number, chatId)
    numberByChat.set(String(chatId), number)
    return send(chatId, `🔐 PRINCE MINI pairing code: ${existing.code}\n\nIngiza code hii ndani ya WhatsApp yako. Usimpe mtu mwingine.`)
  }
  if (existing?.status === 'pending' && now - Number(existing.at || now) < 120000) {
    ownerByNumber.set(number, chatId)
    numberByChat.set(String(chatId), number)
    return send(chatId, 'Ombi lako bado linaendelea. Tuma /status baada ya muda mfupi.')
  }
  if (existing?.status === 'pending') zukoHub.pair.delete(number)
  lastRequest.set(chatId, now)
  ownerByNumber.set(number, chatId)
  numberByChat.set(String(chatId), number)

  try {
    const registered = await zukoIsRegistered(number)
    const live = zukoHub.sessions.get(number)
    if (registered && live?.opened) {
      return send(chatId, '✅ Namba hii tayari imeunganishwa na iko online.')
    }
    if (!registered) {
      let total = 0
      for (const savedNumber of await zukoListNumbers()) {
        if (await zukoIsRegistered(savedNumber)) total++
      }
      if (zukoHub.sessions.size >= zukoCfg.maxSessions || total >= zukoCfg.maxSessions) {
        return send(chatId, 'Samahani, server imefikia kikomo cha sessions. Jaribu server nyingine.')
      }
    }
    if (registered) {
      zukoHub.pair.set(number, { status: 'recovering', at: now })
      await zukoStartSock(number)
      zukoResendWelcome(number).catch(() => {})
      return send(chatId, '🔄 Nimejaribu kurejesha session iliyohifadhiwa. Tuma /status kuangalia hali.')
    }
    await zukoDropSession(number)
    zukoHub.pair.set(number, { status: 'pending', at: now })
    await zukoStartSock(number, { wantCode: true })
    return send(chatId, '⏳ Ombi limeanza. Pairing code itatumwa hapa ikishapatikana. Usishiriki code hiyo.')
  } catch (e) {
    zukoHub.pair.set(number, { status: 'error', error: 'Could not start pairing.', at: Date.now() })
    zukoLog.warn(`Telegram pairing start failed: ${e?.message || e}`)
    return send(chatId, 'Imeshindikana kuanzisha pairing kwa sasa. Jaribu tena baadaye.')
  }
}

async function status(chatId) {
  const number = numberByChat.get(String(chatId))
  if (!number) return send(chatId, 'Bado hujaanzisha pairing. Tuma /pair 255XXXXXXXXX')
  const p = zukoHub.pair.get(number)
  if (p?.status === 'ready' && p.code) {
    await send(chatId, `🔐 PRINCE MINI pairing code: ${p.code}\n\nIngiza code hii ndani ya WhatsApp yako. Usimpe mtu mwingine.`)
    return
  }
  if (zukoHub.sessions.get(number)?.opened) {
    zukoHub.pair.delete(number)
    ownerByNumber.delete(number)
    numberByChat.delete(String(chatId))
    return send(chatId, '✅ WhatsApp imeunganishwa kikamilifu!')
  }
  if (p?.status === 'error') return send(chatId, '⚠️ Pairing haikufanikiwa. Tuma /pair tena baada ya dakika moja.')
  if (p?.status === 'recovering') return send(chatId, '🔄 Bado tunajaribu kurejesha session yako. Subiri kidogo kisha tuma /status.')
  return send(chatId, '⏳ Pairing bado inaendelea. Subiri kidogo kisha tuma /status.')
}

async function handle(update) {
  const msg = update?.message
  if (!msg?.chat?.id || msg.chat.type !== 'private' || typeof msg.text !== 'string') return
  const chatId = msg.chat.id
  const text = msg.text.trim()
  if (/^\/(start|help)(?:@\w+)?$/i.test(text)) return send(chatId, help())
  if (/^\/status(?:@\w+)?$/i.test(text)) return status(chatId)
  const match = text.match(/^\/pair(?:@\w+)?\s+([+\d\s()-]+)$/i)
  if (match) return pair(chatId, match[1])
  if (/^\/pair(?:@\w+)?$/i.test(text)) {
    return send(chatId, 'Tuma namba yako pamoja na country code. Mfano: /pair 255712345678')
  }
  return send(chatId, 'Sijaelewa ombi. Tuma /help kuona maelekezo.')
}

async function deliverReadyCodes() {\n  for (const [number, chatId] of ownerByNumber) {\n    const p = zukoHub.pair.get(number)\n    if (p?.status === 'ready' && p.code && deliveredCodes.get(number) !== p.code) {\n      deliveredCodes.set(number, p.code)\n      await send(chatId, `🔐 PRINCE MINI pairing code: ${p.code}\\n\\nIngiza code hii ndani ya WhatsApp yako. Usimpe mtu mwingine.`)\n    }\n  }\n}\n\nasync function poll() {
  while (!stopped) {
    try {
      const response = await api.get('getUpdates', {
        params: { offset, timeout: 30 }
      })
      for (const update of response.data?.result || []) {
        offset = update.update_id + 1
        await handle(update).catch(e => zukoLog.warn(`Telegram update failed: ${e?.message || e}`))
      }
    } catch (e) {
      const description = e?.response?.data?.description || e.message
      zukoLog.warn(`Telegram polling error: ${description}`)
      await new Promise(resolve => setTimeout(resolve, 5000))
    }
  }
}

export function zukoStartTelegram() {
  if (!token) {
    zukoLog.info('Telegram pairing disabled: TELEGRAM_BOT_TOKEN is not configured')
    return
  }
  if (started) return
  started = true
  stopped = false
  setInterval(() => deliverReadyCodes().catch(e => zukoLog.warn(`Telegram code delivery failed: ${e?.message || e}`)), 3000).unref()\n  poll().catch(e => zukoLog.err(`Telegram polling stopped: ${e?.message || e}`))
  zukoLog.ok('PRINCE MINI Telegram pairing is running')
}
