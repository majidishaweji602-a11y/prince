import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default {
  name: 'antidemote',
  desc: 'Undo unauthorized group demotions.',
  async run(zuko) {
    const key = 'antidemote'
    const current = zukoGet(zuko.session.number, key, false)
    zukoSet(zuko.session.number, key, !current)
    await zuko.reply(`🛡️ antidemote is now ${!current ? 'ON' : 'OFF'} for this connected account.`)
  }
}
