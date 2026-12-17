// PRINCE MINI BOT — premium Telegram pairing interface.
// Uses the existing Baileys socket and shared pairing registry.
import axios from 'axios'
import { zukoHub } from './zuko.hub.js'
import { zukoStartSock, zukoIsRegistered, zukoDropSession, zukoResendWelcome } from './zuko.sock.js'
import { zukoListNumbers } from './zuko.auth.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoLog } from '../lib/zuko.utils.js'

const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim()
const supportUrl = String(process.env.TELEGRAM_SUPPORT_URL || '').trim()
const api = token ? axios.create({
  baseURL: `https://api.telegram.org/bot${token}/`,
  timeout: 35000
}) : null
const VALID = /^\\d{7,15}$/
const lastRequest = new Map()
const ownerByNumber = new Map()
const numberByChat = new Map()
const deliveredCodes = new Map()
const waitingForNumber = new Set()
const languageByChat = new Map()
let offset = 0
let stopped = false
let started = false

const copy = {
  sw: {
    welcome: 'Karibu kwenye kituo rasmi cha kuunganisha WhatsApp. Chagua huduma unayotaka hapa chini.',
    connect: '📱 Tuma namba yako pamoja na country code. Mfano: 255712345678',
    status: '📊 Hali ya muunganisho wako',
    guide: 'JINSI YA KUUNGANISHA WHATSAPP',
    guideBody: '1. Bonyeza CONNECT WHATSAPP na tuma namba yako yenye country code.\\n2. Subiri pairing code itumwe hapa.\\n3. Fungua WhatsApp → Linked devices → Link a device → Link with phone number.\\n4. Ingiza pairing code uliyopewa.',
    support: 'Kwa msaada zaidi, tumia njia rasmi ya mawasiliano ya msimamizi wa PRINCE MINI BOT.',
    security: '🔒 Usalama: Tumia namba yako mwenyewe tu. Usimpe mtu mwingine pairing code yako.',
    connected: '✅ WhatsApp imeunganishwa kikamilifu!',
    pending: '⏳ Pairing bado inaendelea. Subiri kidogo kisha angalia status.',
    code: '🔐 PRINCE MINI pairing code:'
  },
  en: {
    welcome: 'Welcome to the official WhatsApp connection center. Choose a service below.',
    connect: '📱 Send your phone number with country code. Example: 255712345678',
    status: '📊 Your connection status',
    guide: 'HOW TO CONNECT WHATSAPP',
    guideBody: '1. Tap CONNECT WHATSAPP and send your number with country code.\\n2. Wait for your pairing code here.\\n3. Open WhatsApp → Linked devices → Link a device → Link with phone number.\\n4. Enter the pairing code.',
    support: 'For further help, use the official PRINCE MINI BOT administrator contact channel.',
    security: '🔒 Security: Use only your own number. Never share your pairing code.',
    connected: '✅ WhatsApp is successfully connected!',
    pending: '⏳ Pairing is still in progress. Wait a moment, then check status.',
    code: '🔐 PRINCE MINI pairing code:'
  }
}

function lang(chatId) {
  return languageByChat.get(String(chatId)) || 'sw'
}

function menuKeyboard(chatId) {
  const language = lang(chatId)
  return {
    inline_keyboard: [
      [{ text: '🔗 CONNECT WHATSAPP', callback_data: 'connect' }],
      [
        { text: '📊 CHECK STATUS', callback_data: 'status' },
        { text: '📖 GUIDE', callback_data: 'guide' }
      ],
      [
        { text: '🎧 SUPPORT', callback_data: 'support' },
        { text: language === 'sw' ? '🇬🇧 English' : '🇹🇿 Kiswahili', callback_data: 'language' }
      ]
    ]
  }
}

async function send(chatId, text, replyMarkup) {
  try {
    const payload = { chat_id: chatId, text, disable_web_page_preview: true }
    if (replyMarkup) payload.reply_markup = replyMarkup
    await api.post('sendMessage', payload)
  } catch (e) {
    zukoLog.warn(`Telegram send failed: ${e?.response?.data?.description || e.message}`)
  }
}

async function answerCallback(callbackId, text = '') {
  try {
    await api.post('answerCallbackQuery', { callback_query_id: callbackId, text })
  } catch (e) {
    zukoLog.warn(`Telegram callback response failed: ${e?.message || e}`)
  }
}

function home(chatId) {
  const language = lang(chatId)
  const title = '👑 PRINCE MINI BOT'
  return send(chatId, `${title}\\n\\n✨ PREMIUM WHATSAPP PAIRING CENTER\\n\\n${copy[language].welcome}\\n\\n${copy[language].security}`, menuKeyboard(chatId))
}

async function showCode(chatId, code) {
  // Telegram's copy_text button copies the code without exposing it in a URL.
  return send(chatId, `${copy[lang(chatId)].code}\\n\\n${code}\\n\\n${copy[lang(chatId)].security}`, {
    inline_keyboard: [
      [{ text: '📋 COPY CODE', copy_text: { text: String(code) } }],
      [{ text: '📊 CHECK STATUS', callback_data: 'status' }]
    ]
  })
}

