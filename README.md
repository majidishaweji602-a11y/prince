# 𝙿𝚁𝙸𝙽𝙲𝙴 𝙼𝙸𝙽𝙸  ·  

Lean multi-user WhatsApp bot base with a web pairing panel.

- **Baileys:** [`RennZSync/baileys`](https://github.com/RennZSync/baileys) (`@rennzsync/baileys`, ESM)
- **Commands:** `.ping` `.runtime` `.menu` `.owner` `.mode` `.tagall` `.hidetag` `.jid` — buttons on ping/runtime/menu/mode
- **Owner:** every linked account is the owner of its own bot (plus `OWNER_NUMBER`)
- **Channels:** every linked account auto-follows and auto-reacts to the channels in `config/zuko.config.js`
- **Web pair:** open `/webpair`, enter a number, get a pairing code

## Run

```bash
npm install
cp .env.example .env   # optional
npm start
```

Needs Node 20+ and `git` on the host (the Baileys fork installs from GitHub).
No native dependencies, plain-JSON/file storage under `storage/sessions/`, relative paths only, so it runs on any panel or VPS.

## Persistent database (Supabase / Heroku / Railway)

The bot supports an external PostgreSQL database. When `DATABASE_URL` is set, linked WhatsApp credentials/keys (`zuko_auth`) and per-account settings (`zuko_kv`) are stored in PostgreSQL, not on the dyno disk. This keeps them available when a Heroku dyno restarts, is recreated, or the app is redeployed. The database is independent of the hosting server.

### Supabase + Heroku

1. Create a Supabase project and set a strong database password.
2. In Supabase, open **Connect → Direct / Connection string** and choose **Session pooler** with **URI**. Use the Session pooler URI (port `5432`) on Heroku; Direct connections commonly require IPv6 and may not work from IPv4-only dynos.
3. In Heroku → app → **Settings → Config Vars**, add `DATABASE_URL` with the full PostgreSQL URI. Add `PGSSL=true`.
4. Deploy/restart the app. Startup creates the required `zuko_auth` and `zuko_kv` tables automatically. Check logs for `sessions stored in Postgres ✔`.
5. Keep the database password out of GitHub, source code, screenshots, and chat. Do not use the Supabase `anon` or `service_role` API key as `DATABASE_URL`.

Without `DATABASE_URL`, the app uses local files; those files can be lost when the host replaces its dyno. An external database preserves data, but it does not keep the bot process running: after moving to a new host, set the same `DATABASE_URL` there and deploy the code. WhatsApp sessions can still be invalidated by WhatsApp itself if the device is logged out or credentials are revoked.

## Layout (zuko-engraved)

```
index.js                 entry
config/zuko.config.js    owner, prefixes, channels, reactions
core/zuko.hub.js         shared registry (sessions, pairing state, commands)
core/zuko.baileys.js     the one place that imports the Baileys fork
core/zuko.sock.js        zuko.sock — builds/reconnects one socket per number
core/zuko.pair.js        web pairing API + panel
core/zuko.newsletter.js  auto-follow + auto-react
core/zuko.handler.js     routes text / button taps / list taps → commands
core/zuko.buttons.js     button sender with plain-text fallback
commands/                ping.js, runtime.js  (add more here)
```

## Writing a command

```js
// commands/hello.js
export default {
  name: 'hello',
  async run(zuko) {
    await zuko.reply('hi!')                       // quoted text reply
    await zuko.sock.sendMessage(zuko.jid, { text: 'raw socket access' })
    await zuko.buttons({ text: 'Pick', buttons: [{ id: '.ping', text: '🏓 Ping' }] })
  }
}
```

`zuko` gives you: `sock, session, msg, jid, sender, args, text, prefix, isGroup, isOwner, reply(), react(), buttons()`.
Set `owner: true` on a command to restrict it to the owner.

## Notes

- Buttons use the fork's classic `buttonsMessage` (the format it documents as rendering on every client). If a send fails, the bot falls back to plain text listing the commands.
- Pairing requests are rate-limited to one per minute per IP.
- Channel IDs live in `config/zuko.config.js` → `newsletter.channels`.
