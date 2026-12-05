import test from 'node:test'
import assert from 'node:assert/strict'
import { zukoStatusPoster } from '../lib/zuko.status.js'

test('resolves a LID status publisher and prefers its PN alternate for receipts', () => {
  const result = zukoStatusPoster({
    key: {
      participant: '123456789012345@lid',
      participantAlt: '255700000001@s.whatsapp.net',
      remoteJid: 'status@broadcast'
    }
  })
  assert.deepEqual(result, {
    poster: '123456789012345@lid',
    posterPn: '255700000001@s.whatsapp.net'
  })
})

test('uses remoteJidAlt when Baileys omits participant fields', () => {
  const result = zukoStatusPoster({
    key: {
      remoteJid: 'status@broadcast',
      remoteJidAlt: '255700000002@s.whatsapp.net'
    }
  })
  assert.deepEqual(result, {
    poster: '255700000002@s.whatsapp.net',
    posterPn: '255700000002@s.whatsapp.net'
  })
})

test('uses senderRemoteJidAlt as a final publisher fallback', () => {
  const result = zukoStatusPoster({
    key: { remoteJid: 'status@broadcast' },
    senderRemoteJidAlt: '255700000003@s.whatsapp.net'
  })
  assert.deepEqual(result, {
    poster: '255700000003@s.whatsapp.net',
    posterPn: '255700000003@s.whatsapp.net'
  })
})
