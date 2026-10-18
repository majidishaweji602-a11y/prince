// ⟦ZUKO⟧ the hub — one shared registry for every linked session
export const ZUKO_SIG = 'ⓅⓇⒾⓃⒸⒺ::𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸'

export const zukoHub = (globalThis.__zukoHub ??= {
  sig: ZUKO_SIG,
  startedAt: Date.now(),
  sessions: new Map(), // number -> session { number, sock, opened, startedAt, ... }
  pair: new Map(),     // number -> { status, code, at }
  commands: new Map()  // name -> command
})
