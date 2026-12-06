// ⟦ZUKO⟧ single doorway to the Baileys fork (github.com/RennZSync/baileys → @rennzsync/baileys)
import * as B from '@rennzsync/baileys'

export const zukoMakeSock = B.default || B.makeWASocket
export const {
  useMultiFileAuthState: zukoAuthState,
  makeCacheableSignalKeyStore: zukoKeyStore,
  fetchLatestBaileysVersion: zukoLatestVersion,
  fetchLatestWaWebVersion: zukoLatestWaWebVersion,
  DisconnectReason: ZukoDisconnect,
  Browsers: ZukoBrowsers,
  BufferJSON: zukoBufferJSON,
  initAuthCreds: zukoInitCreds,
  proto: zukoProto,
  buildButtonsMessage: zukoBuildButtons,
  sendClassicMessage: zukoSendClassic,
  generateWAMessageFromContent: zukoGenMsg,
  prepareWAMessageMedia: zukoPrepMedia,
  generateWAMessageContent: zukoGenContent
} = B

if (typeof zukoMakeSock !== 'function') {
  throw new Error('[ZUKO] @rennzsync/baileys did not export makeWASocket — check the install')
}
