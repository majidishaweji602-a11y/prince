// ⟦ZUKO⟧ .playcheck — health check for .play: tests search, every audio provider and yt-dlp, with timings
//   .playcheck          → quick check (search + each provider returns a working link)
//   .playcheck full     → also does a real download of a 19-second test clip, like .play does
import { ytSearch, probeProviders, fetchYoutubeAudio, getProviderHealth } from '../lib/ytMedia.js'
import { ytdlpVersion } from '../lib/ytdlp.js'

const TEST_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw'   // "Me at the zoo" — the first YouTube video, 19 s
const TEST_QUERY = 'me at the zoo'

const speed = (ms) => (ms < 1500 ? '🟢' : ms < 4000 ? '🟡' : '🔴')
const timed = async (fn) => {
  const t0 = Date.now()
  try { return { ok: true, ms: Date.now() - t0, value: await fn() } }
  catch (e) { return { ok: false, ms: Date.now() - t0, error: String(e?.message || e).slice(0, 100) } }
}

export default {
  name: 'playcheck',
  aliases: ['checkplay', 'playtest'],
  desc: 'Test that .play is fast and working. Usage: .playcheck [full]',
  owner: true,
  async run(zuko) {
    const full = /^full$/i.test(zuko.text.trim())
    await zuko.react('🔎').catch(() => {})
    await zuko.reply(`🔎 *Testing .play…*${full ? ' (full download test, may take a minute)' : ''}`)

    // 1) search, 2) providers and 3) yt-dlp run at the same time so the check itself is quick
    const [search, providers, ytdlp] = await Promise.all([
      timed(async () => {
        const hits = await ytSearch(`${TEST_QUERY} ${Date.now() % 1000}`, 3)   // unique query → bypasses the search cache
        if (!hits.length) throw new Error('no results')
        return hits.length
      }),
      probeProviders(TEST_URL, TEST_QUERY),
      timed(() => ytdlpVersion())
    ])

    const lines = []
    lines.push('╭─❖ 🔎 *SEARCH*')
    lines.push(search.ok ? `│ ${speed(search.ms)} Search » *${search.ms} ms* (${search.value} results)` : `│ ❌ Search failed » ${search.error}`)
    lines.push('╰──────────')
    lines.push('')
    lines.push('╭─❖ 🎵 *AUDIO PROVIDERS*')
    for (const p of providers) {
      lines.push(p.ok ? `│ ${speed(p.ms)} ${p.name} » *${p.ms} ms*` : `│ ❌ ${p.name} » ${p.error}`)
    }
    lines.push('╰──────────')
    lines.push('')
    lines.push('╭─❖ 🧰 *YT-DLP (backup)*')
    lines.push(ytdlp.ok ? `│ ✅ Ready » v${String(ytdlp.value).trim()} (${ytdlp.ms} ms)` : `│ ❌ Not ready » ${ytdlp.error}`)
    lines.push('╰──────────')

    // optional: real end-to-end download, same function .play uses
    let fullOk = null
    if (full) {
      const dl = await timed(() => fetchYoutubeAudio(TEST_URL, TEST_QUERY, 20 * 1024 * 1024))
      fullOk = dl.ok
      lines.push('')
      lines.push('╭─❖ ⬇️ *FULL DOWNLOAD*')
      lines.push(
        dl.ok
          ? `│ ${speed(dl.ms)} ${dl.value.source} » *${dl.ms} ms* (${(dl.value.buf.length / 1048576).toFixed(2)} MB)`
          : `│ ❌ Failed » ${dl.error}`
      )
      lines.push('╰──────────')
    }

    // order .play will use next (fastest first, recently failed last)
    const h = getProviderHealth()
    const order = Object.entries(h)
      .sort((a, b) => ((a[1].avg || 3000) + (Date.now() - a[1].lastFail < 300000 ? 1e6 : 0)) - ((b[1].avg || 3000) + (Date.now() - b[1].lastFail < 300000 ? 1e6 : 0)))
      .map(([n]) => n)
    if (order.length) lines.push('', `⚡ *.play order now:* ${order.join(' → ')}`)

    // verdict + advice
    const goodProviders = providers.filter((p) => p.ok)
    const advice = []
    if (!search.ok) advice.push('Search is down: the Piped instances and YouTube page are unreachable from this server.')
    if (!goodProviders.length && !ytdlp.ok) advice.push('No download source works. .play WILL fail until a provider or yt-dlp recovers.')
    else if (!goodProviders.length) advice.push('All APIs are down; .play will rely on yt-dlp only (slower).')
    if (!ytdlp.ok) advice.push('yt-dlp is not ready: set YTDLP_PATH, or check that the host can reach github.com.')
    if (goodProviders.length === 1) advice.push('Only one API works, so .play has no backup if it fails.')
    if (goodProviders.length && Math.min(...goodProviders.map((p) => p.ms)) > 4000) advice.push('Every API is slow (> 4 s). .play will feel slow right now.')

    const healthy = search.ok && (goodProviders.length > 0 || ytdlp.ok) && fullOk !== false
    lines.push('', healthy && !advice.length ? '✅ *.play is healthy and fast.*' : healthy ? '⚠️ *.play works, with warnings:*' : '❌ *.play has a problem:*')
    for (const a of advice) lines.push(`• ${a}`)

    await zuko.reply(lines.join('\n'))
    await zuko.react(healthy ? '✅' : '❌').catch(() => {})
  }
}
