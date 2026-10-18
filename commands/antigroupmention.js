// ⟦ZUKO⟧ .antigroupmention on|off|warn|delete|kick|limit <n> — blocks messages that mention/tag a group
import { zukoShieldCommand } from '../lib/zuko.shield.js'
export default zukoShieldCommand({
  name: 'antigroupmention',
  aliases: ['antigm'],
  desc: 'Delete messages that mention a group (non-admins)',
  label: 'Deletes messages that @mention a group, sent by regular members.'
})
