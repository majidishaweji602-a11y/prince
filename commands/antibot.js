// ⟦ZUKO⟧ .antibot on|off|warn|delete|kick|limit <n> — moderates legacy bot-only messages
import { zukoShieldCommand } from '../lib/zuko.shield.js'
export default zukoShieldCommand({
  name: 'antibot',
  desc: 'Detect and moderate legacy bot-only messages in this group',
  label: 'Only high-confidence legacy bot message types are detected. Ordinary commands, replies, mentions and normal WhatsApp message IDs are not treated as proof of a bot. Group admins can enable it with .antibot on, check status with .antibot status, and choose warn, delete or kick mode.'
})
