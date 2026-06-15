/**
 * JobMate AI Relay Worker
 *
 * A tiny free relay that lets the JobMate browser extension send "grabbed jobs"
 * to a sync code, and lets the JobMate web app poll/fetch jobs for that sync code.
 *
 * Storage: Cloudflare KV (free tier: 100k reads/day, 1k writes/day - plenty for personal use)
 *
 * Endpoints:
 *   POST /push/:code   - extension pushes a grabbed job { title, company, location, desc, url, source }
 *   GET  /pull/:code   - web app fetches all jobs queued for that code
 *   POST /clear/:code  - clears the queue after the web app has read it (optional)
 *
 * Setup:
 *   1. Create a free Cloudflare account (no card required for Workers free tier)
 *   2. Install wrangler: npm install -g wrangler
 *   3. wrangler login
 *   4. wrangler kv:namespace create JOBMATE_KV
 *   5. Add the returned namespace id to wrangler.toml
 *   6. wrangler deploy
 *
 * Your worker URL will look like: https://jobmate-relay.<your-subdomain>.workers.dev
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const MAX_JOBS_PER_CODE = 50;
const TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function isValidCode(code) {
  // Sync codes look like JM-XXXXX (5 alphanumeric chars)
  return /^[A-Z0-9]{2,12}$/i.test(code);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    // POST /push/:code
    const pushMatch = path.match(/^\/push\/([A-Za-z0-9\-]+)$/);
    if (pushMatch && request.method === "POST") {
      const code = pushMatch[1].toUpperCase();
      if (!isValidCode(code.replace("JM-", ""))) {
        return jsonResponse({ error: "Invalid sync code" }, 400);
      }

      let job;
      try {
        job = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON body" }, 400);
      }

      if (!job.title || !job.desc) {
        return jsonResponse({ error: "Job must include at least 'title' and 'desc'" }, 400);
      }

      const key = `jobs:${code}`;
      const existingRaw = await env.JOBMATE_KV.get(key);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];

      const newJob = {
        id: "ext-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
        title: String(job.title).slice(0, 200),
        company: String(job.company || "Unknown").slice(0, 200),
        location: String(job.location || "Remote").slice(0, 100),
        desc: String(job.desc).slice(0, 5000),
        url: String(job.url || "").slice(0, 500),
        source: String(job.source || "Browser extension").slice(0, 100),
        grabbedAt: Date.now(),
      };

      existing.unshift(newJob);
      const trimmed = existing.slice(0, MAX_JOBS_PER_CODE);

      await env.JOBMATE_KV.put(key, JSON.stringify(trimmed), { expirationTtl: TTL_SECONDS });

      return jsonResponse({ success: true, job: newJob, queueLength: trimmed.length });
    }

    // GET /pull/:code
    const pullMatch = path.match(/^\/pull\/([A-Za-z0-9\-]+)$/);
    if (pullMatch && request.method === "GET") {
      const code = pullMatch[1].toUpperCase();
      const key = `jobs:${code}`;
      const existingRaw = await env.JOBMATE_KV.get(key);
      const jobs = existingRaw ? JSON.parse(existingRaw) : [];
      return jsonResponse({ jobs });
    }

    // POST /clear/:code
    const clearMatch = path.match(/^\/clear\/([A-Za-z0-9\-]+)$/);
    if (clearMatch && request.method === "POST") {
      const code = clearMatch[1].toUpperCase();
      const key = `jobs:${code}`;
      await env.JOBMATE_KV.delete(key);
      return jsonResponse({ success: true });
    }

    // POST /remove/:code  body: { id: "ext-..." }
    const removeMatch = path.match(/^\/remove\/([A-Za-z0-9\-]+)$/);
    if (removeMatch && request.method === "POST") {
      const code = removeMatch[1].toUpperCase();
      const key = `jobs:${code}`;
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON body" }, 400);
      }
      const existingRaw = await env.JOBMATE_KV.get(key);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      const filtered = existing.filter((j) => j.id !== body.id);
      await env.JOBMATE_KV.put(key, JSON.stringify(filtered), { expirationTtl: TTL_SECONDS });
      return jsonResponse({ success: true, queueLength: filtered.length });
    }

    return jsonResponse({ error: "Not found", routes: ["POST /push/:code", "GET /pull/:code", "POST /clear/:code", "POST /remove/:code"] }, 404);
  },
};
