// ⟦ZUKO⟧ .antibot on|off|warn|delete|kick|limit <n> — removes messages sent by other bots
import { zukoShieldCommand } from '../lib/zuko.shield.js'
export default zukoShieldCommand({
  name: 'antibot',
  desc: 'Delete/remove other bots in the group',
  label: 'Detects messages sent by other bots (Baileys-style ids, buttons/list messages) and deletes them. Bots linked to this system are never touched.'
})
