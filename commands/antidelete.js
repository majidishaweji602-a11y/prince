import { zukoGet, zukoSet } from '../lib/zuko.store.js'

// .antidelete            → toggle on/off
// .antidelete on|off     → switch explicitly
// .antidelete dm         → send deleted messages to the bot owner's DM
// .antidelete chat       → re-post deleted messages in the same chat (default)
export default {
  name: 'antidelete',
  desc: 'Recover deleted messages in the same chat or in the owner DM.',
  async run(zuko) {
    const ns = zuko.session.number
    const arg = String(zuko.args?.[0] || '').toLowerCase()
    const on = zukoGet(ns, 'antidelete', false)

    if (arg === 'chat' || arg === 'dm') {
      zukoSet(ns, 'antidelete:mode', arg)
      zukoSet(ns, 'antidelete', true)
      return zuko.reply(arg === 'chat'
        ? '🛡️ antidelete ON — deleted messages are re-posted in the same chat.'
        : '🛡️ antidelete ON — deleted messages are sent to your DM.')
    }

    const next = arg === 'on' ? true : arg === 'off' ? false : !on
    zukoSet(ns, 'antidelete', next)
    const mode = zukoGet(ns, 'antidelete:mode', 'chat')
    await zuko.reply(
      `🛡️ antidelete is now ${next ? 'ON' : 'OFF'}${next ? ` (mode: ${mode === 'chat' ? 'chat' : 'DM'})` : ''}\\n\\n` +
      '• .antidelete on|off\\n• .antidelete chat — re-post in the same chat (default)\\n• .antidelete dm — send to your DM'
    )
  }
}
