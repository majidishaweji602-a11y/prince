// ⟦ZUKO⟧ .autoread on|off — marks incoming messages as read (blue ticks)
import { zukoSwitchCommand } from '../lib/zuko.presence.js'
export default zukoSwitchCommand({
  name: 'autoread',
  desc: 'Mark incoming messages as read',
  label: 'Every incoming message is marked as read automatically.'
})
