import { zukoGet, zukoSet } from '../lib/zuko.store.js'

export default {
  name: 'autoread',
  owner: true,
  desc: 'Mark incoming messages as read',
  async run(z) {
    const cur = zukoGet(z.session.number, 'autoread', false)
    zukoSet(z.session.number, 'autoread', !cur)
    await z.reply(`⚙️ autoread is now ${!cur ? 'ON' : 'OFF'} for this connected account.`)
  }
}
