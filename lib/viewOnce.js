const WRAPPERS = [
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'ephemeralMessage',
  'documentWithCaptionMessage'
]

export function unwrapViewOnce(message) {
  let current = message
  for (let i = 0; i < 6 && current; i++) {
    const wrapper = WRAPPERS.find((key) => current[key]?.message)
    if (!wrapper) break
    current = current[wrapper].message
  }
  return current || {}
}

export function isViewOnce(message) {
  let current = message
  for (let i = 0; i < 6 && current; i++) {
    if (current.viewOnceMessage || current.viewOnceMessageV2 || current.viewOnceMessageV2Extension) return true
    const mediaKey = Object.keys(current).find((key) => /^(image|video|audio|sticker|document)Message$/.test(key))
    if (mediaKey && current[mediaKey]?.viewOnce) return true
    const wrapper = WRAPPERS.find((key) => current[key]?.message)
    if (!wrapper) break
    current = current[wrapper].message
  }
  return false
}

export function findCachedViewOnce(byChat, byId, sessionNumber, remoteJid, messageId) {
  if (!messageId) return null
  const direct = byChat.get(`${sessionNumber}:${remoteJid}:${messageId}`)
  if (direct && isViewOnce(direct.message)) return direct
  const fallback = byId.get(`${sessionNumber}:${messageId}`)
  return fallback && isViewOnce(fallback.message) ? fallback : null
}
