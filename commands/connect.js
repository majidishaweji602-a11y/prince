// ⟦ZUKO⟧ .connect — public: generates a pairing code for whoever taps CONNECT BOT
// Uses the same engine as .pair, but for the sender's own number.
// Also works as:  .connect 255712345678
// zuko.reply already quotes the user's message, so every answer is a reply.

import { zukoHub } from '../core/zuko.hub.js'
import { zukoStartSock, zukoIsRegistered, zukoDropSession, zukoResendWelcome } from '../core/zuko.sock.js'
import { zukoSleep } from '../lib/zuko.utils.js'

const VALID = /^\d{7,15}$/
const COOLDOWN_MS = 60_000
const lastTry = new Map() // number -> timestamp

// jid → namba (inakataa group, LID, channel)
const digitsOf = (v) => {
  if (typeof v !== 'string') return ''
  if (/@(lid|g\.us|newsletter|broadcast)/.test(v)) return ''
  const d = v.split('@')[0].split(':')[0].replace(/\D/g, '')
  return VALID.test(d) ? d : ''
}

// Namba ya aliyebonyeza (zuko.sender, au namba halisi kutoka kwa LID)
async function senderNumber(zuko) {
  const key = zuko.msg?.key || {}
  const list = [zuko.sender, key.participantAlt, key.remoteJidAlt, key.participant, key.remoteJid, zuko.jid]
  for (const v of list) {
    const d = digitsOf(v)
    if (d) return d
  }
  // WhatsApp mpya hutoa LID: ibadilishe kuwa namba
  const map = zuko.sock?.signalRepository?.lidMapping
  for (const v of list) {
    if (typeof v === 'string' && v.endsWith('@lid')) {
      try {
        const d = digitsOf(String((await map?.getPNForLID?.(v)) || ''))
        if (d) return d
      } catch {}
    }
  }
  return ''
}

export default {
  name: 'connect',
  aliases: ['connectbot'],
  desc: 'Pata pairing code ya kuconnect bot yako',

  async run(zuko) {
    const number = String(zuko.args?.[0] || '').replace(/\D/g, '') || (await senderNumber(zuko))

    if (!VALID.test(number)) {
      try { console.log('[connect] sender not found:', zuko.sender, JSON.stringify(zuko.msg?.key || null)) } catch {}
      return zuko.reply(
        `📲 Tuma namba yako na code ya nchi:\n*${zuko.prefix}connect 255712345678*`
      )
    }

    // kikomo: mara moja kwa dakika kwa kila namba
    const wait = COOLDOWN_MS - (Date.now() - (lastTry.get(number) || 0))
    if (wait > 0) return zuko.reply(`⏳ Subiri sekunde ${Math.ceil(wait / 1000)} kisha ujaribu tena.`)

    if (zukoHub.pair.get(number)?.status === 'pending') return zuko.reply('⏳ Ombi la namba hii linaendelea, subiri kidogo.')
    if (await zukoIsRegistered(number)) await zukoResendWelcome(number) // welcome again on every pair
    if ((await zukoIsRegistered(number)) && zukoHub.sessions.get(number)?.opened) return zuko.reply('✅ Namba hii tayari imeconnect.')
    if (zukoHub.sessions.size >= 50 && !zukoHub.sessions.has(number)) return zuko.reply(`❌ Server imejaa kwa sasa. Jaribu tena baadaye.`)

    lastTry.set(number, Date.now())

    try {
      if (!(await zukoIsRegistered(number))) await zukoDropSession(number)
      zukoHub.pair.set(number, { status: 'pending', at: Date.now() })
      await zuko.reply(`⏳ Natengeneza code kwa +${number}…`)
      await zukoStartSock(number, { wantCode: true })
      await zukoSleep(4500)

      const result = zukoHub.pair.get(number)
      if (result?.status === 'ready' && result.code) {
        const text =
          `🔐 *PAIRING CODE*\n\n📱 Namba: +${number}\n🔑 Code: *${result.code}*\n\n` +
          `Kwenye simu hiyo: WhatsApp ➜ Linked devices ➜ Link a device ➜ Link with phone number ➜ weka code.\n\n` +
          `👇 Bonyeza batani kunakili code.`
        // batani la Copy Code (kama .pair); kama batani halikutumwa, tuma maandishi ya kawaida
        try {
          return await zuko.buttons({ text, buttons: [{ text: '📋 Copy Code', copy: result.code }] })
        } catch {
          return zuko.reply(text.replace('\n\n👇 Bonyeza batani kunakili code.', ''))
        }
      }
      if (result?.status === 'error') {
        return zuko.reply(`❌ Imeshindikana: ${result.error || 'WhatsApp imekataa ombi'}`)
      }
      return zuko.reply('⌛ Code bado haijawa tayari. Jaribu tena baada ya dakika moja.')
    } catch (e) {
      zukoHub.pair.delete(number)
      return zuko.reply(`❌ Imeshindikana: ${e.message}`)
    }
  }
}
