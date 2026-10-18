// ⟦ZUKO⟧ .hidetag — silent mention of everyone
export default {
  name: 'hidetag',
  aliases: ['h'],
  desc: 'Ping everyone invisibly',
  async run(zuko) {
    if (!zuko.isGroup) return zuko.reply('👥 Groups only.')
    const meta = await zuko.sock.groupMetadata(zuko.jid)
    const me = meta.participants.some((p) => p.admin && [p.id, p.phoneNumber].includes(zuko.sender))
    if (!zuko.isOwner && !me) return zuko.reply('⛔ Admins only.')
    await zuko.sock.sendMessage(zuko.jid, { text: zuko.text || '​', mentions: meta.participants.map((p) => p.id) })
  }
}
