// Regression coverage for wrapped View Once messages and thumbnail-only paths.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = (await readFile(new URL('../commands/vv.js', import.meta.url), 'utf8'))
  .replace(/^import .*$/gm, '')
  .replace('export default {', 'module.exports = {')
const loadCommand = () => {
  const module = { exports: {} }
  const zukoCtx = (z) => z.ctx
  const zukoUnwrap = (message) => {
    let current = message
    for (let i = 0; i < 6 && current; i++) {
      const inner = current.ephemeralMessage?.message || current.viewOnceMessage?.message ||
        current.viewOnceMessageV2?.message || current.viewOnceMessageV2Extension?.message ||
        current.documentWithCaptionMessage?.message
      if (!inner) break
      current = inner
    }
    return current
  }
  const zukoDownload = async () => { throw new Error('unexpected fallback') }
  const zukoLog = { warn: () => {} }
  new Function('module', 'zukoCtx', 'zukoDownload', 'zukoUnwrap', 'zukoLog', source)(
    module, zukoCtx, zukoDownload, zukoUnwrap, zukoLog
  )
  return module.exports
}

test('.vv refreshes View Once media without a CDN URL and sends it to owner DM', async () => {
  const command = loadCommand()
  const original = { viewOnceMessageV2: { message: { imageMessage: {
    mediaKey: Buffer.from('key'),
    thumbnailDirectPath: '/thumbnail-only',
    caption: 'mock'
  } } } }
  const refreshed = { imageMessage: { url: 'https://mock.invalid/media', mediaKey: Buffer.from('key'), caption: 'mock' } }
  let downloads = 0
  let refreshes = 0
  const sent = []
  const replies = []
  const z = {
    jid: '12025550000@s.whatsapp.net',
    session: { number: '255695415218' },
    ctx: { quotedMessage: original, stanzaId: 'mock-id' },
    sock: {
      async updateMediaMessage(message) {
        refreshes++
        assert.equal(message.message.viewOnceMessageV2.message.imageMessage.mediaKey.toString(), 'key')
        return { key: message.key, message: refreshed }
      },
      async downloadMediaMessage(message) {
        downloads++
        if (downloads === 1) throw new Error('missing CDN URL')
        assert.equal(message.message.imageMessage.url, 'https://mock.invalid/media')
        return Buffer.from('mock-image-bytes')
      },
      async sendMessage(jid, payload) { sent.push({ jid, payload }) }
    },
    async reply(message) { replies.push(message) }
  }
  await command.run(z)
  assert.equal(refreshes, 1)
  assert.equal(downloads, 2)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].jid, '255695415218@s.whatsapp.net')
  assert.equal(sent[0].payload.image.toString(), 'mock-image-bytes')
  assert.deepEqual(replies, ['✅ Media sent to your WhatsApp DM.'])
})

test('.vv gives a useful prompt when no quoted message exists', async () => {
  const command = loadCommand()
  const replies = []
  await command.run({
    ctx: {},
    async reply(message) { replies.push(message) }
  })
  assert.match(replies[0], /Reply to a photo, video, voice note/)
})

test('.vv rejects empty downloads and does not send a message', async () => {
  const command = loadCommand()
  const replies = []
  let sends = 0
  const z = {
    jid: '12025550000@s.whatsapp.net',
    session: { number: '255695415218' },
    ctx: { quotedMessage: { videoMessage: { url: 'https://mock.invalid/video' } }, stanzaId: 'empty-id' },
    sock: {
      async downloadMediaMessage() { return Buffer.alloc(0) },
      async sendMessage() { sends++ }
    },
    async reply(message) { replies.push(message) }
  }
  await command.run(z)
  assert.equal(sends, 0)
  assert.match(replies[0], /Could not download media/)
})
