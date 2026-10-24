// ⟦ZUKO⟧ .connect — maelezo + link ya kupair bot

import { zukoCfg } from '../config/zuko.config.js'

const PAIR_URL = process.env.PAIR_URL || zukoCfg.pairUrl ||
  'https://server45-f832a93c21d9.herokuapp.com/webpair'

export default {
  name: 'connect',
  aliases: ['connectbot'],
  desc: 'Pata link ya kuconnect bot',

  async run(zuko) {
    return zuko.buttons({
      text: [
        '🔗 *CONNECT BOT*',
        '',
        '1️⃣ Bonyeza batani hapa chini kufungua ukurasa wa pair',
        '2️⃣ Weka namba yako ya WhatsApp (na code ya nchi)',
        '3️⃣ Utapewa code ya herufi 8',
        '4️⃣ WhatsApp ➜ Linked Devices ➜ Link with phone number ➜ weka code',
        '',
        `🌐 ${PAIR_URL}`
      ].join('\n'),
      buttons: [{ url: PAIR_URL, text: '🔗 FUNGUA PAIR PAGE' }]
    })
  }
}
