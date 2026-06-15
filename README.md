# JobMate AI Relay — Deployment Guide

This is a tiny, **free** Cloudflare Worker that connects the JobMate browser extension to the JobMate web app. It lets the extension "push" a job it grabbed from a page, and lets the web app "pull" those jobs using a shared sync code.

No database, no server costs, no credit card required for Cloudflare's free tier.

---

## 1. Create a free Cloudflare account

Go to https://dash.cloudflare.com/sign-up and sign up (free).

## 2. Install Wrangler (Cloudflare's CLI)

```bash
npm install -g wrangler
wrangler login
```

This opens a browser to authorize Wrangler with your Cloudflare account.

## 3. Create the KV namespace (this is the "database")

```bash
wrangler kv:namespace create JOBMATE_KV
```

This prints something like:

```toml
kv_namespaces = [
  { binding = "JOBMATE_KV", id = "abc123def456..." }
]
```

Copy the `id` value.

## 4. Update `wrangler.toml`

Open `wrangler.toml` and replace `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` with the id from step 3.

## 5. Deploy

```bash
wrangler deploy
```

You'll get a URL like:

```
https://jobmate-relay.<your-subdomain>.workers.dev
```

**This is your relay URL.** You'll need it for both the extension and the web app.

---

## 6. Wire it into the extension

Open `popup/popup.js` in the extension folder and find the line:

```js
const RELAY_URL = "https://jobmate-relay.example.workers.dev";
```

Replace it with your real deployed URL.

## 7. Wire it into the web app

In the web app, when entering your sync code, the app will call:

```
GET https://jobmate-relay.<your-subdomain>.workers.dev/pull/JM-XXXXX
```

Update the `RELAY_URL` constant in the web app's script to match your deployed URL.

---

## API reference

| Method | Path | Description |
|--------|------|-------------|
| POST | `/push/:code` | Extension sends a grabbed job. Body: `{ title, company, location, desc, url, source }` |
| GET | `/pull/:code` | Web app fetches all queued jobs for that code |
| POST | `/remove/:code` | Body `{ id }` — removes one job from the queue (after it's been imported) |
| POST | `/clear/:code` | Clears the entire queue for that code |

Jobs auto-expire after 7 days and the queue is capped at 50 jobs per code.

---

## Cost

Cloudflare Workers free tier (no card needed): 100,000 requests/day, 100,000 KV reads/day, 1,000 KV writes/day. This is far more than a personal job search — or even hundreds of users — would need.

If JobMate AI grows beyond free-tier limits, Cloudflare's paid tier starts at $5/month for 10M requests.
