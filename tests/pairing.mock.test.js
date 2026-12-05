import test from 'node:test'
import assert from 'node:assert/strict'
import { zukoRequestPairingCode } from '../core/zuko.pairing-retry.js'

const wait = async () => {}

test('formats a returned pairing code and marks it ready', async () => {
  const session = { sock: null, closed: false, opened: false }
  const sock = { requestPairingCode: async () => 'ABCD1234' }
  session.sock = sock
  const pair = new Map()
  await zukoRequestPairingCode({
    number: '255712345678', session, sock, creds: {},
    sleep: wait, setPair: (n, v) => v ? pair.set(n, v) : pair.delete(n),
    delays: [0]
  })
  assert.equal(pair.get('255712345678')?.status, 'ready')
  assert.equal(pair.get('255712345678')?.code, 'ABCD-1234')
})

test('retries transient errors and succeeds on a later attempt', async () => {
  const session = { sock: null, closed: false, opened: false }
  let calls = 0
  const sock = { requestPairingCode: async () => {
    calls++
    if (calls === 1) throw new Error('socket not ready')
    return 'WXYZ9876'
  } }
  session.sock = sock
  const pair = new Map()
  await zukoRequestPairingCode({
    number: '255712345678', session, sock, creds: {},
    sleep: wait, setPair: (n, v) => v ? pair.set(n, v) : pair.delete(n),
    delays: [0, 0]
  })
  assert.equal(calls, 2)
  assert.equal(pair.get('255712345678')?.code, 'WXYZ-9876')
})

test('does not request a code after socket replacement', async () => {
  let calls = 0
  const oldSock = { requestPairingCode: async () => { calls++; return 'ABCD1234' } }
  const session = { sock: {}, closed: false, opened: false }
  const pair = new Map()
  await zukoRequestPairingCode({
    number: '255712345678', session, sock: oldSock, creds: {},
    sleep: wait, setPair: (n, v) => v ? pair.set(n, v) : pair.delete(n),
    delays: [0]
  })
  assert.equal(calls, 0)
  assert.equal(pair.get('255712345678')?.status, 'error')
})

test('stops when credentials are already linked', async () => {
  let calls = 0
  const sock = { requestPairingCode: async () => { calls++; return 'ABCD1234' } }
  const session = { sock, closed: false, opened: false }
  const pair = new Map()
  await zukoRequestPairingCode({
    number: '255712345678', session, sock, creds: { registered: true },
    isLinked: c => c.registered === true,
    sleep: wait, setPair: (n, v) => v ? pair.set(n, v) : pair.delete(n),
    delays: [0]
  })
  assert.equal(calls, 0)
  assert.equal(pair.has('255712345678'), false)
})

test('deduplicates concurrent pairing requests for one session', async () => {
  let calls = 0
  let release
  const gate = new Promise(resolve => { release = resolve })
  const sock = { requestPairingCode: async () => { calls++; await gate; return 'ABCD1234' } }
  const session = { sock, closed: false, opened: false }
  const pair = new Map()
  const args = {
    number: '255712345678', session, sock, creds: {},
    sleep: wait, setPair: (n, v) => v ? pair.set(n, v) : pair.delete(n),
    delays: [0]
  }
  const first = zukoRequestPairingCode(args)
  const second = zukoRequestPairingCode(args)
  await Promise.resolve()
  release()
  await Promise.all([first, second])
  assert.equal(calls, 1)
})
