import test from 'node:test'
import assert from 'node:assert/strict'
import { zukoRequestPairingCode } from '../core/zuko.pairing-retry.js'

const makeHarness = (requestPairingCode, overrides = {}) => {
  const pair = new Map()
  const waits = []
  const session = { sock: null, closed: false, opened: false, pairCodePromise: null }
  const sock = { requestPairingCode }
  session.sock = sock
  const run = () => zukoRequestPairingCode({
    number: '255712345678',
    session,
    sock,
    creds: {},
    isLinked: () => false,
    sleep: async (ms) => { waits.push(ms) },
    setPair: (n, value) => value ? pair.set(n, value) : pair.delete(n),
    delays: [1, 2, 3, 4],
    ...overrides
  })
  return { pair, waits, session, sock, run }
}

test('fake WhatsApp server: retries temporary negotiation failures then publishes an 8-character code', async () => {
  let calls = 0
  const h = makeHarness(async () => {
    calls++
    if (calls < 3) throw new Error('socket is not ready')
    return 'ab12-cd34'
  })
  await h.run()
  assert.equal(calls, 3)
  assert.deepEqual(h.waits, [1, 2, 3])
  assert.equal(h.pair.get('255712345678').status, 'ready')
  assert.equal(h.pair.get('255712345678').code, 'AB12-CD34')
})

test('fake WhatsApp server: malformed codes are rejected and retries are bounded', async () => {
  let calls = 0
  const h = makeHarness(async () => { calls++; return 'BAD' })
  await h.run()
  assert.equal(calls, 4)
  assert.equal(h.pair.get('255712345678').status, 'error')
  assert.match(h.pair.get('255712345678').error, /malformed/)
})

test('fake WhatsApp server: closed/replaced socket is not used for another request', async () => {
  let calls = 0
  const h = makeHarness(async () => { calls++; return 'AB12CD34' })
  h.session.sock = { requestPairingCode: async () => 'ZZ99YY88' }
  await h.run()
  assert.equal(calls, 0)
  assert.equal(h.pair.get('255712345678').status, 'error')
})

test('fake WhatsApp server: a session that becomes linked stops code generation', async () => {
  let calls = 0
  let linked = false
  const h = makeHarness(async () => { calls++; return 'AB12CD34' }, { isLinked: () => linked })
  h.session.opened = true
  linked = true
  await h.run()
  assert.equal(calls, 0)
  assert.equal(h.pair.has('255712345678'), false)
})

test('concurrent requests share one in-flight pairing operation', async () => {
  let calls = 0
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const h = makeHarness(async () => { calls++; await gate; return 'AB12CD34' })
  const first = h.run()
  const second = h.run()
  await Promise.resolve()
  release()
  await Promise.all([first, second])
  assert.equal(calls, 1)
  assert.equal(h.pair.get('255712345678').code, 'AB12-CD34')
})