async function pair(chatId, rawNumber) {
  const number = String(rawNumber || '').replace(/\\D/g, '')
  if (!VALID.test(number) || number.startsWith('0')) {
    return send(chatId, 'Namba si sahihi. Tumia country code bila 0 ya mwanzo. Mfano: 255712345678')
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
    return showCode(chatId, existing.code)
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
      return send(chatId, copy[lang(chatId)].connected, menuKeyboard(chatId))
    }
    if (!registered) {
      let total = 0
      for (const savedNumber of await zukoListNumbers()) {
        if (await zukoIsRegistered(savedNumber)) total++
      }
      if (zukoHub.sessions.size >= zukoCfg.maxSessions || total >= zukoCfg.maxSessions) {
        return send(chatId, 'Samahani, server imefikia kikomo cha sessions. Jaribu tena baadaye.')
      }
    }
    if (registered) {
      zukoHub.pair.set(number, { status: 'recovering', at: now })
      await zukoStartSock(number)
      zukoResendWelcome(number).catch(() => {})
      return send(chatId, '🔄 Tunajaribu kurejesha session iliyohifadhiwa. Angalia status baada ya muda.', menuKeyboard(chatId))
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
  if (!number) return send(chatId, 'Bado hujaanzisha pairing. Bonyeza CONNECT WHATSAPP kuanza.', menuKeyboard(chatId))
  const p = zukoHub.pair.get(number)
  if (p?.status === 'ready' && p.code) return showCode(chatId, p.code)
  if (zukoHub.sessions.get(number)?.opened) {
    zukoHub.pair.delete(number)
    ownerByNumber.delete(number)
    numberByChat.delete(String(chatId))
    return send(chatId, copy[lang(chatId)].connected, menuKeyboard(chatId))
  }
  if (p?.status === 'error') return send(chatId, '⚠️ Pairing haikufanikiwa. Bonyeza CONNECT WHATSAPP ujaribu tena baada ya dakika moja.', menuKeyboard(chatId))
  if (p?.status === 'recovering') return send(chatId, '🔄 Bado tunajaribu kurejesha session yako. Subiri kidogo kisha angalia tena.')
  return send(chatId, copy[lang(chatId)].pending, menuKeyboard(chatId))
}

async function callback(update) {
  const query = update.callback_query
  const chatId = query?.message?.chat?.id
  if (!chatId || query.message.chat.type !== 'private') return answerCallback(query.id)
  const action = query.data
  await answerCallback(query.id)
  if (action === 'connect') {
    waitingForNumber.add(String(chatId))
    return send(chatId, copy[lang(chatId)].connect, {
      force_reply: true,
      selective: true
    })
  }
  if (action === 'status') return status(chatId)
  if (action === 'guide') {
    const c = copy[lang(chatId)]
    return send(chatId, `📖 ${c.guide}\\n\\n${c.guideBody}\\n\\n${c.security}`, menuKeyboard(chatId))
  }
  if (action === 'support') {
    if (supportUrl) return send(chatId, '🎧 PRINCE MINI BOT SUPPORT', {
      inline_keyboard: [[{ text: 'OPEN SUPPORT', url: supportUrl }], [{ text: '⬅️ MAIN MENU', callback_data: 'home' }]]
    })
    return send(chatId, copy[lang(chatId)].support, menuKeyboard(chatId))
  }
  if (action === 'language') {
    languageByChat.set(String(chatId), lang(chatId) === 'sw' ? 'en' : 'sw')
    return home(chatId)
  }
  if (action === 'home') return home(chatId)
}

async function handle(update) {
  if (update?.callback_query) return callback(update)
  const msg = update?.message
  if (!msg?.chat?.id || msg.chat.type !== 'private' || typeof msg.text !== 'string') return
  const chatId = msg.chat.id
  const text = msg.text.trim()
  if (/^\\/(start|help)(?:@\\w+)?$/i.test(text)) return home(chatId)
  if (/^\\/status(?:@\\w+)?$/i.test(text)) return status(chatId)
  const match = text.match(/^\\/pair(?:@\\w+)?\\s+([+\\d\\s()-]+)$/i)
  if (match) return pair(chatId, match[1])
  if (/^\\/pair(?:@\\w+)?$/i.test(text)) {
    waitingForNumber.add(String(chatId))
    return send(chatId, copy[lang(chatId)].connect, { force_reply: true, selective: true })
  }
  if (waitingForNumber.has(String(chatId)) && !text.startsWith('/')) {
    waitingForNumber.delete(String(chatId))
    return pair(chatId, text)
  }
  return send(chatId, 'Sijaelewa ombi. Tumia /start kuona huduma za PRINCE MINI BOT.', menuKeyboard(chatId))
}

async function deliverReadyCodes() {
  for (const [number, chatId] of ownerByNumber) {
    const p = zukoHub.pair.get(number)
    if (p?.status === 'ready' && p.code && deliveredCodes.get(number) !== p.code) {
      deliveredCodes.set(number, p.code)
      await showCode(chatId, p.code)
    }
  }
}

async function configureCommands() {
  try {
    await api.post('setMyCommands', {
      commands: [
        { command: 'start', description: 'Open PRINCE MINI pairing menu' },
        { command: 'pair', description: 'Connect your WhatsApp number' },
        { command: 'status', description: 'Check WhatsApp connection status' },
        { command: 'help', description: 'Pairing guide and security help' }
      ]
    })
  } catch (e) {
    zukoLog.warn(`Telegram command setup failed: ${e?.response?.data?.description || e.message}`)
  }
}

async function poll() {
  while (!stopped) {
    try {
      const response = await api.get('getUpdates', {
        params: { offset, timeout: 30, allowed_updates: ['message', 'callback_query'] }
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
  configureCommands().catch(() => {})
  setInterval(() => deliverReadyCodes().catch(e => zukoLog.warn(`Telegram code delivery failed: ${e?.message || e}`)), 3000).unref()
  poll().catch(e => zukoLog.err(`Telegram polling stopped: ${e?.message || e}`))
  zukoLog.ok('PRINCE MINI Telegram pairing is running')
}
