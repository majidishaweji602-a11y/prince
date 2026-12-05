// Prince Mini Bot official-repository startup guard.
const OFFICIAL_REPO = 'majidishaweji602-a11y/prince'

function normalizeRepo(value) {
  return String(value || '')
    .trim()
    .replace(/^git@github\\.com:/i, '')
    .replace(/^https?:\\/\\/github\\.com\\//i, '')
    .replace(/\\.git$/i, '')
    .replace(/\\/+$/, '')
    .toLowerCase()
}

export function zukoVerifyOfficialRepo() {
  const configured = normalizeRepo(process.env.UPDATE_REPO)
  if (configured !== OFFICIAL_REPO) {
    console.error('[PRINCE MINI BOT] Startup blocked: this bot is authorized only for the official repository.')
    console.error('[PRINCE MINI BOT] Set UPDATE_REPO=majidishaweji602-a11y/prince on the official deployment.')
    process.exit(1)
  }
  console.log('[PRINCE MINI BOT] Official repository setting verified.')
}
