// ⟦ZUKO⟧ command loader — drop a file in /commands exporting { name, aliases?, run(zuko) }
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { zukoHub, zukoWhere } from '../core/zuko.hub.js'
import { zukoLog } from '../lib/zuko.utils.js'

const dir = path.dirname(fileURLToPath(import.meta.url))

export async function zukoLoadCommands() {
  zukoHub.commands.clear()
  zukoHub.cmdFiles = new Map() // file -> { ok, name, aliases } | { ok:false, skipped } | { ok:false, error:{message,where} }  (read by .scan)
  for (const file of fs.readdirSync(dir).sort()) {
    if (!file.endsWith('.js') || file === 'index.js') continue
    try {
      const mod = (await import(pathToFileURL(path.join(dir, file)).href)).default
      if (!mod?.name || typeof mod.run !== 'function') {
        zukoHub.cmdFiles.set(file, { ok: false, skipped: !mod ? 'no default export' : !mod.name ? 'missing name' : 'missing run()' })
        continue
      }
      zukoHub.commands.set(mod.name, mod)
      for (const a of mod.aliases || []) zukoHub.commands.set(a, mod)
      zukoHub.cmdFiles.set(file, { ok: true, name: mod.name, aliases: [...(mod.aliases || [])] })
    } catch (e) {
      const where = zukoWhere(e?.stack)
      zukoHub.cmdFiles.set(file, { ok: false, error: { message: String(e?.message || e), where } })
      zukoLog.err(`failed to load command ${file}: ${e.message}${where ? ` (${where})` : ''}`)
    }
  }
  const names = [...new Set([...zukoHub.commands.values()].map((c) => c.name))]
  zukoLog.ok(`commands loaded: ${names.join(', ')}`)
}
