// ZUKO — Official WhiskeySockets Baileys adapter
import * as B from '@whiskeysockets/baileys'

export const zukoMakeSock = B.default || B.makeWASocket

export const {
  useMultiFileAuthState: zukoAuthState,
  makeCacheableSignalKeyStore: zukoKeyStore,
  fetchLatestBaileysVersion: zukoLatestVersion,
  fetchLatestWaWebVersion: zukoLatestWaWeb,
  DisconnectReason: ZukoDisconnect,
  Browsers: ZukoBrowsers,
  BufferJSON: zukoBufferJSON,
  initAuthCreds: zukoInitCreds,
  proto: zukoProto,
  generateWAMessageFromContent: zukoGenMsg,
  generateWAMessageContent: zukoGenContent,
  prepareWAMessageMedia: zukoPrepMedia
} = B

if (typeof zukoMakeSock !== 'function') {
  throw new Error(
    '[ZUKO] Official @whiskeysockets/baileys makeWASocket export missing'
  )
}

if (typeof zukoGenMsg !== 'function') {
  throw new Error(
    '[ZUKO] Official generateWAMessageFromContent export missing'
  )
}

if (typeof zukoPrepMedia !== 'function') {
  throw new Error(
    '[ZUKO] Official prepareWAMessageMedia export missing'
  )
}

// OPTIONAL (set WA_PLATFORM_MACOS=1 in Heroku Config Vars): WhatsApp has been rejecting the
// "WEB" platform id with 405 for some Baileys builds. This sends MACOS instead. Off by default.
if (process.env.WA_PLATFORM_MACOS === '1') {
  try {
    const P = zukoProto?.ClientPayload?.UserAgent?.Platform
    if (P && P.MACOS !== undefined) { P.WEB = P.MACOS; console.log('[ZUKO] WA_PLATFORM_MACOS=1 → using MACOS platform id') }
    else console.log('[ZUKO] WA_PLATFORM_MACOS=1 but Platform enum not found; ignored')
  } catch (e) { console.log('[ZUKO] WA_PLATFORM_MACOS failed: ' + e.message) }
}
