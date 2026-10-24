// ⟦ZUKO⟧ .antisticker on|off|warn|delete|kick|limit <n> — deletes stickers from non-admins
import { zukoShieldCommand } from '../lib/zuko.shield.js'
export default zukoShieldCommand({
  name: 'antisticker',
  desc: 'Delete stickers from non-admins (with warnings)',
  label: 'Deletes stickers sent by regular members.'
})
