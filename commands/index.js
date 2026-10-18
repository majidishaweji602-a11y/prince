// ⟦ZUKO⟧ command loader — drop a file in /commands exporting { name, aliases?, run(zuko) }
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { zukoHub } from '../core/zuko.hub.js'
import { zukoLog } from '../lib/zuko.utils.js'

const dir = path.dirname(fileURLToPath(import.meta.url))

export async function zukoLoadCommands() {
  zukoHub.commands.clear()
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.js') || file === 'index.js') continue
    try {
      const mod = (await import(pathToFileURL(path.join(dir, file)).href)).default
      if (!mod?.name || typeof mod.run !== 'function') continue
      zukoHub.commands.set(mod.name, mod)
      for (const a of mod.aliases || []) zukoHub.commands.set(a, mod)
    } catch (e) {
      zukoLog.err(`failed to load command ${file}: ${e.message}`)
    }
  }
  const names = [...new Set([...zukoHub.commands.values()].map((c) => c.name))]
  zukoLog.ok(`commands loaded: ${names.join(', ')}`)
}
