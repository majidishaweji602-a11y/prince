import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default {
  name: 'antiedit',
  desc: 'Send edited-message copies to this linked account owner DM.',
  async run(zuko) {
    const key = 'antiedit'
    const current = zukoGet(zuko.session.number, key, false)
    zukoSet(zuko.session.number, key, !current)
    await zuko.reply(`🛡️ antiedit is now ${!current ? 'ON' : 'OFF'} for this connected account.`)
  }
}
