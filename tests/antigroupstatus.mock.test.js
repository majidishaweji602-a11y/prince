import test from 'node:test'
import assert from 'node:assert/strict'
import { zukoIsGroupStatus } from '../lib/zuko.antibot.js'
import { zukoDeleteMessage } from '../lib/zuko.shield.js'
import { encodeWAMessage } from '@rennzsync/baileys'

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

test('sends WhatsApp encrypted status revoke stanza with LID author', async () => {
  let sentNode = null
  let encrypted = null
  const fakeSock = {
    user: { id: '255700000001@s.whatsapp.net', lid: '123456789012345@lid' },
    groupMetadata: async () => ({ addressingMode: 'lid' }),
    signalRepository: {
      encryptGroupMessage: async (args) => {
        encrypted = args
        return { ciphertext: Buffer.from('encrypted-status-revoke') }
      }
    },
    sendNode: async (node) => { sentNode = node }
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

  assert.ok(encrypted, 'group message should be encrypted before sending')
  assert.equal(encrypted.group, fakeIncoming.key.remoteJid)
  assert.equal(encrypted.meId, fakeSock.user.lid)
  assert.deepEqual(encrypted.data, encodeWAMessage({
    protocolMessage: {
      key: {
        remoteJid: fakeIncoming.key.remoteJid,
        fromMe: false,
        id: fakeIncoming.key.id,
        participant: fakeIncoming.key.participantAlt
      },
      type: 0
    },
    messageContextInfo: {}
  }))
  assert.equal(sentNode.tag, 'status')
  assert.equal(sentNode.attrs.to, fakeIncoming.key.remoteJid)
  assert.equal(sentNode.attrs.type, 'text')
  assert.equal(sentNode.content[0].tag, 'enc')
  assert.equal(sentNode.content[0].attrs.type, 'skmsg')
})

test('detects WhatsApp group-status context metadata', () => {
  assert.equal(zukoIsGroupStatus({ imageMessage: { caption: 'group status' } }, { isGroupStatus: true }), true)
})

test('does not classify an ordinary text message as group status', () => {
  assert.equal(zukoIsGroupStatus({ conversation: 'hello group' }), false)
})
