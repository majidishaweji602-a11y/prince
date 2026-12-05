import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import ig from '../commands/ig.js'

test('Instagram command downloads and sends videos using a mock API/media server', async () => {
  const oldAdapter = axios.defaults.adapter
  const oldApi = process.env.IG_API_URL
  const sent = []
  const replies = []
  const reactions = []
  process.env.IG_API_URL = 'http://mock-api.local/instagram'
  axios.defaults.adapter = async (config) => {
    if (config.url === process.env.IG_API_URL) {
      assert.equal(config.params.url, 'https://www.instagram.com/share/BCRyAnQeRM')
      return {
        data: {
          status: true,
          result: [
            { type: 'video', url: 'https://dl.snapcdn.app/mock-video-1' },
            { type: 'video', url: 'https://dl.snapcdn.app/mock-video-2' },
            { type: 'image', url: 'https://dl.snapcdn.app/mock-image' }
          ]
        },
        status: 200, statusText: 'OK', headers: {}, config
      }
    }
    if (String(config.url).startsWith('https://dl.snapcdn.app/')) {
      return {
        data: Buffer.from('mock-mp4-data'),
        status: 200, statusText: 'OK', headers: { 'content-type': 'video/mp4' }, config
      }
    }
    throw new Error('Unexpected mock request: ' + config.url)
  }

  const zuko = {
    text: 'https://www.instagram.com/share/BCRyAnQeRM',
    jid: 'mock@s.whatsapp.net',
    msg: { key: 'mock-message' },
    reply: async (message) => replies.push(message),
    react: async (emoji) => reactions.push(emoji),
    sock: {
      sendMessage: async (jid, payload, options) => sent.push({ jid, payload, options })
    }
  }

  try {
    await ig.run(zuko)
    assert.equal(sent.length, 2)
    assert.ok(sent.every((item) => item.payload.mimetype === 'video/mp4'))
    assert.ok(sent.every((item) => item.payload.video.equals(Buffer.from('mock-mp4-data'))))
    assert.ok(replies.some((message) => message.includes('Video 2 zimepakuliwa')))
    assert.ok(reactions.includes('✅'))
  } finally {
    axios.defaults.adapter = oldAdapter
    if (oldApi === undefined) delete process.env.IG_API_URL
    else process.env.IG_API_URL = oldApi
  }
})

test('Instagram command rejects non-Instagram URLs', async () => {
  const replies = []
  await ig.run({
    text: 'https://example.com/video.mp4',
    reply: async (message) => replies.push(message)
  })
  assert.ok(replies[0].includes('link halali ya Instagram'))
})
