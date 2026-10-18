// ⟦ZUKO⟧ .antitag on|off|warn|delete|kick|limit <n>|max <n> — blocks mass member tagging from non-admins
import { zukoGet, zukoSet } from '../lib/zuko.store.js'
import { zukoShieldCommand } from '../lib/zuko.shield.js'
export default zukoShieldCommand({
  name: 'antitag',
  desc: 'Delete messages that tag many members (non-admins)',
  label: 'Deletes messages tagging too many members at once.',
  extra: {
    sub: 'max',
    usage: '.antitag max <n> — tags allowed per message',
    run: (z, val) => {
      const n = parseInt(val, 10)
      if (!n || n < 2 || n > 100) return z.reply(`Usage: .antitag max <2-100> (now ${zukoGet(z.session.number, 'antitag:max', 5)})`)
      zukoSet(z.session.number, 'antitag:max', n)
      return z.reply(`✅ antitag now triggers at *${n}* or more tags.`)
    }
  }
})
