// ⟦ZUKO⟧ auth storage — Postgres when DATABASE_URL is set (Railway/Heroku), else local files
import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'
import { zukoAuthState, zukoBufferJSON, zukoInitCreds, zukoProto } from './zuko.baileys.js'
import { zukoCfg } from '../config/zuko.config.js'
import { zukoLog } from '../lib/zuko.utils.js'

// Supabase Session Pooler (IPv4-friendly for Heroku). Replace the placeholder locally in this file.
// Keep the database password private; do not paste it into chat or expose this repository.
const EMBEDDED_DATABASE_URL = 'postgresql://postgres.icqibgtlhsevvqukziip:YOUR_DATABASE_PASSWORD@aws-1-eu-west-1.pooler.supabase.com:5432/postgres'
const URL = process.env.DATABASE_URL || (EMBEDDED_DATABASE_URL.includes('YOUR_DATABASE_PASSWORD') ? '' : EMBEDDED_DATABASE_URL)
export const zukoUsingDb = !!URL
let pool = null

const fileDir = (n) => path.join(zukoCfg.sessionsDir, n)

export async function zukoAuthInit() {
  if (!zukoUsingDb) {
    zukoLog.warn('DATABASE_URL not set → sessions stored on local disk (lost on redeploy without a volume)')
    return
  }
  // Railway's public proxy and Heroku Postgres need SSL; Railway's private network does not
  // Supabase requires TLS. Heroku dynos may be IPv4-only, so use Supabase Session Pooler (port 5432) there.
  const ssl = /supabase\.co|pooler\.supabase\.com|rlwy\.net|proxy|amazonaws\.com|heroku/i.test(URL) || process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined
  pool = new pg.Pool({ connectionString: URL, ssl, max: 5 })
  await pool.query(`create table if not exists zuko_auth (
    session text not null, key text not null, value text not null,
    primary key (session, key))`)
  await pool.query(`create table if not exists zuko_kv (k text primary key, v text not null)`)
  zukoLog.ok('sessions stored in Postgres ✔')
}

// round-trip time to Postgres in ms (null when running without a database)
export async function zukoAuthClose() {
  if (!pool) return
  const current = pool
  pool = null
  await current.end()
}

export async function zukoDbPing() {
  if (!pool) return null
  const t0 = Date.now()
  await pool.query('select 1')
  return Date.now() - t0
}

// ── key/value (settings) ──────────────────────────────────
export async function zukoKvAll() {
  if (!pool) return null
  const { rows } = await pool.query('select k, v from zuko_kv')
  return Object.fromEntries(rows.map((r) => [r.k, JSON.parse(r.v)]))
}
export const zukoKvPut = (k, v) =>
  pool?.query('insert into zuko_kv(k,v) values($1,$2) on conflict (k) do update set v=excluded.v', [k, JSON.stringify(v)])
    .catch((e) => zukoLog.err('kv write: ' + e.message))

// ── Postgres-backed Baileys auth state ────────────────────
async function dbAuth(number) {
  // ONE write queue per session: Postgres runs queries on parallel connections, so unqueued
  // upserts can land out of order and leave stale creds/keys behind (→ WhatsApp logs the device out).
  let chain = Promise.resolve()
  const enqueue = (fn) => {
    const run = chain.then(fn)
    chain = run.catch((e) => zukoLog.err(`auth write (${number}): ${e.message}`))
    return run
  }
  const put = (key, val) => {
    const json = JSON.stringify(val, zukoBufferJSON.replacer) // snapshot NOW, write later
    return enqueue(() => pool.query(
      'insert into zuko_auth(session,key,value) values($1,$2,$3) on conflict (session,key) do update set value=excluded.value',
      [number, key, json]
    ))
  }
  const del = (key) => enqueue(() => pool.query('delete from zuko_auth where session=$1 and key=$2', [number, key]))

  const row = await pool.query("select value from zuko_auth where session=$1 and key='creds'", [number])
  const creds = row.rows[0] ? JSON.parse(row.rows[0].value, zukoBufferJSON.reviver) : zukoInitCreds()

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          await chain // never read while writes are still pending
          const names = ids.map((id) => `${type}-${id}`)
          const { rows } = await pool.query('select key, value from zuko_auth where session=$1 and key = any($2)', [number, names])
          const found = new Map(rows.map((r) => [r.key, JSON.parse(r.value, zukoBufferJSON.reviver)]))
          const out = {}
          for (const id of ids) {
            let v = found.get(`${type}-${id}`)
            if (type === 'app-state-sync-key' && v) v = zukoProto.Message.AppStateSyncKeyData.fromObject(v)
            out[id] = v ?? null
          }
          return out
        },
        set: async (data) => {
          const jobs = []
          for (const type in data) for (const id in data[type]) {
            const v = data[type][id]
            jobs.push(v ? put(`${type}-${id}`, v) : del(`${type}-${id}`))
          }
          await Promise.all(jobs)
        }
      }
    },
    saveCreds: () => put('creds', creds)
  }
}

export async function zukoAuth(number) {
  if (pool) return dbAuth(number)
  fs.mkdirSync(fileDir(number), { recursive: true })
  return zukoAuthState(fileDir(number))
}

// A web-paired account is linked once WhatsApp has issued `me` (pair-success), even if
// Baileys never flips `registered`. Checking only `registered` made finished links look
// half-done, so the cleanup code deleted them right after the phone accepted the code.
export const zukoIsLinked = (creds) => !!(creds && (creds.registered || creds.me?.id))

export async function zukoIsRegistered(number) {
  try {
    if (pool) {
      const { rows } = await pool.query("select value from zuko_auth where session=$1 and key='creds'", [number])
      return !!(rows[0] && zukoIsLinked(JSON.parse(rows[0].value)))
    }
    return zukoIsLinked(JSON.parse(fs.readFileSync(path.join(fileDir(number), 'creds.json'), 'utf8')))
  } catch { return false }
}

export async function zukoListNumbers() {
  if (pool) {
    const { rows } = await pool.query("select distinct session from zuko_auth where key='creds'")
    return rows.map((r) => r.session)
  }
  return fs.existsSync(zukoCfg.sessionsDir) ? fs.readdirSync(zukoCfg.sessionsDir).filter((n) => /^\d{7,15}$/.test(n)) : []
}

export async function zukoDeleteAuth(number) {
  if (pool) await pool.query('delete from zuko_auth where session=$1', [number])
  fs.rmSync(fileDir(number), { recursive: true, force: true })
}
