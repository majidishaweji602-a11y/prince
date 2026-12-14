// ⟦ZUKO⟧ Pair Code retry flow. Keep a request alive across ordinary socket reconnects.
export async function zukoRequestPairingCode({
  number, session, sock, creds, sleep, setPair, log = {},
  isLinked = (value) => value?.registered === true,
  delays = [2000, 2500, 3500, 5000, 6000]
}) {
  // Deduplicate per socket, not per session: a replacement socket must be
  // able to request a code while the old socket's sleep is still pending.
  if (session.pairCodePromise && session.pairCodePromiseSock === sock) return session.pairCodePromise

  const promise = (async () => {
    let lastError = 'WhatsApp did not return a pairing code.'
    for (let attempt = 0; attempt < delays.length; attempt++) {
      await sleep(delays[attempt])
      if (session.sock !== sock) return

      // Ordinary disconnects are recoverable. The socket supervisor reconnects
      // with wantCode preserved; the new socket starts a fresh code request.
      if (session.closed) {
        if (!session.opened && !isLinked(creds)) setPair(number, { status: 'recovering', at: Date.now() })
        return
      }
      if (session.opened || isLinked(creds)) {
        setPair(number, null)
        return
      }

      try {
        const rawCode = await sock.requestPairingCode(number)
        if (!rawCode) throw new Error('WhatsApp returned an empty pairing code.')
        if (session.sock !== sock || session.closed) return
        const code = String(rawCode).match(/.{1,4}/g)?.join('-') || String(rawCode)
        setPair(number, { status: 'ready', code, at: Date.now() })
        log.ok?.(`pairing code generated for ${number}`)
        return
      } catch (e) {
        lastError = e?.message || String(e)
        log.warn?.(`pairing code attempt ${attempt + 1}/${delays.length} failed for ${number}: ${lastError}`)
        if (session.sock !== sock || session.closed) {
          if (session.sock === sock && !session.opened && !isLinked(creds)) {
            setPair(number, { status: 'recovering', at: Date.now() })
          }
          return
        }
      }
    }
    if (session.sock === sock && !session.closed && !session.opened && !isLinked(creds)) {
      setPair(number, { status: 'error', error: lastError, at: Date.now() })
      log.err?.(`pairing code failed for ${number}: ${lastError}`)
    }
  })()

  session.pairCodePromise = promise
  session.pairCodePromiseSock = sock
  try {
    return await promise
  } finally {
    if (session.pairCodePromise === promise) {
      session.pairCodePromise = null
      session.pairCodePromiseSock = null
    }
  }
}
