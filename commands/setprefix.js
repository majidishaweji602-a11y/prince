// ⟦ZUKO⟧ Set a per-linked-account command prefix. Use "null" to disable it.
import { zukoGet, zukoSet } from '../lib/zuko.store.js'

export default {
  name: 'setprefix',
  aliases: ['prefix'],
  desc: 'Change command prefix; use null for no prefix',
  owner: true,
  async run(zuko) {
    const requested = (zuko.args[0] || '').trim()
    if (!requested) {
      const current = zukoGet(zuko.session.number, 'prefix', undefined)
      const display = current === '' ? '(no prefix)' : current || '. ! # / (default prefixes)'
      return zuko.reply(`⚙️ Current prefix: ${display}\nUsage: ${zuko.prefix || ''}setprefix <prefix|null>\nExample: .setprefix null`)
    }

    const value = /^(null|none|off)$/i.test(requested) ? '' : requested
    if (value.length > 5 || /\s/.test(value)) {
      return zuko.reply('❌ Prefix must be 1–5 characters with no spaces, or use null to disable it.')
    }

    zukoSet(zuko.session.number, 'prefix', value)
    if (value === '') {
      return zuko.reply('✅ Prefix disabled. You can now type commands without a prefix, for example: ping')
    }
    return zuko.reply(`✅ Prefix changed to: ${value}\nExample: ${value}ping`)
  }
}
