// Prince Mini Bot — entry point
import './lib/zuko.quiet.js' // must stay first: hides Signal key dumps from the logs
import { zukoCfg } from './config/zuko.config.js'
import { zukoHub, ZUKO_SIG } from './core/zuko.hub.js'
import { zukoLoadCommands } from './commands/index.js'
import { zukoServe } from './core/zuko.pair.js'
import { zukoResumeAll } from './core/zuko.sock.js'
import { zukoAuthInit, zukoAuthClose } from './core/zuko.auth.js'
import { zukoStoreInit, zukoStoreFlush } from './lib/zuko.store.js'
import { zukoLog } from './lib/zuko.utils.js'
import { zukoStartAutoUpdate } from './lib/zuko.updater.js'
import { zukoVerifyOfficialRepo } from './lib/zuko.license.js'
import { zukoStartTelegram } from './core/zuko.telegram.js'

if (zukoHub.sig !== ZUKO_SIG) throw new Error('ZUKO signature missing — core tampered')
zukoVerifyOfficialRepo()

console.log(`
  ╔══════════════════════════════╗
  ║   𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸           ║
  ║   ⓅⓇⒾⓃⒸⒺ      ║
  ╚══════════════════════════════╝
`)

const ignorable = ['Connection Closed', 'Timed Out', 'rate-overlimit', 'item-not-found', 'Socket connection timeout']
process.on('unhandledRejection', (r) => { if (!ignorable.some((e) => String(r).includes(e))) zukoLog.err('unhandledRejection:', r) })
process.on('uncaughtException', (e) => { if (!ignorable.some((x) => String(e).includes(x))) zukoLog.err('uncaughtException:', e?.stack || e) })

for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, async () => { zukoLog.warn(`${sig} — bye`); await Promise.race([zukoStoreFlush(), new Promise((r) => setTimeout(r, 3000))]); await zukoAuthClose().catch(() => {}); process.exit(0) })

await zukoAuthInit()
await zukoStoreInit()
await zukoLoadCommands()
zukoServe()
zukoStartTelegram()
await zukoResumeAll()
zukoStartAutoUpdate()
zukoLog.ok(`${zukoCfg.botName} ready`)
