import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ALLOWED_ORIGINS = new Set([
  "https://swifthaul-sa.co.za",
  "https://bongat061-swifthaul-sa.github.io",
]);

const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://swifthaul-sa.co.za",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
});

const json = (body: unknown, status = 200, origin: string | null = null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const env = (key: string) => Deno.env.get(key) ?? "";
const keyFromJson = (raw: string, name = "default") => {
  try { return JSON.parse(raw)?.[name] ?? ""; } catch { return ""; }
};
const supabaseUrl = env("SUPABASE_URL");
const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY") || keyFromJson(env("SUPABASE_SECRET_KEYS"));
const publicKey = env("SUPABASE_ANON_KEY") || keyFromJson(env("SUPABASE_PUBLISHABLE_KEYS"));

async function digest(value: string) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

async function db(path: string, method = "GET", body?: unknown) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: method === "GET" ? "return=representation" : "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!response.ok) throw new Error(data?.message || data?.hint || data?.details || `Database request failed (${response.status})`);
  return data;
}

async function requireAgent(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ") || !publicKey) throw new Error("Support agent sign-in is required.");
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: publicKey, Authorization: auth },
  });
  if (!response.ok) throw new Error("Your support session is invalid or expired. Please sign in again.");
  const user = await response.json();
  const email = String(user.email || "").toLowerCase();
  // Retain the dedicated support-agent login and allow only active Company Admins.
  if (email === "support@swifthaul-sa.co.za") return user;
  const profiles = await db(`user_profiles?id=eq.${encodeURIComponent(user.id)}&select=id,role,account_status&limit=1`);
  const profile = profiles?.[0];
  if (!profile || !["admin", "dispatcher"].includes(profile.role) || profile.account_status !== "active") {
    throw new Error("An active Company Admin or authorised SwiftHaul support agent account is required.");
  }
  return user;
}

function validToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{40,160}$/.test(token);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", { status: 403 });
    return new Response("ok", { status: 204, headers: cors(origin) });
  }
  if (req.method !== "POST") return json({ success: false, message: "Method not allowed." }, 405, origin);
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ success: false, message: "Origin not allowed." }, 403, origin);
  if (!supabaseUrl || !serviceKey || !publicKey) return json({ success: false, message: "Support service is not configured." }, 503, origin);

  try {
    const input = await req.json();
    const action = String(input?.action || "");
    const customerActions = new Set(["start", "send", "request_human", "poll", "history"]);

    if (customerActions.has(action)) {
      const visitorToken = input?.visitorToken;
      if (!validToken(visitorToken)) return json({ success: false, message: "This chat session is invalid. Refresh the page and try again." }, 400, origin);
      const tokenHash = await digest(visitorToken);
      if (action === "history") {
        const conversations = await db(`support_conversations?visitor_token_hash=eq.${tokenHash}&select=id,status,customer_name,customer_email,last_message_at,created_at,updated_at&order=created_at.desc&limit=50`);
        return json({ success: true, conversations: conversations || [] }, 200, origin);
      }
      let conversationId = String(input?.conversationId || "");

      if (action === "start") {
        const existing = await db(`support_conversations?visitor_token_hash=eq.${tokenHash}&status=neq.closed&select=id,status&limit=1`);
        if (existing?.length) {
          return json({ success: true, conversationId: existing[0].id, status: existing[0].status }, 200, origin);
        }
        const created = await db("support_conversations", "POST", [{
          visitor_token_hash: tokenHash,
          customer_name: typeof input?.name === "string" ? input.name.trim().slice(0, 100) : null,
          customer_email: typeof input?.email === "string" ? input.email.trim().slice(0, 254) : null,
          status: "ai",
          last_message_at: new Date().toISOString(),
        }]);
        conversationId = created?.[0]?.id;
        if (!conversationId) throw new Error("Could not create the support conversation.");
        await db("support_messages", "POST", [{
          conversation_id: conversationId,
          sender_type: "system",
          body: "This conversation has been opened. You can request a human support agent at any time.",
        }]);
        return json({ success: true, conversationId, status: "ai" }, 200, origin);
      }

      if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return json({ success: false, message: "Chat conversation not found." }, 400, origin);
      const conversations = await db(`support_conversations?id=eq.${conversationId}&visitor_token_hash=eq.${tokenHash}&select=id,status&limit=1`);
      if (!conversations?.length) return json({ success: false, message: "Chat conversation not found. Please start a new chat." }, 404, origin);
      const conversation = conversations[0];

      if (action === "request_human") {
        if (conversation.status === "closed") return json({ success: false, message: "This conversation is closed. Please start a new chat." }, 409, origin);
        if (conversation.status === "ai") {
          await db(`support_conversations?id=eq.${conversationId}`, "PATCH", { status: "waiting", last_message_at: new Date().toISOString() });
          await db("support_messages", "POST", [{
            conversation_id: conversationId,
            sender_type: "system",
            body: "A human support agent has been requested. Please leave your message here; our team will reply in this chat.",
          }]);
        }
      } else if (action === "send") {
        const message = typeof input?.message === "string" ? input.message.trim() : "";
        if (!message || message.length > 2000) return json({ success: false, message: "Please enter a message of up to 2,000 characters." }, 400, origin);
        if (conversation.status === "closed") return json({ success: false, message: "This conversation is closed. Please start a new chat." }, 409, origin);
        await db("support_messages", "POST", [{ conversation_id: conversationId, sender_type: "customer", body: message }]);
        await db(`support_conversations?id=eq.${conversationId}`, "PATCH", { last_message_at: new Date().toISOString() });
      }

      const [current, messages] = await Promise.all([
        db(`support_conversations?id=eq.${conversationId}&select=id,status&limit=1`),
        db(`support_messages?conversation_id=eq.${conversationId}&select=id,sender_type,body,created_at&order=created_at.asc&limit=100`),
      ]);
      return json({ success: true, conversationId, status: current?.[0]?.status || conversation.status, messages: messages || [] }, 200, origin);
    }

    const agent = await requireAgent(req);
    if (action === "agent_list") {
      const conversations = await db("support_conversations?status=in.(waiting,human)&select=id,customer_name,customer_email,status,assigned_agent,last_message_at,created_at&order=last_message_at.desc&limit=100");
      return json({ success: true, conversations: conversations || [] }, 200, origin);
    }
    if (action === "agent_poll") {
      const id = String(input?.conversationId || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, message: "Conversation not found." }, 400, origin);
      const [conversations, messages] = await Promise.all([
        db(`support_conversations?id=eq.${id}&select=id,status,customer_name,customer_email,assigned_agent&limit=1`),
        db(`support_messages?conversation_id=eq.${id}&select=id,sender_type,body,created_at&order=created_at.asc&limit=200`),
      ]);
      if (!conversations?.length) return json({ success: false, message: "Conversation not found." }, 404, origin);
      return json({ success: true, conversation: conversations[0], messages: messages || [] }, 200, origin);
    }
    if (action === "agent_claim") {
      const id = String(input?.conversationId || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, message: "Conversation not found." }, 400, origin);
      const updated = await db(`support_conversations?id=eq.${id}`, "PATCH", { status: "human", assigned_agent: agent.id });
      if (!updated?.length) return json({ success: false, message: "Conversation not found." }, 404, origin);
      return json({ success: true, conversation: updated[0] }, 200, origin);
    }
    if (action === "agent_send") {
      const id = String(input?.conversationId || "");
      const message = typeof input?.message === "string" ? input.message.trim() : "";
      if (!/^[0-9a-f-]{36}$/i.test(id) || !message || message.length > 2000) return json({ success: false, message: "A conversation and a message of up to 2,000 characters are required." }, 400, origin);
      const conversations = await db(`support_conversations?id=eq.${id}&select=id,status&limit=1`);
      if (!conversations?.length || conversations[0].status === "closed") return json({ success: false, message: "This conversation is unavailable or closed." }, 409, origin);
      await db("support_messages", "POST", [{ conversation_id: id, sender_type: "agent", sender_user_id: agent.id, body: message }]);
      await db(`support_conversations?id=eq.${id}`, "PATCH", { status: "human", assigned_agent: agent.id, last_message_at: new Date().toISOString() });
      return json({ success: true }, 200, origin);
    }
    if (action === "agent_close") {
      const id = String(input?.conversationId || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, message: "Conversation not found." }, 400, origin);
      await db(`support_conversations?id=eq.${id}`, "PATCH", { status: "closed", updated_at: new Date().toISOString() });
      return json({ success: true }, 200, origin);
    }
    return json({ success: false, message: "Unknown support action." }, 400, origin);
  } catch (error) {
    console.error("support-inbox error", error);
    const message = error instanceof Error ? error.message : "Support service error.";
    return json({ success: false, message }, 500, origin);
  }
});