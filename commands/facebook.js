// ⟦ZUKO⟧ .fb — logic lives in lib/facebook.js
import { handleFacebook } from '../lib/facebook.js'

export default {
  name: 'fb',
  aliases: ['facebook', 'fbdl', 'fbvideo'],
  desc: 'Download Facebook video. Usage: .fb <link> | .fb sd <link> | .fb mp3 <link>',
  async run(zuko) {
    return handleFacebook(zuko)
  }
}
