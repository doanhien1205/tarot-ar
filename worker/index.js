// Optional Cloudflare Worker: lets visitors get Claude readings without their
// own API key. It holds the key server-side and only forwards the one request
// shape this app makes.
//
//   cd worker && npx wrangler secret put ANTHROPIC_API_KEY && npx wrangler deploy
//   then build the app with VITE_AI_PROXY_URL=https://<your-worker>.workers.dev
//
// Anyone who can reach this URL from an allowed origin spends your credits:
// keep ALLOWED_ORIGINS tight and add a Cloudflare rate-limiting rule.

const UPSTREAM = "https://api.anthropic.com/v1/messages";
const ALLOWED_MODELS = new Set(["claude-opus-5-5"]);
const MAX_TOKENS = 16000;
const MAX_BODY_BYTES = 200_000;

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") ?? "";
    const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!allowed.includes(origin)) return new Response("Origin not allowed", { status: 403 });

    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": request.headers.get("Access-Control-Request-Headers") ?? "*",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    const reply = (status, message) =>
      new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message } }), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST" || new URL(request.url).pathname !== "/v1/messages") return reply(404, "Not found");

    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return reply(413, "Request too large");
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply(400, "Invalid JSON");
    }
    if (!ALLOWED_MODELS.has(body.model) || !(body.max_tokens <= MAX_TOKENS) || body.tools || body.mcp_servers) {
      return reply(400, "Request shape not allowed by this proxy");
    }

    const headers = {
      "Content-Type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": request.headers.get("anthropic-version") ?? "2023-06-01",
    };
    const beta = request.headers.get("anthropic-beta");
    if (beta) headers["anthropic-beta"] = beta;

    const upstream = await fetch(UPSTREAM, { method: "POST", headers, body: raw });
    const out = new Headers(cors);
    for (const h of ["content-type", "request-id", "retry-after"]) {
      const v = upstream.headers.get(h);
      if (v) out.set(h, v);
    }
    return new Response(upstream.body, { status: upstream.status, headers: out });
  },
};
