// ⟦ZUKO⟧ .alwaysonline on|off — keeps this account showing "online"
import { zukoSwitchCommand } from '../lib/zuko.presence.js'
export default zukoSwitchCommand({
  name: 'alwaysonline',
  aliases: ['online'],
  desc: 'Keep the account showing as online',
  label: 'The account shows "online" all the time (refreshed every 20s). Note: while it is on, your phone may notify less because WhatsApp thinks a device is active.',
  onChange: async (z, on) => { try { await z.sock.sendPresenceUpdate(on ? 'available' : 'unavailable') } catch {} }
})
