// ⟦ZUKO⟧ .joingroup — target of the welcome message's "Group" button: the bot joins the group for the user
import { zukoCfg } from '../config/zuko.config.js'

const codeOf = (l) => String(l || '').match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/i)?.[1] || null

export default {
  name: 'joingroup',
  aliases: ['joingrp'],
  desc: 'Join the official group automatically',
  async run(zuko) {
    const codes = (zukoCfg.autoJoinGroups?.links || []).map(codeOf).filter(Boolean)
    if (!codes.length) return zuko.reply('❌ No group is configured.')
    let ok = 0
    for (const code of codes) {
      try { await zuko.sock.groupAcceptInvite(code); ok++ }
      catch (e) { if (/already|exist/i.test(String(e?.message || e))) ok++ }
    }
    return zuko.reply(ok ? '✅ You have joined the group.' : '❌ Could not join the group (link expired or admin approval needed). Try again later.')
  }
}
