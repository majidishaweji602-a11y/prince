// ⟦ZUKO⟧ conservative detector used by antibot.
// WhatsApp message IDs are not a reliable way to identify bots: normal clients can
// produce short/nonstandard IDs, so never classify a sender from ID shape alone.
// Legacy interactive payloads are retained as the only message-level signal.
const BOT_ONLY_TYPES = ['buttonsMessage', 'listMessage', 'templateMessage']

export function zukoLooksLikeBot(msg, content) {
  if (!content || typeof content !== 'object') return null
  return BOT_ONLY_TYPES.some((type) => content[type]) ? 'legacy-bot-message-type' : null
}

/** true when the sender is one of the accounts linked to THIS bot (never punished by antibot) */
export function zukoIsOwnSession(msg) {
  const ids = [msg.key.participant, msg.key.participantAlt].filter(Boolean).map(zukoNumber)
  return ids.some((i) => zukoHub.sessions.has(i))
}

/** true when the message is a WhatsApp *group status* post (looks for any groupStatus* key a few levels deep) */
export function zukoIsGroupStatus(content, ctxInfo) {
  if (!content) return false
  if (ctxInfo?.isGroupStatus) return true
  const seen = new Set()
  const walk = (o, d) => {
    if (!o || typeof o !== 'object' || d > 5 || seen.has(o)) return false
    seen.add(o)
    for (const k of Object.keys(o)) {
      if (/^groupStatus/i.test(k) && o[k]) return true
      if (k === 'isGroupStatus' && o[k] === true) return true
      const v = o[k]
      if (v && typeof v === 'object' && !(v instanceof Uint8Array) && walk(v, d + 1)) return true
    }
    return false
  }
  return walk(content, 0)
}
