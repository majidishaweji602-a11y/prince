// ⟦ZUKO⟧ .reactch <channel post link> [emoji,emoji,...]
// Every connected linked account reacts once to the channel post (follows the channel first).
import { zukoHub } from '../core/zuko.hub.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoSleep, zukoRand, zukoPick, zukoLog } from '../lib/zuko.utils.js'

export default {
  name: 'reactch',
  aliases: ['chreact', 'reactchannel'],
  owner: true,
  desc: 'React to a channel post with every connected account',
  async run(zuko) {
    // https://whatsapp.com/channel/<inviteCode>/<postId>
    const m = (zuko.args[0] || '').match(/channel\/([\w-]+)\/(\d+)/i)
    if (!m) return zuko.reply(`Usage: ${zuko.prefix}reactch <channel post link> [🔥,❤️,👍]\n\nOpen the post in the channel → ⋮ → Share → Copy link.`)
    const [, code, serverId] = m

    const custom = (zuko.args[1] || '').split(',').map((e) => e.trim()).filter(Boolean)
    const emojis = custom.length ? custom : zukoCfg.newsletter.reactions

    // all accounts that are connected right now
    const live = [...zukoHub.sessions.values()].filter((s) => s.opened && s.sock?.user)
    if (!live.length) return zuko.reply('No connected accounts.')

    let jid
    try {
      const meta = await zuko.sock.newsletterMetadata('invite', code)
      jid = meta?.id
    } catch (e) {
      return zuko.reply(`❌ Couldn't resolve that channel: ${String(e?.message || e).slice(0, 100)}`)
    }
    if (!jid) return zuko.reply('❌ Channel not found.')

    await zuko.reply(`⚡ Reacting with ${live.length} connected account${live.length > 1 ? 's' : ''}…`)

    let ok = 0
    for (const s of live) {
      try {
        // must be following to react
        if (!s.followed?.has(jid)) {
          try { await s.sock.newsletterFollow(jid) } catch {}
          s.followed ??= new Set()
          s.followed.add(jid)
          await zukoSleep(zukoRand(800, 1500))
        }
        await s.sock.newsletterReactMessage(jid, String(serverId), zukoPick(emojis))
        ok++
      } catch (e) {
        zukoLog.warn(`reactch failed (${s.number}): ${e?.message || e}`)
      }
      await zukoSleep(zukoRand(1500, 3500)) // stagger so it doesn't look like a bot swarm
    }

    await zuko.reply(`✅ ${ok}/${live.length} accounts reacted.`)
  }
}
