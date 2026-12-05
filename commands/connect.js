// ZUKO — Connect command using official WhiskeySockets Baileys

import { zukoHub } from '../core/zuko.hub.js'
import {
  zukoStartSock,
  zukoIsRegistered,
  zukoDropSession,
  zukoResendWelcome
} from '../core/zuko.sock.js'
import { zukoSleep } from '../lib/zuko.utils.js'

const VALID = /^\d{7,15}$/
const COOLDOWN_MS = 60_000
const lastTry = new Map()

const digitsOf = (value) => {
  if (typeof value !== 'string') return ''
  if (/@(lid|g\.us|newsletter|broadcast)/.test(value)) return ''

  const digits = value
    .split('@')[0]
    .split(':')[0]
    .replace(/\D/g, '')

  return VALID.test(digits) ? digits : ''
}

async function senderNumber(zuko) {
  const key = zuko.msg?.key || {}

  const list = [
    zuko.sender,
    key.participantAlt,
    key.remoteJidAlt,
    key.participant,
    key.remoteJid,
    zuko.jid
  ]

  for (const value of list) {
    const number = digitsOf(value)
    if (number) return number
  }

  const mapping = zuko.sock?.signalRepository?.lidMapping

  for (const value of list) {
    if (typeof value === 'string' && value.endsWith('@lid')) {
      try {
        const mapped = await mapping?.getPNForLID?.(value)
        const number = digitsOf(String(mapped || ''))
        if (number) return number
      } catch {}
    }
  }

  return ''
}

async function waitForPairCode(number, timeout = 30000) {
  const started = Date.now()

  while (Date.now() - started < timeout) {
    const result = zukoHub.pair.get(number)

    if (result?.status === 'ready' && result.code) {
      return result
    }

    if (result?.status === 'error') {
      throw new Error(result.error || 'WhatsApp imekataa pairing request')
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
  name: 'connect',
  aliases: ['connectbot'],
  desc: 'Pata pairing code ya kuconnect bot yako',

  async run(zuko) {
    const supplied = String(zuko.args?.[0] || '')
      .replace(/\D/g, '')

    const number = supplied || await senderNumber(zuko)

    if (!VALID.test(number)) {
      return zuko.reply(
        `📲 Tuma namba yako pamoja na country code:\n` +
        `*${zuko.prefix}connect 255712345678*`
      )
    }

    const wait = COOLDOWN_MS -
      (Date.now() - (lastTry.get(number) || 0))

    if (wait > 0) {
      return zuko.reply(
        `⏳ Subiri sekunde ${Math.ceil(wait / 1000)} kisha ujaribu tena.`
      )
    }

    if (zukoHub.pair.get(number)?.status === 'pending') {
      return zuko.reply('⏳ Ombi la namba hii linaendelea. Subiri kidogo.')
    }

    const registered = await zukoIsRegistered(number)

    if (registered) {
      await zukoResendWelcome(number)

      if (zukoHub.sessions.get(number)?.opened) {
        return zuko.reply('✅ Namba hii tayari imeconnect.')
      }

      await zukoStartSock(number)
      return zuko.reply('🔄 Namba hii ilishawahi kuunganishwa. Ninarudisha connection yake; pairing code mpya haihitajiki.')
    }

    if (
      zukoHub.sessions.size >= 50 &&
      !zukoHub.sessions.has(number)
    ) {
      return zuko.reply('❌ Server imejaa kwa sasa. Jaribu tena baadaye.')
    }

    lastTry.set(number, Date.now())

    try {
      if (!registered) {
        await zukoDropSession(number)
      }

      zukoHub.pair.set(number, {
        status: 'pending',
        at: Date.now()
      })

      await zuko.reply(
        `⏳ Natengeneza pairing code kwa +${number}...`
      )

      await zukoStartSock(number, {
        wantCode: true
      })

      const result = await waitForPairCode(number, 30000)

      if (result?.status === 'ready' && result.code) {
        const message =
          `🔐 *PAIRING CODE*\n\n` +
          `📱 Namba: +${number}\n` +
          `🔑 Code: *${result.code}*\n\n` +
          `Kwenye simu yako:\n` +
          `WhatsApp → Linked devices → Link a device → ` +
          `Link with phone number → weka code.`

        try {
          return await zuko.buttons({
            text: message,
            buttons: [
              {
                text: '📋 Copy Code',
                copy: result.code
              }
            ]
          })
        } catch {
          return zuko.reply(message)
        }
      }

      return zuko.reply(
        '⌛ Code haijapatikana kwa sasa. Jaribu tena baada ya dakika moja.'
      )
    } catch (error) {
      zukoHub.pair.set(number, {
        status: 'error',
        error: error?.message || String(error),
        at: Date.now()
      })

      return zuko.reply(
        `❌ Imeshindikana: ${error?.message || error}`
      )
    }
  }
  }
