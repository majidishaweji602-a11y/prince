import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default { name: 'autobio', desc: 'Toggle automatic profile bio/status.', async run(zuko) {
 const key='autobio', current=zukoGet(zuko.session.number,key,true), next=!current
 zukoSet(zuko.session.number,key,next)
 if(next) { try { await zuko.sock.updateProfileStatus('⚡ 𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸 • Online'); } catch {} }
 await zuko.reply(`📝 Autobio is now ${next?'ON':'OFF'}.`)
} }
