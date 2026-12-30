// Supabase Edge Function: ai-chat
// The app's only door to the n8n AI platform. The browser never sees the webhook secret:
// this function holds it, signs every request with the user's own identity, and returns
// the platform's answer unchanged.
//
// Deploy: Supabase dashboard -> Edge Functions -> New function "ai-chat" -> paste this file,
// or CLI: supabase functions deploy ai-chat   (JWT verification stays ON - keep it on)
// Secrets (never in the app, never in the browser):
//   supabase secrets set APP_WEBHOOK_SECRET=... CORE_CHAT_URL=https://<public-n8n-host>
// Optional: AI_CHAT_TIMEOUT_MS (default 60000)
//
// Called by the app as:
//   POST /functions/v1/ai-chat
//   apikey: <publishable key>
//   Authorization: Bearer <user access token>
//   body: { "message": "...", "conversation_id": "<uuid>" | null, "locale": "ar" | "en" }
// Self-check: open the function URL in a browser (GET) to see which variables were found.
//
// What goes upstream to POST {CORE_CHAT_URL}/webhook/ai-core-chat:
//   { channel: "app", user_id, conversation_id, message, request_id, locale }
//   x-internal-token: APP_WEBHOOK_SECRET
//   x-app-signature: hex HMAC-SHA256("<request_id>.<user_id>.<message>", APP_WEBHOOK_SECRET)
// user_id is taken from the verified Supabase session - never from the request body,
// so one person can never post as another.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

function env(name: string): string {
  try { return (Deno.env.get(name) || "").trim(); } catch { return ""; }
}

// new key format first, legacy names second (same as tg-login)
const SUPABASE_URL = env("SUPABASE_URL");
const SECRET_KEY = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY") || env("SERVICE_ROLE_KEY");
const PUBLIC_KEY = env("SUPABASE_PUBLISHABLE_KEY") || env("SUPABASE_ANON_KEY") || env("ANON_KEY");

// n8n side. CORE_CHAT_URL is the host root only - no /webhook, no trailing slash.
const CORE_CHAT_URL = env("CORE_CHAT_URL").replace(/\/+$/, "");
const APP_WEBHOOK_SECRET = env("APP_WEBHOOK_SECRET");
const WEBHOOK_PATH = "/webhook/ai-core-chat";
const TIMEOUT_MS = Math.max(5000, Number(env("AI_CHAT_TIMEOUT_MS") || 60000));

