/**
 * Pairing-code retry coordinator. Kept independent from Baileys so its
 * lifecycle can be exercised against a deterministic fake WhatsApp socket.
 */
export async function zukoRequestPairingCode({
  number, session, sock, creds, isLinked, sleep, setPair, log = {},
  delays = [2000, 2500, 3500, 5000, 6000]
}) {
  if (session.pairCodePromise) return session.pairCodePromise
  session.pairCodePromise = (async () => {
    let lastError = 'WhatsApp did not return a pairing code.'
    for (let attempt = 0; attempt < delays.length; attempt++) {
      await sleep(delays[attempt])
      if (session.sock !== sock || session.closed || session.opened || isLinked(creds)) {
        if (session.opened || isLinked(creds)) setPair(number, null)
        else if (session.sock !== sock || session.closed) {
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
        const normalizedCode = String(rawCode).replace(/[\s-]/g, '').toUpperCase()
        if (!/^[A-Z0-9]{8}$/.test(normalizedCode)) throw new Error('WhatsApp returned a malformed pairing code.')
        // Keep the exact four-four display format used by the last working version.
        const code = `${normalizedCode.slice(0, 4)}-${normalizedCode.slice(4)}`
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
