// ⟦ZUKO⟧ settings store — in-memory, written through to Postgres (or a JSON file without a DB)
import fs from 'node:fs'
import path from 'node:path'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoKvAll, zukoKvPut, zukoUsingDb } from '../core/zuko.auth.js'

const file = path.join(zukoCfg.root, 'storage', 'settings.json')
let db = {}

export async function zukoStoreInit() {
  if (zukoUsingDb) db = (await zukoKvAll()) || {}
  else { try { db = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {} }
}

export const zukoGet = (ns, key, def) => db[ns]?.[key] ?? def

export function zukoSet(ns, key, val) {
  (db[ns] ??= {})[key] = val
  if (zukoUsingDb) return zukoKvPut(ns, db[ns])
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(db, null, 2))
}
