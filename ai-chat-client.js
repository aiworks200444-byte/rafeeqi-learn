// ai-chat-client.js - the app's whole client side. No framework, no secrets.
// Talks to the `ai-chat` edge function (which holds APP_WEBHOOK_SECRET server-side).
// Keeps conversation_id in localStorage per user, so the assistant remembers the thread.

const FN = "ai-chat";
const storeKey = (userId) => `rafeeqi_ai_chat_conversation_v1:${userId}`;

function loadConversation(userId) {
  try { return localStorage.getItem(storeKey(userId)) || null; } catch { return null; }
}
function saveConversation(userId, id) {
  try { id ? localStorage.setItem(storeKey(userId), id) : localStorage.removeItem(storeKey(userId)); } catch { /* private mode */ }
}

// askAi(supabase, "ازيك؟") -> { text, conversationId, messageId, provider, model, usage, fallbackUsed }
// opts: { locale: "ar" | "en", userId, conversationId } - all optional.
export async function askAi(supabase, message, opts = {}) {
  const text = String(message ?? "").trim();
  if (!text) throw new Error("message is empty");

  // the function uses the session's user id as user_id; we only need it to key localStorage
  let userId = opts.userId;
  if (!userId) {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id) throw new Error("not signed in");
    userId = data.user.id;
  }

  const conversationId = opts.conversationId ?? loadConversation(userId);
  const body = { message: text, locale: opts.locale === "en" ? "en" : "ar" };
  if (conversationId) body.conversation_id = conversationId; // same thread next time

  const { data, error } = await supabase.functions.invoke(FN, { body });

  // non-2xx: the function's JSON body sits on error.context
  if (error) {
    let detail = null;
    try { detail = await error.context?.json?.(); } catch { /* not JSON */ }
    const err = new Error(detail?.error || error.message || "ai-chat failed");
    err.errorType = detail?.error_type || "transport";
    err.requestId = detail?.request_id;
    err.status = detail?.http_status || error.context?.status;
    throw err;
  }
  if (!data || data.ok === false) {
    const err = new Error(data?.error || "ai-chat failed");
    err.errorType = data?.error_type || "upstream";
    err.requestId = data?.request_id;
    err.status = data?.http_status;
    throw err;
  }

  if (data.conversation_id) saveConversation(userId, data.conversation_id);
  return {
    text: data.text || "",
    conversationId: data.conversation_id || conversationId || null,
    messageId: data.message_id,
    provider: data.provider,
    model: data.model,
    usage: data.usage,
    fallbackUsed: !!data.fallback_used,
  };
}

// "محادثة جديدة" - forgets the thread; the next askAi starts a fresh conversation
export function resetConversation(userId) {
  saveConversation(userId, null);
}
