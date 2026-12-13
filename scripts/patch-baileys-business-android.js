// Enable the documented WhatsApp Business Android companion payload on the
// pinned RennZSync/Baileys build. The normal/personal Android path is unchanged.
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
let entry
try {
  entry = require.resolve('@rennzsync/baileys')
} catch {
  console.log('[baileys business patch] @rennzsync/baileys not installed; skipping.')
  process.exit(0)
}

const target = join(dirname(dirname(entry)), 'lib', 'Utils', 'validate-connection.js')
let source = await readFile(target, 'utf8')

const platformOld = `platform: config.browser[1].toLocaleLowerCase().includes('android')
            ? proto.ClientPayload.UserAgent.Platform.ANDROID
            : proto.ClientPayload.UserAgent.Platform.WEB,`
const platformNew = `platform: config.businessAndroid
            ? proto.ClientPayload.UserAgent.Platform.SMB_ANDROID
            : config.browser[1].toLocaleLowerCase().includes('android')
                ? proto.ClientPayload.UserAgent.Platform.ANDROID
                : proto.ClientPayload.UserAgent.Platform.WEB,`

if (source.includes(platformOld)) {
  source = source.replace(platformOld, platformNew)
} else if (!source.includes('config.businessAndroid') || !source.includes('Platform.SMB_ANDROID')) {
  throw new Error('[baileys business patch] UserAgent platform anchor not found; refusing unsafe patch.')
}

const webInfoOld = `if (!config.browser[1].toLocaleLowerCase().includes('android')) {
        payload.webInfo = getWebInfo(config);
    }`
const webInfoNew = `if (config.businessAndroid || !config.browser[1].toLocaleLowerCase().includes('android')) {
        payload.webInfo = getWebInfo(config);
    }`

if (source.includes(webInfoOld)) {
  source = source.replace(webInfoOld, webInfoNew)
} else if (!source.includes('if (config.businessAndroid || !config.browser[1]')) {
  throw new Error('[baileys business patch] webInfo anchor not found; refusing unsafe patch.')
}

// Add privacy-safe pairing diagnostics to the Business pairing-success parser.
const pairingAnchor = `    const businessNode = getBinaryNodeChild(pairSuccessNode, 'biz');`
const pairingDiagnostic = `    const businessNode = getBinaryNodeChild(pairSuccessNode, 'biz');
    // Diagnostic only: log stanza child TAGS, never payload bytes, identifiers,
    // signatures, nonces, encrypted metadata, or phone/account data.
    const pairSuccessTags = Array.isArray(pairSuccessNode?.content)
        ? pairSuccessNode.content.filter((child) => child && typeof child.tag === 'string').map((child) => child.tag)
        : [];
    console.warn('[BAILEYS-BIZ-HANDSHAKE] pair-success tags=' + pairSuccessTags.join(',') +
        ' platform=' + (platformNode?.attrs?.name || 'unknown') +
        ' encryption-metadata=' + pairSuccessTags.includes('encryption-metadata'));`

if (source.includes(pairingAnchor) && !source.includes('[BAILEYS-BIZ-HANDSHAKE]')) {
  source = source.replace(pairingAnchor, pairingDiagnostic)
}
if (!source.includes('[BAILEYS-BIZ-HANDSHAKE]')) {
  throw new Error('[baileys business patch] Pair-success diagnostic anchor not found; refusing unsafe patch.')
}

if (!source.includes('Platform.SMB_ANDROID') || !source.includes('config.businessAndroid || !config.browser[1]')) {
  throw new Error('[baileys business patch] Verification failed.')
}

await writeFile(target, source, 'utf8')
console.log('[baileys business patch] SMB_ANDROID + webInfo enabled only for businessAndroid sockets.')
