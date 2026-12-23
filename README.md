# malikremgcregionbot

Discord bot powered by the [MalikRemgcRegion](https://malikremgcregion.github.io) tracker API (`/club7000`, `/gamescollectors`, `/remgc`, `/remgcn`, `/steamdb1000`, `/profile`, `/summary`).

## Deploy 24/7 for Free on Cloudflare Workers (HTTP Interactions)

1. Install Wrangler CLI or use `npx`:
   ```bash
   npx wrangler login
   ```
2. Add your **Discord Public Key** (Discord Developer Portal -> your app -> **General Information** -> **Public Key**) as a Worker secret:
   ```bash
   npx wrangler secret put DISCORD_PUBLIC_KEY
   ```
3. Deploy the Worker:
   ```bash
   npx wrangler deploy
   ```
4. Copy the deployed `https://<name>.<subdomain>.workers.dev` URL into Discord Developer Portal -> **General Information** -> **Interactions Endpoint URL** and save.
5. Register the slash commands (once):
   ```bash
   DISCORD_APPLICATION_ID=<your_app_id> DISCORD_TOKEN=<your_bot_token> npm run register
   ```

## Run Locally (Gateway Mode)

Set `TOKEN_DEV` or `TOKEN_PROD` in `.env`, then run `npm run dev` (or `npm start`).