// ⟦ZUKO⟧ .antilink on|off|warn|delete|kick|limit <n> — deletes links from non-admins, with warnings
import { zukoShieldCommand } from '../lib/zuko.shield.js'
export default zukoShieldCommand({
  name: 'antilink',
  desc: 'Delete links from non-admins (with warnings)',
  label: 'Deletes messages with links sent by regular members.'
})
