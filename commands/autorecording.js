// ⟦ZUKO⟧ .autorecording on|off — shows "recording audio…" to anyone who messages you
import { zukoSwitchCommand } from '../lib/zuko.presence.js'
export default zukoSwitchCommand({
  name: 'autorecording',
  aliases: ['autorecord'],
  desc: 'Show "recording audio…" when someone messages you',
  label: 'People will see "recording audio…" for a few seconds after they message you.',
  exclusive: 'autotyping'
})
