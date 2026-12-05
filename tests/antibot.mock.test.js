import test from 'node:test'
import assert from 'node:assert/strict'
import { zukoLooksLikeBot } from '../lib/zuko.antibot.js'

test('detects legacy bot-only interactive message types', () => {
  assert.equal(zukoLooksLikeBot({
    key: { id: 'A_NORMAL_LOOKING_ID' },
    message: { buttonsMessage: { contentText: 'bot menu' } }
  }), 'legacy-bot-message-type')
})

test('detects legacy bot-only messages inside ephemeral wrappers', () => {
  assert.equal(zukoLooksLikeBot({
    message: {
      ephemeralMessage: {
        message: { listMessage: { title: 'Bot menu' } }
      }
    }
  }), 'legacy-bot-message-type')
})

test('does not classify ordinary user commands as bots', () => {
  for (const text of ['.menu', '!play song', '/ping', 'hello']) {
    assert.equal(zukoLooksLikeBot({
      key: { id: '1234567890123456' },
      message: { conversation: text }
    }), null, text)
  }
})

test('does not classify messages from ID shape alone', () => {
  for (const id of ['BAE5AABBCCDDEEFF', '3EB01234567890123456', 'short', '1234567890123456']) {
    assert.equal(zukoLooksLikeBot({
      key: { id },
      message: { conversation: 'ordinary text' }
    }), null, id)
  }
})

test('does not treat modern interactive responses or normal message content as bot evidence', () => {
  for (const message of [
    { interactiveMessage: { body: { text: 'hello' } } },
    { interactiveResponseMessage: { nativeFlowResponseMessage: { paramsJson: '{"id":"menu"}' } } },
    { templateButtonReplyMessage: { selectedId: 'menu' } },
    { conversation: '.menu' }
  ]) {
    assert.equal(zukoLooksLikeBot({ key: { id: 'NORMAL123' }, message }), null)
  }
})
