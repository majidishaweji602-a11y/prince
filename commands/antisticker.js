import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default {
  name: 'antisticker',
  desc: 'Delete stickers in groups.',
  async run(zuko) {
    const key = 'antisticker'
    const current = zukoGet(zuko.session.number, key, false)
    zukoSet(zuko.session.number, key, !current)
    await zuko.reply(`🛡️ antisticker is now ${!current ? 'ON' : 'OFF'} for this connected account.`)
  }
}
