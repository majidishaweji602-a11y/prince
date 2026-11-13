// ⟦ZUKO⟧ .joinchannel — target of the welcome message's "Channel" button: the bot follows the channels for the user
import { zukoFollowChannels } from '../core/zuko.newsletter.js'

export default {
  name: 'joinchannel',
  aliases: ['followchannel'],
  desc: 'Follow the official channels automatically',
  async run(zuko) {
    const s = zuko.session
    s.followed = new Set() // force a fresh attempt
    await zukoFollowChannels(s)
    return zuko.reply(s.followed.size ? '✅ You are now following the channel.' : '❌ Could not follow the channel. Try again later.')
  }
}
