# NEXUS-MD  ·  engraved by ZUKO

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

## Railway (no volume)

Railway's disk is wiped on every deploy, so sessions are stored in Postgres instead:

1. In your Railway project: **New → Database → PostgreSQL**.
2. In the bot service → **Variables**: add `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`.
3. Deploy. The log should say `sessions stored in Postgres ✔`.

Linked accounts and per-account settings (like `.mode`) now survive redeploys, with no re-pairing.
Without `DATABASE_URL` the bot falls back to local files and warns you in the log.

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
