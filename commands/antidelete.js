import { zukoGet, zukoSet } from '../lib/zuko.store.js'
export default {
  name: 'antidelete',
  desc: 'Send deleted-message copies to this linked account owner DM.',
  async run(zuko) {
    const key = 'antidelete'
    const current = zukoGet(zuko.session.number, key, false)
    zukoSet(zuko.session.number, key, !current)
    await zuko.reply(`🛡️ antidelete is now ${!current ? 'ON' : 'OFF'} for this connected account.`)
  }
}
