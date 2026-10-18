import { zukoGet, zukoSet } from '../lib/zuko.store.js'

export default {
  name: 'autotyping',
  owner: true,
  desc: 'Show typing… while a command runs',
  async run(z) {
    const cur = zukoGet(z.session.number, 'autotyping', false)
    zukoSet(z.session.number, 'autotyping', !cur)
    await z.reply(`⚙️ autotyping is now ${!cur ? 'ON' : 'OFF'} for this connected account.`)
  }
}