// input limits: keeps a runaway client from pushing a huge prompt into the model
const MAX_MESSAGE = 8000;
const LOCALES = ["ar", "en"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// true/false only - values are never echoed back
const ENV_STATE = {
  url: !!SUPABASE_URL,
  secret: !!SECRET_KEY,
  public: !!PUBLIC_KEY,
  core_chat_url: !!CORE_CHAT_URL,
  webhook_secret: !!APP_WEBHOOK_SECRET,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

// Every failure the app can see keeps the platform's own error shape,
// so the client has one way to read an error.
function fail(error: string, error_type: string, http_status: number, extra: Record<string, unknown> = {}) {
  return json({ ok: false, error, error_type, http_status, ...extra }, http_status);
}

// hex HMAC-SHA256 over "<request_id>.<user_id>.<message>" with the shared secret.
// The message signed here must be the exact string sent in the body - no re-trimming later.
async function signRequest(requestId: string, userId: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(APP_WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${requestId}.${userId}.${message}`),
  );
  return Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  // self-check: opening the URL in a browser tells you exactly what is wired
  if (req.method === "GET") {
    return json({
      ok: ENV_STATE.url && ENV_STATE.secret && ENV_STATE.public && ENV_STATE.core_chat_url && ENV_STATE.webhook_secret,
      function: "ai-chat",
      env: ENV_STATE,
      timeout_ms: TIMEOUT_MS,
    });
  }
  if (req.method !== "POST") return fail("method", "method", 405);

  if (!ENV_STATE.url || !ENV_STATE.secret || !ENV_STATE.public) {
    const missing: string[] = [];
    if (!ENV_STATE.url) missing.push("SUPABASE_URL");
    if (!ENV_STATE.secret) missing.push("SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY");
    if (!ENV_STATE.public) missing.push("SUPABASE_PUBLISHABLE_KEY or SUPABASE_ANON_KEY");
    return fail("missing supabase env", "config", 500, { missing });
  }
  if (!CORE_CHAT_URL || !APP_WEBHOOK_SECRET) {
    const missing: string[] = [];
    if (!CORE_CHAT_URL) missing.push("CORE_CHAT_URL");
    if (!APP_WEBHOOK_SECRET) missing.push("APP_WEBHOOK_SECRET");
    return fail("missing platform env", "config", 500, { missing });
  }
  // the token travels in a header: plaintext http would expose it. localhost is for `functions serve` only.
  if (!/^https:\/\//i.test(CORE_CHAT_URL) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(CORE_CHAT_URL)) {
    return fail("CORE_CHAT_URL must be https (expose n8n through ngrok, not raw http)", "config", 500);
  }

  // 1. who is calling: a real Supabase session, verified server-side.
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!bearer) return fail("no token", "auth", 401);

  const admin = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false } });
  const { data: who, error: whoErr } = await admin.auth.getUser(bearer);
  const userId = who?.user?.id;
  if (whoErr || !userId) return fail("bad token", "auth", 401);

  // 2. what they asked
  let payload: { message?: unknown; conversation_id?: unknown; locale?: unknown } = {};
  try { payload = await req.json(); } catch { /* handled below as empty message */ }

  const message = typeof payload.message === "string" ? payload.message.trim() : "";
  if (!message) return fail("message is required", "validation", 400);
  if (message.length > MAX_MESSAGE) {
    return fail(`message too long (max ${MAX_MESSAGE} characters)`, "validation", 400);
  }

  let conversationId: string | null = null;
  if (payload.conversation_id !== undefined && payload.conversation_id !== null && payload.conversation_id !== "") {
    if (typeof payload.conversation_id !== "string" || !UUID_RE.test(payload.conversation_id)) {
      return fail("conversation_id must be a uuid or null", "validation", 400);
    }
    conversationId = payload.conversation_id.toLowerCase();
  }

  const requested = typeof payload.locale === "string" ? payload.locale.trim().toLowerCase() : "";
  const locale = LOCALES.includes(requested) ? requested : "ar";

  // 3. sign and call the platform. request_id is our own random id (uuid = 36 chars, inside 8..128).
  const requestId = crypto.randomUUID();
  let signature: string;
  try {
    signature = await signRequest(requestId, userId, message);
  } catch {
    return fail("signing failed", "config", 500, { request_id: requestId });
  }

  const upstreamBody = JSON.stringify({
    channel: "app",
    user_id: userId,
    conversation_id: conversationId,
    message,
    request_id: requestId,
    locale,
  });

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  let upstream: Response;
  try {
    upstream = await fetch(CORE_CHAT_URL + WEBHOOK_PATH, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-token": APP_WEBHOOK_SECRET,
        "x-app-signature": signature,
        // harmless for n8n, and skips ngrok's free-tier browser warning page on POSTs
        "ngrok-skip-browser-warning": "true",
      },
      body: upstreamBody,
      signal: ac.signal,
    });
  } catch (err) {
    // n8n down, ngrok tunnel closed, DNS, TLS, or our own timeout
    const aborted = (err as Error)?.name === "AbortError";
    console.error("ai-chat upstream failed", requestId, aborted ? "timeout" : String(err));
    return fail(
      aborted ? "platform did not answer in time" : "platform unreachable",
      aborted ? "timeout" : "network",
      aborted ? 504 : 502,
      { request_id: requestId },
    );
  } finally {
    clearTimeout(timer);
  }

  // 4. pass the answer through. A 200 that is HTML (ngrok warning page, n8n error page,
  //    empty body) is a failure, not an answer - say so instead of handing garbage to the app.
  const raw = await upstream.text();
  let data: any = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }

  if (!data || typeof data !== "object") {
    console.error("ai-chat upstream not json", requestId, upstream.status, raw.slice(0, 200));
    return fail("platform did not return JSON", "upstream_not_json", 502, {
      request_id: requestId,
      upstream_status: upstream.status,
    });
  }

  if (!upstream.ok) {
    // upstream said no: keep its error text, fill in the pieces it may have left out
    return json({
      ok: false,
      error: typeof data.error === "string" ? data.error : `platform error (${upstream.status})`,
      error_type: data.error_type || "upstream",
      http_status: upstream.status,
      request_id: data.request_id || requestId,
      ...(data.conversation_id ? { conversation_id: data.conversation_id } : {}),
    }, upstream.status);
  }

  // success: return the platform's payload as-is (ok, conversation_id, message_id, provider,
  // model, text, usage, fallback_used). If it reported a soft failure with 200, keep that too.
  return json({ ...data, request_id: data.request_id || requestId });
});
