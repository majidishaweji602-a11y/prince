// ⟦ZUKO⟧ .connect — public: generates a pairing code for whoever taps CONNECT BOT
// Uses the same engine as .pair, but for the sender's own number.
// Also works as:  .connect 255712345678

import { zukoHub } from '../core/zuko.hub.js'
import { zukoStartSock, zukoIsRegistered, zukoDropSession } from '../core/zuko.sock.js'
import { zukoSleep } from '../lib/zuko.utils.js'
import { zukoCfg } from '../config/zuko.config.js'

const PAIR_URL = process.env.PAIR_URL || zukoCfg.pairUrl ||
  'https://server45-f832a93c21d9.herokuapp.com/webpair'

const VALID = /^\d{7,15}$/
const COOLDOWN_MS = 60_000
const lastTry = new Map() // number -> timestamp

// Namba ya aliyebonyeza (inajaribu sehemu kadhaa ambazo bot inaweza kuwa nazo)
function senderNumber(zuko) {
  const raw = String(
    zuko.sender || zuko.senderJid || zuko.m?.sender ||
    zuko.msg?.key?.participant || zuko.msg?.key?.remoteJid || zuko.jid || ''
  )
  if (raw.includes('@lid') || raw.includes('@g.us')) return ''
  return raw.split('@')[0].split(':')[0].replace(/\D/g, '')
}

// Jibu kwa kum-reply (quote) aliyeomba, kwenye chat ileile (group au DM).
// Ikishindikana, inarudi kwenye zuko.reply ya kawaida.
async function say(zuko, text) {
  const msg = zuko.m || zuko.msg || zuko.message
  const chat = msg?.key?.remoteJid || zuko.chat || zuko.jid || zuko.from
  if (msg?.key && chat && zuko.sock?.sendMessage) {
    try { return await zuko.sock.sendMessage(chat, { text }, { quoted: msg }) } catch {}
  }
  return zuko.reply(text)
}

export default {
  name: 'connect',
  aliases: ['connectbot'],
  desc: 'Pata pairing code ya kuconnect bot yako',

  async run(zuko) {
    const number = String(zuko.args?.[0] || '').replace(/\D/g, '') || senderNumber(zuko)

    if (!VALID.test(number)) {
      return say(zuko, 
        `📲 Tuma namba yako na code ya nchi:\n*${zuko.prefix}connect 255712345678*\n\n🌐 Au tumia ukurasa wa web:\n${PAIR_URL}`
      )
    }

    // kikomo: mara moja kwa dakika kwa kila namba
    const wait = COOLDOWN_MS - (Date.now() - (lastTry.get(number) || 0))
    if (wait > 0) return say(zuko, `⏳ Subiri sekunde ${Math.ceil(wait / 1000)} kisha ujaribu tena.`)

    if (zukoHub.pair.get(number)?.status === 'pending') return say(zuko, '⏳ Ombi la namba hii linaendelea, subiri kidogo.')
    if ((await zukoIsRegistered(number)) && zukoHub.sessions.get(number)?.opened) return say(zuko, '✅ Namba hii tayari imeconnect.')
    if (zukoHub.sessions.size >= 50 && !zukoHub.sessions.has(number)) return say(zuko, `❌ Server imejaa kwa sasa. Jaribu baadaye au tumia:\n${PAIR_URL}`)

    lastTry.set(number, Date.now())

    try {
      if (!(await zukoIsRegistered(number))) await zukoDropSession(number)
      zukoHub.pair.set(number, { status: 'pending', at: Date.now() })
      await say(zuko, `⏳ Natengeneza code kwa +${number}…`)
      await zukoStartSock(number, { wantCode: true })
      await zukoSleep(4500)

      const result = zukoHub.pair.get(number)
      if (result?.status === 'ready' && result.code) {
        return say(zuko, 
          `🔐 *PAIRING CODE*\n\n📱 Namba: +${number}\n🔑 Code: *${result.code}*\n\n` +
          `Kwenye simu hiyo: WhatsApp ➜ Linked devices ➜ Link a device ➜ Link with phone number ➜ weka code.`
        )
      }
      if (result?.status === 'error') {
        return say(zuko, `❌ Imeshindikana: ${result.error || 'WhatsApp imekataa ombi'}\n\n🌐 Jaribu ukurasa wa web:\n${PAIR_URL}`)
      }
      return say(zuko, `⌛ Code bado haijawa tayari. Jaribu tena baada ya dakika moja, au tumia:\n${PAIR_URL}`)
    } catch (e) {
      zukoHub.pair.delete(number)
      return say(zuko, `❌ Imeshindikana: ${e.message}`)
    }
  }
}
