// Resolve the status publisher across Baileys PN/LID addressing variants.
export function zukoStatusPoster(msg) {
  const key = msg?.key || {}
  const candidates = [
    key.participant,
    msg?.participant,
    key.participantAlt,
    key.remoteJidAlt,
    msg?.participantAlt,
    msg?.senderRemoteJid,
    msg?.senderRemoteJidAlt
  ].filter((jid) => typeof jid === 'string' && jid.length > 0)

  const poster = candidates[0] || null
  const posterPn = candidates.find((jid) => jid.endsWith('@s.whatsapp.net')) || null
  return { poster, posterPn }
}
