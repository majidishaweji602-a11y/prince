// ⟦ZUKO⟧ all-servers totals — asks every server's /api/stats and adds them up
import { zukoHub } from '../core/zuko.hub.js'
import { zukoListNumbers } from '../core/zuko.auth.js'
import { zukoIsRegistered } from '../core/zuko.sock.js'

// Keep in sync with SERVERS in public/webpair.html (override: SERVER_URLS="url1,url2,...")
export const ZUKO_SERVERS = (process.env.SERVER_URLS
  ? process.env.SERVER_URLS.split(',').map((u) => u.trim()).filter(Boolean)
  : [
    'https://princeserver1-1c366ce13083.herokuapp.com',
    'https://princeserver2-807e5b21aeac.herokuapp.com',
    'https://princeserver3-12ed13410b63.herokuapp.com',
    'https://princeminiserver4-722bc1d25761.herokuapp.com',
    'https://princeminiserver5-8a748b7fb4f0.herokuapp.com',
    'https://tell-83c864d72daa.herokuapp.com',
    'https://server66-cf887d713af1.herokuapp.com',
    'https://pronounce-b739a7835b25.herokuapp.com',
    'https://mini-f361bff3364e.herokuapp.com',
    'https://server10-056f59c045ce.herokuapp.com'
  ]).map((u) => u.replace(/\/$/, ''))

const norm = (u) => String(u || '').replace(/^https?:\/\//, '').replace(/\/$/, '').toLowerCase()
const SELF = norm(process.env.PUBLIC_URL || (process.env.HEROKU_APP_NAME ? `${process.env.HEROKU_APP_NAME}.herokuapp.com` : ''))

/** 1-based number of THIS server in ZUKO_SERVERS (0 if unknown) */
export const zukoSelfIndex = () => (SELF ? ZUKO_SERVERS.findIndex((u) => norm(u) === SELF) + 1 : 0)

async function localStats() {
  let total = 0
  for (const n of await zukoListNumbers()) if (await zukoIsRegistered(n)) total++
  const online = [...zukoHub.sessions.values()].filter((s) => s.opened).length
  return { total, online }
}

let cache = { at: 0, data: null }

/** { servers:[{name,total,online,ok}], total, online, reachable, count } — cached 20s */
export async function zukoAllStats() {
  if (cache.data && Date.now() - cache.at < 20000) return cache.data
  const rows = await Promise.all(ZUKO_SERVERS.map(async (url, i) => {
    const name = `Server ${i + 1}`
    try {
      if (SELF && norm(url) === SELF) return { name, ok: true, ...(await localStats()) }
      const r = await fetch(`${url}/api/stats`, { signal: AbortSignal.timeout(8000) })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const j = await r.json()
      return { name, ok: true, total: Number(j.total) || 0, online: Number(j.online) || 0 }
    } catch {
      return { name, ok: false, total: 0, online: 0 }
    }
  }))
  const data = {
    servers: rows,
    total: rows.reduce((a, r) => a + r.total, 0),
    online: rows.reduce((a, r) => a + r.online, 0),
    reachable: rows.filter((r) => r.ok).length,
    count: rows.length
  }
  cache = { at: Date.now(), data }
  return data
}
