import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default {
  name: 'antipromote',
  desc: 'Undo unauthorized group promotions.',
  async run(zuko) {
    const key = 'antipromote'
    const current = zukoGet(zuko.session.number, key, false)
    zukoSet(zuko.session.number, key, !current)
    await zuko.reply(`🛡️ antipromote is now ${!current ? 'ON' : 'OFF'} for this connected account.`)
  }
}
