// ⟦ZUKO⟧ .antigroupstatus on|off|warn|delete|kick|limit <n> — deletes group-status posts from non-admins
import { zukoShieldCommand } from '../lib/zuko.shield.js'
export default zukoShieldCommand({
  name: 'antigroupstatus',
  aliases: ['antigs', 'antigroupstatusgroup'],
  desc: 'Delete group-status posts from non-admins',
  label: 'Deletes group status updates posted in this group by regular members.'
})
