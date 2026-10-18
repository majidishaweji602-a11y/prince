export default { name:'download', aliases:['save'], desc:'Download/save quoted media to this chat', async run(zuko) {
 const q = zuko.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage
 if (!q) return zuko.reply('Reply to an image, video, audio, sticker or document with .download')
 const m = q.ephemeralMessage?.message || q.viewOnceMessageV2?.message || q.viewOnceMessage?.message || q
 const type = Object.keys(m).find(k => /^(image|video|audio|sticker|document)Message$/.test(k))
 if (!type) return zuko.reply('That quoted message has no supported media.')
 try {
   const { downloadContentFromMessage } = await import('@rennzsync/baileys')
   if (!downloadContentFromMessage) return zuko.reply('Media download is unavailable in this Baileys build.')
   const stream = await downloadContentFromMessage(m[type], type.replace('Message','').toLowerCase())
   const chunks=[]; for await (const c of stream) chunks.push(c)
   const buffer=Buffer.concat(chunks)
   const payload={ mimetype:m[type].mimetype, caption:m[type].caption || '' }
   if(type==='imageMessage') payload.image=buffer
   else if(type==='videoMessage') payload.video=buffer
   else if(type==='audioMessage') { payload.audio=buffer; payload.mimetype=m[type].mimetype || 'audio/mpeg' }
   else if(type==='stickerMessage') payload.sticker=buffer
   else { payload.document=buffer; payload.fileName=m[type].fileName || 'download' }
   await zuko.sock.sendMessage(zuko.jid,payload)
 } catch(e) { await zuko.reply('Could not download that media: '+(e.message || 'unknown error')) }
}}
