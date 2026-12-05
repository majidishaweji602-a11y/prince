// ⟦ZUKO⟧ conservative detector used by antibot.
// WhatsApp does not expose a trustworthy "this sender is a bot" flag.
// Only retain narrowly recognizable Baileys-generated message IDs; never infer
// bot status from arbitrary ID length, message text, or interactive message type.
export function zukoLooksLikeBot(msg) {
  const id = String(msg?.key?.id || '')
  if (/^BAE5[0-9A-F]{12}$/i.test(id)) return 'baileys-id'
  if (/^3EB0[0-9A-F]{18}$/i.test(id)) return 'baileys-v2-id'
  return null
}

import { zukoHub } from '../core/zuko.hub.js'
import { zukoNumber } from './zuko.utils.js'
export function zukoIsOwnSession(msg) {
  const ids = [msg.key.participant, msg.key.participantAlt].filter(Boolean).map(zukoNumber)
  return ids.some((i) => zukoHub.sessions.has(i))
}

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
