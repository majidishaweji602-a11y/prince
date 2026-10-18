import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default { name:'savestatus', desc:'Toggle saving incoming WhatsApp statuses to owner DM.', async run(zuko) {
 const key='savestatus', next=!zukoGet(zuko.session.number,key,false)
 zukoSet(zuko.session.number,key,next)
 await zuko.reply(`📥 Save Status is now ${next?'ON':'OFF'}. New statuses will ${next?'be copied to this linked account owner DM':'not be copied'}.`)
} }
