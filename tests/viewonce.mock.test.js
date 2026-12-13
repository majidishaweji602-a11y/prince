import test from 'node:test'
import assert from 'node:assert/strict'
import { findCachedViewOnce, isViewOnce, unwrapViewOnce } from '../lib/viewOnce.js'

test('detects current View Once v2 and extracts the media message', () => {
  const message = { viewOnceMessageV2: { message: { imageMessage: { viewOnce: true } } } }
  assert.equal(isViewOnce(message), true)
  assert.deepEqual(unwrapViewOnce(message), { imageMessage: { viewOnce: true } })
})

test('detects View Once nested inside ephemeral and document wrappers', () => {
  const message = { ephemeralMessage: { message: { documentWithCaptionMessage: { message: {
    viewOnceMessageV2Extension: { message: { videoMessage: {} } }
  } } } } }
  assert.equal(isViewOnce(message), true)
  assert.deepEqual(unwrapViewOnce(message), { videoMessage: {} })
})

test('does not classify ordinary media as View Once', () => {
  assert.equal(isViewOnce({ imageMessage: { url: 'https://example.invalid/image' } }), false)
})

test('finds a View Once message when WhatsApp reports a PN/LID chat-key mismatch', () => {
  const target = { key: { id: 'msg-1', remoteJid: '123@lid' }, message: {
    viewOnceMessageV2: { message: { imageMessage: {} } }
  } }
  const byChat = new Map()
  const byId = new Map([['255700000000:msg-1', target]])
  assert.equal(findCachedViewOnce(byChat, byId, '255700000000', '255700000000@s.whatsapp.net', 'msg-1'), target)
})

test('does not return a cached ordinary message by ID', () => {
  const target = { key: { id: 'msg-2' }, message: { imageMessage: {} } }
  assert.equal(findCachedViewOnce(new Map(), new Map([['255700000000:msg-2', target]]),
    '255700000000', 'chat@g.us', 'msg-2'), null)
})
