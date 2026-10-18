// ⟦ZUKO⟧ welcome / goodbye card builder (caption for the group-picture message)

// Bold-italic sans font (𝘼𝘽𝘾 / 𝙖𝙗𝙘) for headings and labels
export function zukoFont(str) {
  return [...String(str)].map((ch) => {
    const c = ch.codePointAt(0)
    if (c >= 65 && c <= 90) return String.fromCodePoint(0x1d63c + c - 65)
    if (c >= 97 && c <= 122) return String.fromCodePoint(0x1d656 + c - 97)
    return ch
  }).join('')
}

export const ZUKO_BRAND = '𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸'

const THEMES = {
  welcome: {
    head: `🎉 *${zukoFont('WELCOME ABOARD')}* 🎉`,
    who: `👤 ${zukoFont('NEW MEMBER')}`,
    foot: `🌟 ${zukoFont('Read the rules & enjoy the vibe')}`
  },
  goodbye: {
    head: `👋 *${zukoFont('FAREWELL, CHAMP')}* 👋`,
    who: `🚪 ${zukoFont('JUST LEFT')}`,
    foot: `🕊️ ${zukoFont('Our door is always open')}`
  }
}

const BAR = '▰▱▰▱▰▱▰▱▰▱▰▱'

export function zukoCard(kind, { user, group, count, body }) {
  const t = THEMES[kind]
  return [
    `✦ ${BAR} ✦`,
    `   ${t.head}`,
    `✦ ${BAR} ✦`,
    '',
    `${t.who}  ➜  ${user}`,
    `🏠 ${zukoFont('GROUP')}  ➜  *${group}*`,
    count ? `🔢 ${zukoFont('MEMBERS NOW')}  ➜  *${count}*` : null,
    '',
    `❝ ${body} ❞`,
    '',
    BAR,
    t.foot,
    `   ${ZUKO_BRAND}`
  ].filter((l) => l !== null).join('\n')
}

// Compact boxed reply used by the group-feature commands
export function zukoBox(icon, title, lines = []) {
  const body = lines.flatMap((l) => String(l).split('\n')).map((l) => `│ ${l}`)
  return [`╭──〔 ${icon} *${zukoFont(title)}* 〕`, ...body, '╰──────────────', `   ${ZUKO_BRAND}`].join('\n')
}
