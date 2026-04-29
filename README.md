# Shipmates

Shipmates is a Discord hackathon matchmaking app built to run on Cloudflare's free tier. Organizers create an event and connect a Discord server; participants sign up through Discord slash commands and receive private, deterministic teammate recommendations.

## Runtime

- TypeScript
- Cloudflare Workers
- Workers Static Assets
- Cloudflare D1
- Hono server-rendered organizer UI
- Discord HTTP Interactions

The production app does not use a long-running Discord Gateway bot. Prefix commands and arbitrary message-reading are intentionally out of scope so the app can run serverlessly.

## Local setup

```bash
npm install
npx wrangler d1 create shipmates
npx wrangler d1 migrations apply shipmates --local
```

Copy the D1 database id into `wrangler.toml`, then set local development secrets in `.dev.vars`:

```bash
DISCORD_APPLICATION_ID=your_application_id
DISCORD_PUBLIC_KEY=your_public_key
DISCORD_CLIENT_ID=your_client_id
DISCORD_CLIENT_SECRET=your_client_secret
DISCORD_REDIRECT_URI=http://127.0.0.1:8787/auth/discord/callback
DISCORD_BOT_TOKEN=your_bot_token_for_command_registration
COOKIE_SECRET=local_random_secret
```

Run locally:

```bash
npm run dev
```

Open `http://127.0.0.1:8787`, log in with Discord, create an event, choose a matchmaking channel name such as `matchmaking`, and install the app to the selected server.

## Discord setup

In the Discord Developer Portal:

- Set the Interactions Endpoint URL to `https://your-worker-domain/discord/interactions`.
- Add the OAuth redirect URI `https://your-worker-domain/auth/discord/callback`.
- Use the install scope `applications.commands`.
- Do not enable Gateway intents for Shipmates.

Register slash commands:

```bash
npm run register:commands
```

For immediate testing in one server, set `DISCORD_GUILD_ID` when registering commands:

```bash
DISCORD_GUILD_ID=your_test_server_id npm run register:commands
```

Commands:

- `/signup` starts or edits a participant profile with past-build examples, capability categories, domain expertise, AI workflow, availability, and event tracks.
- `/profile` shows the saved profile privately.
- `/matches` returns private balanced team suggestions for 3-5 person hackathon teams.
- `/matching_round preview` checks whether the current event is ready for a matching round.
- `/matching_round publish` snapshots confirmed profiles and publishes private team suggestions.
- `/matching_round status` shows the latest published matching round.
- `/event_status` shows the current server's event configuration privately.

Organizers should create the configured channel, for example `#matchmaking`, and ask participants to use Shipmates commands there. The first command run in a channel whose name matches the organizer setting stores the Discord channel id; after that, Shipmates asks users to move to that dedicated channel if they run commands elsewhere.

## Deploy

```bash
npx wrangler d1 migrations apply shipmates --remote
npm run register:commands
npm run deploy
```

Required Cloudflare secrets:

```bash
npx wrangler secret put DISCORD_APPLICATION_ID
npx wrangler secret put DISCORD_PUBLIC_KEY
npx wrangler secret put DISCORD_CLIENT_ID
npx wrangler secret put DISCORD_CLIENT_SECRET
npx wrangler secret put DISCORD_REDIRECT_URI
npx wrangler secret put DISCORD_BOT_TOKEN
npx wrangler secret put COOKIE_SECRET
```

## Development

```bash
npm test
npm run build
```

The older Python prototype remains in the repository as migration reference for now. The Cloudflare TypeScript app is the production path.
