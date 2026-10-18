import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default {
  name: 'autoreact',
  desc: 'Automatically react to incoming messages.',
  async run(zuko) {
    const key = 'autoreact'
    const current = zukoGet(zuko.session.number, key, false)
    zukoSet(zuko.session.number, key, !current)
    await zuko.reply(`🛡️ autoreact is now ${!current ? 'ON' : 'OFF'} for this connected account.`)
  }
}
