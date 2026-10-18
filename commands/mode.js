// ⟦ZUKO⟧ .mode public|private  (per linked account)
import { zukoSet } from '../lib/zuko.store.js'

export default {
  name: 'mode',
  owner: true,
  desc: 'Set public/private mode',
  async run(zuko) {
    const m = (zuko.args[0] || '').toLowerCase()
    if (!['public', 'private'].includes(m)) {
      return zuko.buttons({
        text: `⚙️ Mode is *${zuko.mode}*`,
        buttons: [{ id: '.mode public', text: '🌍 Public' }, { id: '.mode private', text: '🔒 Private' }]
      })
    }
    zukoSet(zuko.session.number, 'mode', m)
    await zuko.reply(`✅ Mode set to *${m}*`)
  }
}
