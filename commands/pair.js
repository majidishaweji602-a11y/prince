import { zukoHub } from '../core/zuko.hub.js'
import { zukoStartSock, zukoIsRegistered, zukoDropSession, zukoResendWelcome } from '../core/zuko.sock.js'
import { zukoSleep } from '../lib/zuko.utils.js'

const VALID = /^\d{7,15}$/
export default {
  name: 'pair', aliases: ['paircode'], desc: 'Generate a WhatsApp pairing code for a phone number.',
  async run(zuko) {
    const number = String(zuko.args[0] || '').replace(/\D/g, '')
    if (!VALID.test(number)) return zuko.reply(`📲 Usage: ${zuko.prefix}pair <number with country code>\nExample: ${zuko.prefix}pair 2348012345678`)
    if (zukoHub.pair.get(number)?.status === 'pending') return zuko.reply('⏳ A pairing request for this number is already running.')
    const registered = await zukoIsRegistered(number)
    if (registered) {
      await zukoResendWelcome(number)
      if (zukoHub.sessions.get(number)?.opened) return zuko.reply('✅ This number is already paired and connected.')
      await zukoStartSock(number)
      return zuko.reply('🔄 Namba hii ilishawahi kuunganishwa. Ninarudisha connection yake; hakuna pairing code mpya inayohitajika.')
    }
    if (zukoHub.sessions.size >= 50 && !zukoHub.sessions.has(number)) return zuko.reply('❌ Session limit reached.')
    try {
      await zukoDropSession(number)
      zukoHub.pair.set(number, { status: 'pending', at: Date.now() })
      await zuko.reply(`⏳ Requesting pairing code for +${number}…`)
      await zukoStartSock(number, { wantCode: true })
      const result = await waitForPairCode(number, 30000)
      if (result?.status === 'ready' && result.code) return zuko.buttons({
        text: `🔐 *WhatsApp Pairing Code*\n\n📱 Number: +${number}\n🔑 Code: *${result.code}*\n\nOn that phone, open WhatsApp → Linked devices → Link a device → Link with phone number.\n\n👇 Tap the button to copy the code.`,
        buttons: [{ text: '📋 Copy Code', copy: result.code }]
      })
      if (result?.status === 'error') return zuko.reply(`❌ Could not generate a pairing code: ${result.error || 'WhatsApp rejected the request'}`)
      return zuko.reply('⌛ Pairing request started, but the code is not ready yet. Try again in a few seconds or use the web pairing page.')
    } catch (e) {
      zukoHub.pair.delete(number)
      return zuko.reply(`❌ Pairing failed: ${e.message}`)
    }
  }
            }
