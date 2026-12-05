import { zukoHub } from '../core/zuko.hub.js'
import {
  zukoStartSock,
  zukoIsRegistered,
  zukoDropSession,
  zukoResendWelcome
} from '../core/zuko.sock.js'
import { zukoSleep } from '../lib/zuko.utils.js'

const VALID = /^\d{7,15}$/

async function waitForPairCode(number, timeout = 30000) {
  const started = Date.now()

  while (Date.now() - started < timeout) {
    const result = zukoHub.pair.get(number)

    if (result?.status === 'ready' && result.code) return result
    if (result?.status === 'error') {
      throw new Error(result.error || 'WhatsApp rejected the pairing request')
    }

    await zukoSleep(500)
  }

  const pending = zukoHub.pair.get(number)
  if (pending?.status === 'pending') {
    zukoHub.pair.set(number, {
      status: 'error',
      error: 'Pairing code timed out. Please request a fresh code.',
      at: Date.now()
    })
  }
  return zukoHub.pair.get(number)
}

export default {
  name: 'pair',
  aliases: ['paircode'],
  desc: 'Generate a WhatsApp pairing code for a phone number.',

  async run(zuko) {
    const number = String(zuko.args?.[0] || '').replace(/\D/g, '')

    if (!VALID.test(number)) {
      return zuko.reply(
        '📲 Tumia: ' + zuko.prefix + 'pair namba-yenye-country-code\n' +
        'Mfano: ' + zuko.prefix + 'pair 255712345678'
      )
    }

    if (zukoHub.pair.get(number)?.status === 'pending') {
      return zuko.reply('⏳ Ombi la pairing la namba hii linaendelea. Subiri code itokee.')
    }

    try {
      const registered = await zukoIsRegistered(number)

      if (registered) {
        await zukoResendWelcome(number)

        if (zukoHub.sessions.get(number)?.opened) {
          return zuko.reply('✅ Namba hii tayari imepairiwa na imeunganishwa.')
        }

        await zukoStartSock(number)
        return zuko.reply('🔄 Namba hii ilishawahi kuunganishwa. Ninarudisha connection yake; pairing code mpya haihitajiki.')
      }

      if (zukoHub.sessions.size >= 50 && !zukoHub.sessions.has(number)) {
        return zuko.reply('❌ Server imejaa kwa sasa. Jaribu tena baadaye.')
      }

      await zukoDropSession(number)
      zukoHub.pair.set(number, { status: 'pending', at: Date.now() })

      await zuko.reply('⏳ Natengeneza pairing code kwa +' + number + '...')
      await zukoStartSock(number, { wantCode: true })

      const result = await waitForPairCode(number, 30000)

      if (result?.status === 'ready' && result.code) {
        const message =
          '🔐 *WHATSAPP PAIRING CODE*\n\n' +
          '📱 Namba: +' + number + '\n' +
          '🔑 Code: *' + result.code + '*\n\n' +
          'WhatsApp → Linked devices → Link a device → ' +
          'Link with phone number → ingiza code hiyo bila kuongeza alama.'

        try {
          return await zuko.buttons({
            text: message,
            buttons: [{ text: '📋 Copy Code', copy: result.code }]
          })
        } catch {
          return zuko.reply(message)
        }
      }

      return zuko.reply('⌛ Code haijapatikana ndani ya muda uliotarajiwa. Jaribu tena baada ya dakika moja.')
    } catch (error) {
      zukoHub.pair.set(number, {
        status: 'error',
        error: error?.message || String(error),
        at: Date.now()
      })
      return zuko.reply('❌ Pairing imeshindikana: ' + (error?.message || error))
    }
  }
}
