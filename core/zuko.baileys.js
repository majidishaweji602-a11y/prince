// ZUKO — Official WhiskeySockets Baileys adapter
import * as B from '@whiskeysockets/baileys'

export const zukoMakeSock = B.default || B.makeWASocket

export const {
  useMultiFileAuthState: zukoAuthState,
  makeCacheableSignalKeyStore: zukoKeyStore,
  fetchLatestBaileysVersion: zukoLatestVersion,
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
