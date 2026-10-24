// ⟦ZUKO⟧ .autotyping on|off — shows "typing…" to anyone who messages you
import { zukoSwitchCommand } from '../lib/zuko.presence.js'
export default zukoSwitchCommand({
  name: 'autotyping',
  desc: 'Show "typing…" when someone messages you',
  label: 'People will see "typing…" for a few seconds after they message you (also while a command runs).',
  exclusive: 'autorecording'
})
