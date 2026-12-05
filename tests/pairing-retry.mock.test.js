import test from 'node:test'
import assert from 'node:assert/strict'
import { zukoRequestPairingCode } from '../core/zuko.pairing-retry.js'

const tick = () => new Promise((resolve) => setImmediate(resolve))

test('ordinary socket close leaves pairing recoverable, not failed', async () => {
  const states = []
  const sock = { requestPairingCode: async () => 'ABCD1234' }
  const session = { sock, closed: true, opened: false }
  await zukoRequestPairingCode({
    number: '255700000001', session, sock, creds: {},
    sleep: async () => {},
    setPair: (_, state) => states.push(state),
    delays: [0]
  })
  assert.equal(states.at(-1).status, 'recovering')
})

test('replacement socket can request a code while old socket retry is sleeping', async () => {
  let releaseOld
  const oldSleep = new Promise((resolve) => { releaseOld = resolve })
  const oldSock = { requestPairingCode: async () => 'OLD-CODE' }
  const newSock = { requestPairingCode: async () => 'ABCD1234' }
  const session = { sock: oldSock, closed: false, opened: false }
  const states = []
  const setPair = (_, state) => states.push(state)

  const oldRequest = zukoRequestPairingCode({
    number: '255700000002', session, sock: oldSock, creds: {},
    sleep: () => oldSleep, setPair, delays: [0]
  })
  await tick()
  session.sock = newSock
  const newRequest = zukoRequestPairingCode({
    number: '255700000002', session, sock: newSock, creds: {},
    sleep: async () => {}, setPair, delays: [0]
  })
  await newRequest
  releaseOld()
  await oldRequest

  assert.equal(states.at(-1).status, 'ready')
  assert.equal(states.at(-1).code, 'ABCD-1234')
  assert.equal(session.pairCodePromise, null)
})

test('failed code attempts set error only while the same socket remains active', async () => {
  const states = []
  const sock = { requestPairingCode: async () => { throw new Error('temporary failure') } }
  const session = { sock, closed: false, opened: false }
  await zukoRequestPairingCode({
    number: '255700000003', session, sock, creds: {},
    sleep: async () => {},
    setPair: (_, state) => states.push(state),
    delays: [0, 0]
  })
  assert.equal(states.at(-1).status, 'error')
  assert.match(states.at(-1).error, /temporary failure/)
})
