import { zukoGet, zukoSet } from '../lib/zuko.store.js'

// .antidelete            → toggle on/off
// .antidelete on|off     → switch explicitly
// .antidelete dm         → deleted messages are sent to your own DM (default)
// .antidelete chat       → deleted messages are re-posted in the same chat, so they "stay"
export default {
  name: 'antidelete',
  desc: 'Recover deleted messages (to your DM, or back into the chat).',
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
    const mode = zukoGet(ns, 'antidelete:mode', 'dm')
    await zuko.reply(
      `🛡️ antidelete is now ${next ? 'ON' : 'OFF'}${next ? ` (mode: ${mode === 'chat' ? 'chat' : 'DM'})` : ''}\n\n` +
      '• .antidelete on|off\n• .antidelete dm — send to your DM\n• .antidelete chat — re-post in the same chat'
    )
  }
}
