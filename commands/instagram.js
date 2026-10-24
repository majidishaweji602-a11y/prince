// ⟦ZUKO⟧ .ig — logic lives in lib/instagram.js
import { handleInstagram } from '../lib/instagram.js'

export default {
  name: 'ig',
  aliases: ['instagram', 'igdl', 'reel'],
  desc: 'Download Instagram reel/post. Usage: .ig <link>',
  async run(zuko) {
    return handleInstagram(zuko)
  }
}
