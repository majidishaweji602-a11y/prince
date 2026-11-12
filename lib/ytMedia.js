// ⟦ZUKO⟧ YouTube / media — Nexray (v1/ytmp3, ytmp3, savetube) → Ziaul (ytplaymp3) → Prexzy (audio + video)
// Nexray:  GET https://api.nexray.eu.cc/downloader/v1/ytmp3?url=
//          GET https://api.nexray.eu.cc/downloader/ytmp3?url=
//          GET https://api.nexray.eu.cc/downloader/savetube?url=
// Ziaul:   GET https://apiziaul.vercel.app/api/downloader/ytplaymp3?query=
// Prexzy:  GET https://prexzyapis.com/download/aio?url=   (video + fallback ya audio)
import axios from 'axios'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const NEXRAY_BASE = (process.env.NEXRAY_API || 'https://api.nexray.eu.cc').replace(/\/$/, '')
const ZIAUL_BASE = (process.env.ZIAUL_API || 'https://apiziaul.vercel.app').replace(/\/$/, '')
const PREXZY_BASE = (process.env.PREXZY_API || 'https://prexzyapis.com').replace(/\/$/, '')

const http = axios.create({
  timeout: 60000,
  validateStatus: () => true,
  maxRedirects: 5
})

export function isYoutubeUrl(v) {
  return /(?:youtube\.com|youtu\.be|music\.youtube\.com)/i.test(String(v || ''))
}

export function cleanName(name) {
  return (
    String(name || 'media')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/[^\w\s.-]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || 'media'
  )
}

function extractId(url) {
  const s = String(url)
