// ⟦ZUKO⟧ .tagall / .hidetag
async function isAdminOrOwner(zuko) {
  if (zuko.isOwner) return true
  const meta = await zuko.sock.groupMetadata(zuko.jid)
  return meta.participants.some((p) => p.admin && [p.id, p.phoneNumber].includes(zuko.sender))
}

export default {
  name: 'tagall',
  aliases: ['everyone'],
  desc: 'Mention every group member',
  async run(zuko) {
    if (!zuko.isGroup) return zuko.reply('👥 Groups only.')
    if (!(await isAdminOrOwner(zuko))) return zuko.reply('⛔ Admins only.')
    const meta = await zuko.sock.groupMetadata(zuko.jid)
    const ids = meta.participants.map((p) => p.id)
    const body = ids.map((id) => `• @${id.split('@')[0]}`).join('\n')
    await zuko.sock.sendMessage(zuko.jid, { text: `📢 *${zuko.text || 'Attention'}*\n\n${body}`, mentions: ids }, { quoted: zuko.msg })
  }
}
