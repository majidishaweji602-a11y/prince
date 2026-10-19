import { runSocialCommand } from '../lib/socialDl.js'

export default {
  name: 'fb',
  aliases: ['facebook', 'fbdl', 'fbvideo'],
  desc: 'Download Facebook video. Usage: .fb <link>',
  async run(zuko) {
    return runSocialCommand(zuko, 'facebook', '📘 *Facebook*\nMatumizi: `.fb <link>`')
  }
}
