import { zukoHub } from '../core/zuko.hub.js'
export default { name:'listpair', aliases:['listpairs'], desc:'List connected accounts.', async run(zuko) {
 if(!zuko.isOwner) return zuko.reply('⛔ Owner only.')
 const rows=[...zukoHub.sessions.values()].map(s=>`${s.opened?'🟢':'🔴'} ${s.number} — ${s.opened?'connected':'offline'}`)
 await zuko.reply(rows.length?`🔗 Linked accounts (${rows.length})\n\n${rows.join('\n')}`:'No paired accounts found.')
} }
