// ⟦ZUKO⟧ settings store — in-memory, written through to Postgres (or a JSON file without a DB)
// Writes are debounced: many zukoSet() calls inside a short window become ONE write.
import fs from 'node:fs'
import path from 'node:path'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoKvAll, zukoKvPut, zukoUsingDb } from '../core/zuko.auth.js'

const file = path.join(zukoCfg.root, 'storage', 'settings.json')
const WRITE_DELAY_MS = 2000
let db = {}
const dirtyNs = new Set()
let timer = null
let writing = Promise.resolve()

export async function zukoStoreInit() {
  if (zukoUsingDb) db = (await zukoKvAll()) || {}
  else { try { db = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {} }
}

export const zukoGet = (ns, key, def) => db[ns]?.[key] ?? def

function schedule(ns) {
  dirtyNs.add(ns)
  if (timer) return
  timer = setTimeout(() => { timer = null; zukoStoreFlush().catch(() => {}) }, WRITE_DELAY_MS)
  timer.unref?.()
}

// Writes everything pending. Safe to call anytime (also on shutdown).
export function zukoStoreFlush() {
  if (timer) { clearTimeout(timer); timer = null }
  const namespaces = [...dirtyNs]
  dirtyNs.clear()
  if (!namespaces.length) return writing
  writing = writing.then(async () => {
    if (zukoUsingDb) {
      for (const ns of namespaces) await zukoKvPut(ns, db[ns])
      return
    }
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    await fs.promises.writeFile(tmp, JSON.stringify(db)) // compact: much faster than pretty-print
    await fs.promises.rename(tmp, file)                  // atomic: no half-written settings.json
  }).catch(() => {})
  return writing
}

// Last-chance sync save for file mode if the process exits abruptly.
process.on('exit', () => {
  if (zukoUsingDb || !dirtyNs.size) return
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(db))
  } catch {}
})

export function zukoSet(ns, key, val) {
  (db[ns] ??= {})[key] = val
  schedule(ns)
}
