// ⟦ZUKO⟧ multilingual auto-reply chatbot
// - Works with NO prefix: once ON, anyone who messages the linked number gets an answer (DMs),
//   and in groups too (every message; `.chatbot groups mention` limits it to @mentions/replies).
// - Default is OFF (change DEFAULT_ON below). The owner switches it with `.chatbot on` / `.chatbot off`.
// - The owner can also talk to the bot in the "Message yourself" chat.
// - Replies in the language the person writes in (Swahili, Sheng, English, French, Arabic, Hindi, ...).
import { zukoHub } from '../core/zuko.hub.js'
import { zukoGet } from './zuko.store.js'
import { zukoCtx, zukoQuoted } from './zuko.admin.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoNumber, zukoLog } from './zuko.utils.js'

export const DEFAULT_ON = false

const HISTORY_TURNS = 10            // remembered exchanges per chat
const HISTORY_TTL = 6 * 3600e3      // forget a chat after 6h of silence
const MAX_IN = 1500                 // max characters read from one message
const MAX_CHUNK = 3500              // WhatsApp-friendly reply size
const MAX_QUEUE = 3                 // pending messages per chat before we drop extras

const histories = new Map()         // key -> { at, msgs: [{role, content}] }
const chains = new Map()            // key -> Promise (keeps replies in order per chat)
const pending = new Map()           // key -> number of queued jobs
const sentIds = new Set()           // ids of messages the bot itself sent (prevents self-reply loops)
const MARK = '\u200B\u2060\u200B'      // invisible tag on every bot reply: even if the id check races, we still skip our own text

// ───────────────────────── prompt ─────────────────────────
export function zukoChatSystem(lang = 'auto') {
  const rule = lang && lang !== 'auto'
    ? `LANGUAGE: Always reply in ${lang}, whatever language the person writes in, unless they explicitly ask you to switch.`
    : `LANGUAGE: Reply in the same language and dialect as the person's latest message. If they mix languages (e.g. Swahili + English, Sheng, Hinglish, Arabizi, Spanglish), mirror that mix naturally. If they write a non-Latin language in Latin letters, answer in the same way. If they ask you to switch language, switch immediately and keep it until they say otherwise.`
  return [
    'You are a warm, sharp and funny multilingual assistant chatting with someone on WhatsApp.',
    'You are fluent in 100+ languages, including Swahili, Sheng, English, French, Arabic, Hindi, Urdu, Spanish, Portuguese, German, Italian, Turkish, Russian, Chinese, Japanese, Korean, Indonesian, Hausa, Yoruba, Igbo, Amharic, Somali, Zulu, Luganda, Kinyarwanda and more.',
    'You understand slang, typos, voice-to-text mistakes and informal spelling.',
    rule,
    'STYLE: Short, natural, WhatsApp-style messages. Get straight to the point, then offer more if useful. Use *single asterisks* for bold, no markdown headings, no tables. Emojis sparingly. Match the person\'s tone and energy.',
    'If asked to translate, give the translation first, then (only if helpful) a short pronunciation or note.',
