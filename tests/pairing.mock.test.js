import test from 'node:test'
import assert from 'node:assert/strict'
import { zukoIsLinked } from '../core/zuko.auth.js'

test('an unregistered pairing attempt is not treated as linked just because creds.me was prefilled', () => {
  const pendingPairing = {
    registered: false,
    pairingCode: 'AB12CD34',
    me: { id: '255712345678@s.whatsapp.net', name: '~' }
  }
  assert.equal(zukoIsLinked(pendingPairing), false)
})

test('a QR pairing confirmed by WhatsApp is treated as linked even if registered is absent', () => {
  const confirmedPairing = {
    me: { id: '255712345678:12@s.whatsapp.net', name: 'Prince' },
    account: { details: Buffer.from('mock-account-details') }
  }
  assert.equal(zukoIsLinked(confirmedPairing), true)
})

test('the Baileys link-code success flag is treated as linked', () => {
  assert.equal(zukoIsLinked({
    registered: true,
    me: { id: '255712345678@s.whatsapp.net', name: '~' }
  }), true)
})

test('incomplete credentials are not treated as linked', () => {
  assert.equal(zukoIsLinked({ registered: false }), false)
  assert.equal(zukoIsLinked({ me: { id: '255712345678@s.whatsapp.net' } }), false)
})
