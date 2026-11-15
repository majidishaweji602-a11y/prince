// ⟦ZUKO⟧ .imagine <prompt> — generate an image from a text prompt (Pollinations, no API key)
// Examples:  .imagine a lion wearing a crown      .imagine -l sunset over Zanzibar beach
// Flags:  -s square (default)   -p portrait   -l landscape
const SIZES = { '-s': [1024, 1024], '-p': [768, 1280], '-l': [1280, 768] }
const MODELS = ['flux', 'turbo'] // tried in order if the first fails
const MAX_PROMPT = 500

const isImage = (b) =>
  b.length > 1000 &&
  ((b[0] === 0xff && b[1] === 0xd8) ||                                   // JPEG
    (b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') ||           // PNG
    (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP')) // WEBP

async function generate(prompt, [width, height], model) {
  const seed = Math.floor(Math.random() * 1e9)
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?model=${model}&width=${width}&height=${height}&seed=${seed}&nologo=true&safe=true`
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const buf = Buffer.from(await r.arrayBuffer())
  if (!isImage(buf)) throw new Error('invalid image returned')
  return buf
}

export default {
  name: 'imagine',
  aliases: ['img', 'aiimage', 'generate', 'draw'],
  desc: 'Generate an AI image from a prompt. Usage: .imagine a lion wearing a crown',
  async run(z) {
    const args = [...z.args]
    let size = SIZES['-s']
    if (SIZES[args[0]]) size = SIZES[args.shift()]

    let prompt = args.join(' ').trim()
    if (!prompt) {
      // allow replying to a text message
      const q = z.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage
      prompt = (q?.conversation || q?.extendedTextMessage?.text || '').trim()
    }
    if (!prompt) {
      return z.reply(`🎨 *AI image generator*\n\n• \`${z.prefix}imagine a lion wearing a crown\`\n• \`${z.prefix}imagine -l sunset over a beach\`\n\nSizes: \`-s\` square (default), \`-p\` portrait, \`-l\` landscape`)
    }
    if (prompt.length > MAX_PROMPT) return z.reply(`❌ Prompt is too long (${prompt.length} characters). Max is ${MAX_PROMPT}.`)

    await z.react('🎨').catch(() => {})
    let buf, used, lastErr
    for (const model of MODELS) {
      try {
        buf = await generate(prompt, size, model)
        used = model
        break
      } catch (e) {
        lastErr = e
        console.warn(`[imagine] ${model} failed:`, e.message)
      }
    }

    if (!buf) {
      await z.reply(`❌ *Image generation failed*\n${String(lastErr?.message || 'unknown error').slice(0, 200)}\n\nTry again in a moment.`)
      return z.react('❌').catch(() => {})
    }

    await z.sock.sendMessage(
      z.jid,
      { image: buf, caption: `🎨 *${prompt.length > 200 ? prompt.slice(0, 200) + '…' : prompt}*\n🤖 ${used}` },
      { quoted: z.msg }
    )
    await z.react('✅').catch(() => {})
  }
}
