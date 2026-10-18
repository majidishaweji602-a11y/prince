import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default { name:'anticall', desc:'Toggle automatic rejection of incoming WhatsApp calls.', async run(zuko) {
 const key='anticall', next=!zukoGet(zuko.session.number,key,false)
 zukoSet(zuko.session.number,key,next)
 await zuko.reply(`📵 Anticall is now ${next?'ON':'OFF'}.`)
} }
