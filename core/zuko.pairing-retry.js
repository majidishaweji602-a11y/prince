/**
 * EXPERT Pair Code retry flow, adapted only to PRINCE's session/store names.
 * One in-flight request per session; stop as soon as the socket is replaced,
 * closed, opened, or WhatsApp marks the credentials as registered.
 */
export async function zukoRequestPairingCode({
  number, session, sock, creds, sleep, setPair, log = {},
  isLinked = (value) => value?.registered === true,
  delays = [2000, 2500, 3500, 5000, 6000]
}) {
  if (session.pairCodePromise) return session.pairCodePromise
  session.pairCodePromise = (async () => {
    let lastError = 'WhatsApp did not return a pairing code.'
    for (let attempt = 0; attempt < delays.length; attempt++) {
      await sleep(delays[attempt])
      if (session.sock !== sock || session.closed || session.opened || isLinked(creds)) {
        if (session.opened || isLinked(creds)) {
          setPair(number, null)
        } else if (session.sock !== sock || session.closed) {
          setPair(number, {
            status: 'error',
            error: 'The WhatsApp connection closed before a pairing code could be generated. Please try again.',
            at: Date.now()
          })
        }
        return
      }
      try {
        const rawCode = await sock.requestPairingCode(number)
        if (!rawCode) throw new Error('WhatsApp returned an empty pairing code.')
        const code = String(rawCode).match(/.{1,4}/g)?.join('-') || String(rawCode)
        setPair(number, { status: 'ready', code, at: Date.now() })
        log.ok?.(`pairing code generated for ${number}`)
        return
      } catch (e) {
        lastError = e?.message || String(e)
        log.warn?.(`pairing code attempt ${attempt + 1}/${delays.length} failed for ${number}: ${lastError}`)
      }
    }
    setPair(number, { status: 'error', error: lastError, at: Date.now() })
    log.err?.(`pairing code failed for ${number}: ${lastError}`)
  })().finally(() => { session.pairCodePromise = null })
  return session.pairCodePromise
}
