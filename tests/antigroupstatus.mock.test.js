import test from 'node:test'
import assert from 'node:assert/strict'
import { zukoIsGroupStatus } from '../lib/zuko.antibot.js'
import { zukoDeleteMessage } from '../lib/zuko.shield.js'

// Mirrors the envelope produced by commands/grouppost.js after generateWAMessageContent.
const groupStatusMessage = {
  messageContextInfo: { messageSecret: Buffer.alloc(32) },
  groupStatusMessageV2: {
    message: {
      conversation: 'fake status payload',
      messageContextInfo: { messageSecret: Buffer.alloc(32) }
    }
  }
}

test('detects the exact groupStatusMessageV2 envelope used by .grouppost', () => {
  assert.equal(zukoIsGroupStatus(groupStatusMessage), true)
})

test('fake socket receives a group-status revoke with LID author and required metadata', async () => {
  let relayed = null
  const fakeSock = {
    user: { id: '255700000001@s.whatsapp.net' },
    relayMessage: async (...args) => { relayed = args }
  }
  const fakeIncoming = {
    key: {
      remoteJid: '120363000000000000@g.us',
      id: 'FAKE-GROUP-STATUS-ID',
      fromMe: false,
      participant: '255700000002@s.whatsapp.net',
      participantAlt: '123456789012345@lid'
    },
    message: groupStatusMessage
  }

  await zukoDeleteMessage(fakeSock, fakeIncoming.key.remoteJid, fakeIncoming, 'antigroupstatus')

  assert.ok(relayed, 'relayMessage should be called')
  const [jid, revokeMessage, options] = relayed
  assert.equal(jid, fakeIncoming.key.remoteJid)
  assert.ok(revokeMessage.protocolMessage, 'a protocol revoke should be relayed')
  assert.equal(revokeMessage.protocolMessage.key.id, 'FAKE-GROUP-STATUS-ID')
  assert.equal(revokeMessage.protocolMessage.key.participant, '123456789012345@lid')
  assert.equal(options.additionalAttributes.edit, '8')
  assert.deepEqual(options.additionalNodes, [{
    tag: 'meta',
    attrs: { is_group_status: 'true', origin: 'group_status' }
  }])
})

test('detects WhatsApp group-status context metadata', () => {
  assert.equal(zukoIsGroupStatus({ imageMessage: { caption: 'group status' } }, { isGroupStatus: true }), true)
})

test('does not classify an ordinary text message as group status', () => {
  assert.equal(zukoIsGroupStatus({ conversation: 'hello group' }), false)
})
