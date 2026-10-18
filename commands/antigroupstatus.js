import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default {
  name: 'antigroupstatus',
  desc: 'Block group status-like media updates.',
  async run(zuko) {
    const key = 'antigroupstatus'
    const current = zukoGet(zuko.session.number, key, false)
    zukoSet(zuko.session.number, key, !current)
    await zuko.reply(`🛡️ antigroupstatus is now ${!current ? 'ON' : 'OFF'} for this connected account.`)
  }
}
