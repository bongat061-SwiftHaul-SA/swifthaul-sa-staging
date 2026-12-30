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


async function sendSupportReplyPush(userId: string | null, conversationId: string) {
  if (!userId || !serviceKey || !supabaseUrl) return;
  try {
    const profiles = await db(`user_profiles?id=eq.${encodeURIComponent(userId)}&select=role,account_status&limit=1`);
    const role = profiles?.[0]?.role;
    const appId = role === "customer" ? "za.co.swifthaul.customer"
      : role === "driver" ? "za.co.swifthaul.driver" : null;
    if (!appId || profiles?.[0]?.account_status !== "active") return;
    const response = await fetch(`${supabaseUrl}/functions/v1/push-notifications`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "send",
        user_id: userId,
        app_id: appId,
        title: "New SwiftHaul Support reply",
        body: "You have a new reply from SwiftHaul Support. Sign in to view it.",
        url: "/support/#support-account-title",
        tag: `support-reply-${conversationId}`,
        type: "support_reply",
        category: "support",
      }),
    });
    if (!response.ok) console.error("Support push dispatch failed", response.status);
  } catch (error) {
    console.error("Support push dispatch error", String(error).slice(0, 160));
  }
}

async function sendWhatsAppSupportText(phone: string, message: string) {
  const token = env("WHATSAPP_ACCESS_TOKEN");
  const phoneId = env("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneId) throw new Error("WhatsApp support sending is not configured.");
  const response = await fetch("https://graph.facebook.com/v22.0/" + phoneId + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone.replace(/^\+/, ""),
      type: "text",
      text: { preview_url: false, body: message },
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = String(result?.error?.code || response.status).slice(0, 40);
    throw new Error("WhatsApp provider rejected the support reply (" + code + ").");
  }
  const providerMessageId = String(result?.messages?.[0]?.id || "");
  if (!providerMessageId) throw new Error("WhatsApp provider did not return a message ID.");
  return providerMessageId;
}


async function fetchApprovedUtilityTemplates() {
  const token = env("WHATSAPP_ACCESS_TOKEN");
  const businessAccountId = env("WHATSAPP_BUSINESS_ACCOUNT_ID");
  if (!token || !businessAccountId) throw new Error("Approved WhatsApp templates are not configured for this account.");
  const url = new URL("https://graph.facebook.com/v22.0/" + encodeURIComponent(businessAccountId) + "/message_templates");
  url.searchParams.set("fields", "name,status,language,category,components");
  url.searchParams.set("limit", "100");
  const items: any[] = [];
  // Follow Meta's cursor pagination so valid approved templates are not hidden
  // merely because the Business Account has more than 100 templates. Bound the
  // number of pages and fail closed if Meta returns an invalid cursor response.
  for (let page = 0; page < 20; page++) {
    const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(result?.data)) throw new Error("Could not verify approved WhatsApp templates with Meta.");
    items.push(...result.data);
    const after = result?.paging?.cursors?.after;
    if (!result?.paging?.next) break;
    if (typeof after !== "string" || !after || after.length > 2048) throw new Error("Meta returned an invalid WhatsApp template pagination cursor.");
    url.searchParams.set("after", after);
    if (page === 19) throw new Error("The WhatsApp template list exceeds the safe pagination limit. Narrow the template catalogue before sending.");
  }
  return items.flatMap((item: any) => {
    if (item?.status !== "APPROVED" || item?.category !== "UTILITY" || typeof item?.name !== "string" || typeof item?.language !== "string") return [];
    const components = Array.isArray(item.components) ? item.components : [];
    // Initial release deliberately supports BODY-only utility templates. This
    // excludes marketing, authentication, media headers and interactive buttons.
    if (components.length !== 1 || components[0]?.type !== "BODY" || typeof components[0]?.text !== "string") return [];
    const matches = [...components[0].text.matchAll(/{{\s*(\d+)\s*}}/g)];
    const indexes = matches.map((match: any) => Number(match[1]));
    const parameterCount = indexes.length ? Math.max(...indexes) : 0;
    if (parameterCount > 10 || new Set(indexes).size !== parameterCount || indexes.some((value: number) => value < 1 || value > parameterCount)) return [];
    return [{ name: item.name, language: item.language, category: item.category, bodyText: components[0].text, parameterCount }];
  });
}

async function sendWhatsAppSupportTemplate(phone: string, name: string, language: string, parameters: string[]) {
  const approved = await fetchApprovedUtilityTemplates();
  const template = approved.find((item: any) => item.name === name && item.language === language);
  if (!template) throw new Error("This template is not currently verified as an approved Utility template. No message was sent.");
  if (parameters.length !== template.parameterCount || parameters.some(value => typeof value !== "string" || !value.trim() || value.length > 1024)) {
    throw new Error("The approved template requires exactly " + template.parameterCount + " non-empty text parameter(s).");
  }
  const token = env("WHATSAPP_ACCESS_TOKEN");
  const phoneId = env("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneId) throw new Error("WhatsApp support sending is not configured.");
  const body: any = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: phone.replace(/^\+/, ""),
    type: "template",
    template: { name, language: { code: language } },
  };
  if (parameters.length) body.template.components = [{
    type: "body",
    parameters: parameters.map(text => ({ type: "text", text })),
  }];
  const response = await fetch("https://graph.facebook.com/v22.0/" + phoneId + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = String(result?.error?.code || response.status).slice(0, 40);
    throw new Error("WhatsApp provider rejected the approved-template reply (" + code + ").");
  }
  const providerMessageId = String(result?.messages?.[0]?.id || "");
  if (!providerMessageId) throw new Error("WhatsApp provider did not return a message ID.");
  return { providerMessageId, preview: template.bodyText.replace(/{{\s*(\d+)\s*}}/g, (_: string, index: string) => parameters[Number(index) - 1] || "") };
}

async function requireAgent(req: Request, sessionId?: string, requireLiveSession = true) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ") || !publicKey) throw new Error("Support agent sign-in is required.");
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: publicKey, Authorization: auth } });
  if (!response.ok) throw new Error("Your support session is invalid or expired. Please sign in again.");
  const user = await response.json();
  const email = String(user.email || "").trim().toLowerCase();
  if (!email) throw new Error("Your account does not have a verified email address.");
  const [access, profiles] = await Promise.all([
    db(`support_agents?email=eq.${encodeURIComponent(email)}&is_active=eq.true&select=email,display_name,support_role,user_id&limit=1`),
    db(`user_profiles?id=eq.${user.id}&select=account_status&limit=1`),
  ]);
  if (!access?.length || access[0].user_id !== user.id) throw new Error("This account is not authorised for SwiftHaul support.");
  if (!profiles?.length || profiles[0].account_status !== "active") throw new Error("Your SwiftHaul account is not active. Contact Company Admin.");
  if (requireLiveSession) {
    if (typeof sessionId !== "string" || !/^[0-9a-f-]{36}$/i.test(sessionId)) throw new Error("Your live support workspace session is required. Sign in again.");
    const live = await db(`support_agent_sessions?id=eq.${sessionId}&agent_user_id=eq.${user.id}&session_status=eq.online&last_seen_at=gte.${encodeURIComponent(new Date(Date.now()-90000).toISOString())}&select=id&limit=1`);
    if (!live?.length) throw new Error("Your support workspace session has ended. Sign in again.");
  }
  return { ...user, supportAccess: access[0] };
}

function validToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{40,160}$/.test(token);
}

async function optionalCustomer(req: Request) {
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization) return null;
  if (!authorization.startsWith("Bearer ")) throw new Error("Your SwiftHaul session is invalid. Sign in again.");
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: publicKey, Authorization: authorization } });
  if (!response.ok) throw new Error("Your SwiftHaul session has expired. Sign in again.");
  const user = await response.json();
  const profiles = await db(`user_profiles?id=eq.${user.id}&select=id,full_name,role,account_status&limit=1`);
  const profile = profiles?.[0];
  if (!profile || !["customer","driver"].includes(profile.role) || profile.account_status !== "active") {
    throw new Error("An active Customer or Driver account is required for this support conversation.");
  }
  return { id: user.id, role: profile.role, full_name: profile.full_name || user.email || "SwiftHaul user" };
}

async function signedAvatar(bucket: string, path: string) {
  const response = await fetch(`${supabaseUrl}/storage/v1/object/sign/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 900 }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return null;
  const url = data.signedURL || data.signedUrl || "";
  return url.startsWith("http") ? url : url ? `${supabaseUrl}${url.startsWith("/") ? url : "/"+url}` : null;
}

async function avatarForUser(userId: string) {
  const [profiles, staff] = await Promise.all([
    db(`user_profiles?id=eq.${userId}&select=id,full_name,role,account_status&limit=1`),
    db(`support_agents?user_id=eq.${userId}&is_active=eq.true&select=display_name,support_role&limit=1`),
  ]);
  const profile = profiles?.[0];
  if (!profile || profile.account_status !== "active") return null;
  const agent = staff?.[0];
  let bucket = "", path = "";
  if (agent) { bucket = "support-agent-photos"; path = `agents/${userId}.jpg`; }
  else if (profile.role === "customer") { bucket = "customer-photos"; path = userId + ".jpg"; }
  else if (profile.role === "driver") { bucket = "driver-profile-photos"; path = userId + ".jpg"; }
  else return null;
  const url = await signedAvatar(bucket, path);
  return {
    url,
    name: agent?.display_name || profile.full_name || "SwiftHaul user",
    role: agent ? (agent.support_role === "support_admin" ? "Support Administrator" : "Support Agent") : (profile.role === "customer" ? "Customer" : "Driver"),
  };
}

async function conversationAvatars(conversation: any, messages: any[]) {
  const ids = [...new Set([conversation?.customer_user_id, conversation?.assigned_agent, ...(messages || []).map((m: any) => m.sender_user_id)].filter((id: unknown): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)))];
  const entries = await Promise.all(ids.map(async id => [id, await avatarForUser(id)] as const));
  return Object.fromEntries(entries.filter(([, avatar]) => avatar));
}

async function supportAgentPresence(userId: string) {
  const avatar = await avatarForUser(userId);
  if (!avatar || !["Support Agent","Support Administrator"].includes(avatar.role)) return null;
  const online = await db(`support_agent_sessions?agent_user_id=eq.${userId}&session_status=eq.online&last_seen_at=gte.${encodeURIComponent(new Date(Date.now()-90000).toISOString())}&select=id&limit=1`);
  return { ...avatar, status: online?.length ? "Online" : "Away" };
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
      const customer = await optionalCustomer(req);
      const visitorToken = input?.visitorToken;
      if (!validToken(visitorToken)) return json({ success: false, message: "This chat session is invalid. Refresh the page and try again." }, 400, origin);
      const tokenHash = await digest(visitorToken);
      if (action === "history") {
        const conversations = await db(`support_conversations?visitor_token_hash=eq.${tokenHash}&select=id,status,customer_user_id,customer_name,customer_email,last_message_at,created_at,updated_at&order=created_at.desc&limit=50`);
        const visible = [];
        for (const item of conversations || []) {
          if (customer?.id && item.customer_user_id && item.customer_user_id !== customer.id) continue;
          if (customer?.id && !item.customer_user_id) await db(`support_conversations?id=eq.${item.id}`, "PATCH", { customer_user_id: customer.id });
          const { customer_user_id, ...safeItem } = item;
          visible.push(safeItem);
        }
        return json({ success: true, conversations: visible }, 200, origin);
      }
      let conversationId = String(input?.conversationId || "");

      if (action === "start") {
        const existing = await db(`support_conversations?visitor_token_hash=eq.${tokenHash}&status=neq.closed&select=id,status,customer_user_id&limit=1`);
        if (existing?.length) {
          if (customer?.id && existing[0].customer_user_id && existing[0].customer_user_id !== customer.id) {
            return json({ success: false, message: "This browser support conversation is already linked to another account. Start a separate support conversation." }, 403, origin);
          }
          if (customer?.id && !existing[0].customer_user_id) {
            await db(`support_conversations?id=eq.${existing[0].id}`, "PATCH", { customer_user_id: customer.id });
          }
          return json({ success: true, conversationId: existing[0].id, status: existing[0].status }, 200, origin);
        }
        const created = await db("support_conversations", "POST", [{
          visitor_token_hash: tokenHash,
          customer_name: typeof input?.name === "string" ? input.name.trim().slice(0, 100) : null,
          customer_email: typeof input?.email === "string" ? input.email.trim().slice(0, 254) : null,
          customer_user_id: customer?.id || null,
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
      const conversations = await db(`support_conversations?id=eq.${conversationId}&visitor_token_hash=eq.${tokenHash}&select=id,status,customer_user_id,assigned_agent&limit=1`);
      if (!conversations?.length) return json({ success: false, message: "Chat conversation not found. Please start a new chat." }, 404, origin);
      const conversation = conversations[0];
      if (customer?.id && conversation.customer_user_id && conversation.customer_user_id !== customer.id) {
        return json({ success: false, message: "This support conversation belongs to another account." }, 403, origin);
      }
      if (customer?.id && !conversation.customer_user_id) {
        await db(`support_conversations?id=eq.${conversationId}`, "PATCH", { customer_user_id: customer.id });
        conversation.customer_user_id = customer.id;
      }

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
        await db("support_messages", "POST", [{ conversation_id: conversationId, sender_type: "customer", sender_user_id: customer?.id || null, body: message }]);
        await db(`support_conversations?id=eq.${conversationId}`, "PATCH", { last_message_at: new Date().toISOString() });
      }

      const [current, messages] = await Promise.all([
        db(`support_conversations?id=eq.${conversationId}&select=id,status,customer_user_id,assigned_agent&limit=1`),
        db(`support_messages?conversation_id=eq.${conversationId}&select=id,sender_type,sender_user_id,body,created_at&order=created_at.asc&limit=100`),
      ]);
      const currentConversation = current?.[0] || conversation;
      const avatars = await conversationAvatars(currentConversation, messages || []);
      const agentProfile = currentConversation.assigned_agent ? await supportAgentPresence(currentConversation.assigned_agent) : null;
      return json({ success: true, conversationId, status: currentConversation.status, messages: messages || [], avatars, agent_profile: agentProfile }, 200, origin);
    }

    const agent = await requireAgent(req, input?.sessionId);
    if (action === "agent_list") {
      const conversations = await db(`support_conversations?status=in.(waiting,human)&or=(assigned_agent.is.null,assigned_agent.eq.${agent.id})&select=id,customer_name,status,assigned_agent,last_message_at,created_at&order=last_message_at.desc&limit=100`);
      const safeQueue = (conversations || []).map((item: any) => item.assigned_agent === agent.id ? item : { ...item, customer_name: null });
      return json({ success: true, agent: { email: agent.email, display_name: agent.supportAccess.display_name, role: agent.supportAccess.support_role }, conversations: safeQueue }, 200, origin);
    }
    if (action === "agent_poll") {
      const id = String(input?.conversationId || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, message: "Conversation not found." }, 400, origin);
      const conversations = await db(`support_conversations?id=eq.${id}&assigned_agent=eq.${agent.id}&select=id,status,customer_name,customer_email,assigned_agent,channel&limit=1`);
      if (!conversations?.length) return json({ success: false, message: "This case is not assigned to your support account." }, 403, origin);
      const messages = await db(`support_messages?conversation_id=eq.${id}&select=id,sender_type,sender_user_id,body,created_at,channel,delivery_status&order=created_at.asc&limit=200`);
      if (!conversations?.length) return json({ success: false, message: "Conversation not found." }, 404, origin);
      const avatars = await conversationAvatars(conversations[0], messages || []);
      return json({ success: true, conversation: conversations[0], messages: messages || [], avatars }, 200, origin);
    }
    if (action === "agent_claim") {
      const id = String(input?.conversationId || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, message: "Conversation not found." }, 400, origin);
      const updated = await db(`support_conversations?id=eq.${id}&or=(assigned_agent.is.null,assigned_agent.eq.${agent.id})`, "PATCH", { status: "human", ai_paused: true, assigned_agent: agent.id });
      if (!updated?.length) return json({ success: false, message: "This case has already been claimed by another agent or is unavailable. Refresh the queue." }, 409, origin);
      return json({ success: true, conversation: updated[0] }, 200, origin);
    }
    if (action === "agent_templates") {
      const id = String(input?.conversationId || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, message: "Conversation not found." }, 400, origin);
      const conversations = await db(`support_conversations?id=eq.${id}&select=id,status,channel,customer_phone,assigned_agent&limit=1`);
      const conversation = conversations?.[0];
      if (!conversation || conversation.status === "closed" || conversation.channel !== "whatsapp") return json({ success: false, message: "Approved templates are available only for open WhatsApp conversations." }, 409, origin);
      if (!["waiting", "human"].includes(conversation.status) || conversation.assigned_agent !== agent.id) return json({ success: false, message: "You must be assigned to this case before selecting a WhatsApp template." }, 409, origin);
      const preference = await db(`whatsapp_contact_preferences?phone_e164=eq.${encodeURIComponent(conversation.customer_phone || "")}&select=opted_out&limit=1`);
      if (preference?.[0]?.opted_out === true) return json({ success: false, message: "This customer has opted out of WhatsApp messages." }, 409, origin);
      const templates = await fetchApprovedUtilityTemplates();
      return json({ success: true, templates }, 200, origin);
    }
    if (action === "agent_send_template") {
      const id = String(input?.conversationId || "");
      const name = String(input?.templateName || "");
      const language = String(input?.language || "");
      const parameters = Array.isArray(input?.parameters) ? input.parameters : [];
      const idempotencyKey = String(input?.idempotencyKey || "");
      if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[A-Za-z0-9_]{1,512}$/.test(name) || !/^[A-Za-z0-9_-]{2,16}$/.test(language) || !/^[0-9a-f-]{36}$/i.test(idempotencyKey) || parameters.length > 10 || parameters.some((value: unknown) => typeof value !== "string" || !value.trim() || value.length > 1024)) {
        return json({ success: false, message: "A valid conversation, approved template, language, idempotency key and template parameters are required." }, 400, origin);
      }
      const conversations = await db(`support_conversations?id=eq.${id}&select=id,status,channel,customer_phone,assigned_agent,ai_paused&limit=1`);
      const conversation = conversations?.[0];
      if (!conversation || conversation.status === "closed" || conversation.channel !== "whatsapp") return json({ success: false, message: "This WhatsApp conversation is unavailable or closed." }, 409, origin);
      if (!["waiting", "human"].includes(conversation.status) || conversation.assigned_agent !== agent.id) return json({ success: false, message: "You must be assigned to this case before sending a template." }, 409, origin);
      if (!conversation.customer_phone || !/^\+[1-9][0-9]{7,14}$/.test(conversation.customer_phone)) return json({ success: false, message: "This conversation has no valid WhatsApp customer number." }, 409, origin);
      const previous = await db(`support_messages?conversation_id=eq.${id}&idempotency_key=eq.${idempotencyKey}&select=id,delivery_status,provider_message_id&limit=1`);
      if (previous?.length) {
        if (previous[0].delivery_status === "failed") return json({ success: false, duplicate: true, deliveryStatus: "failed", message: "A previous attempt failed and was not resent. Check its provider status before creating a new reply." }, 409, origin);
        return json({ success: true, duplicate: true, deliveryStatus: previous[0].delivery_status || "queued", providerMessageId: previous[0].provider_message_id || null }, 200, origin);
      }
      const preference = await db(`whatsapp_contact_preferences?phone_e164=eq.${encodeURIComponent(conversation.customer_phone)}&select=opted_out&limit=1`);
      if (preference?.[0]?.opted_out === true) return json({ success: false, message: "This customer has opted out of WhatsApp messages. No template was sent." }, 409, origin);
      const approved = await fetchApprovedUtilityTemplates();
      const selected = approved.find((item: any) => item.name === name && item.language === language);
      if (!selected || selected.parameterCount !== parameters.length) return json({ success: false, message: "The selected template is no longer approved or its parameters do not match. Refresh the approved-template list." }, 409, origin);
      const preview = selected.bodyText.replace(/{{\s*(\d+)\s*}}/g, (_: string, index: string) => parameters[Number(index) - 1] || "");
      await db(`support_conversations?id=eq.${id}`, "PATCH", { status: "human", ai_paused: true, assigned_agent: agent.id, last_message_at: new Date().toISOString() });
      const queued = await db("support_messages", "POST", [{
        conversation_id: id, sender_type: "agent", sender_user_id: agent.id,
        body: "[WhatsApp approved template] " + preview.slice(0, 3900),
        channel: "whatsapp", delivery_status: "queued", idempotency_key: idempotencyKey,
        message_metadata: { provider: "meta_whatsapp_cloud_api", direction: "outbound", type: "template", template_name: name, template_language: language, template_category: "UTILITY" },
      }]);
      const queuedMessage = queued?.[0];
      if (!queuedMessage?.id) throw new Error("Could not safely queue the approved-template reply.");
      let latest: any[], latestPreference: any[];
      try {
        [latest, latestPreference] = await Promise.all([
          db(`support_conversations?id=eq.${id}&select=status,assigned_agent,ai_paused&limit=1`),
          db(`whatsapp_contact_preferences?phone_e164=eq.${encodeURIComponent(conversation.customer_phone)}&select=opted_out&limit=1`),
        ]);
      } catch {
        await db(`support_messages?id=eq.${queuedMessage.id}`, "PATCH", { delivery_status: "failed", message_metadata: { provider: "meta_whatsapp_cloud_api", direction: "outbound", send_error: "pre_send_guard_lookup_failed" } });
        return json({ success: false, deliveryStatus: "failed", message: "The final WhatsApp safety check failed. No template was sent." }, 503, origin);
      }
      const current = latest?.[0];
      if (!current || current.status !== "human" || current.assigned_agent !== agent.id || current.ai_paused !== true || latestPreference?.[0]?.opted_out === true) {
        await db(`support_messages?id=eq.${queuedMessage.id}`, "PATCH", { delivery_status: "failed", message_metadata: { provider: "meta_whatsapp_cloud_api", direction: "outbound", send_error: "send_guard_changed_before_provider_call" } });
        return json({ success: false, deliveryStatus: "failed", message: "The opt-out, assignment or human-takeover state changed. No template was sent." }, 409, origin);
      }
      let sent: { providerMessageId: string; preview: string };
      try {
        sent = await sendWhatsAppSupportTemplate(conversation.customer_phone, name, language, parameters);
      } catch (error) {
        await db(`support_messages?id=eq.${queuedMessage.id}`, "PATCH", { delivery_status: "failed", message_metadata: { provider: "meta_whatsapp_cloud_api", direction: "outbound", send_error: String(error instanceof Error ? error.message : "template_send_failed").slice(0, 300) } });
        return json({ success: false, deliveryStatus: "failed", message: error instanceof Error ? error.message : "Approved-template send failed." }, 502, origin);
      }
      try {
        await db(`support_messages?id=eq.${queuedMessage.id}`, "PATCH", { provider_message_id: sent.providerMessageId, delivery_status: "sent" });
      } catch {
        return json({ success: true, deliveryStatus: "queued", providerMessageId: sent.providerMessageId, persistencePending: true }, 202, origin);
      }
      return json({ success: true, deliveryStatus: "sent", providerMessageId: sent.providerMessageId }, 200, origin);
    }

    if (action === "agent_send") {
      const id = String(input?.conversationId || "");
      const message = typeof input?.message === "string" ? input.message.trim() : "";
      if (!/^[0-9a-f-]{36}$/i.test(id) || !message || message.length > 2000) return json({ success: false, message: "A conversation and a message of up to 2,000 characters are required." }, 400, origin);
      const conversations = await db(`support_conversations?id=eq.${id}&select=id,status,channel,customer_phone,last_customer_message_at,ai_paused,assigned_agent,customer_user_id&limit=1`);
      if (!conversations?.length || conversations[0].status === "closed") return json({ success: false, message: "This conversation is unavailable or closed." }, 409, origin);
      const conversation = conversations[0];

      if (conversation.assigned_agent !== agent.id) return json({ success: false, message: "You must claim and be assigned to this case before replying." }, 409, origin);
      if (conversation.channel === "whatsapp") {
        if (!["waiting", "human"].includes(conversation.status)) return json({ success: false, message: "A human agent must be requested before a WhatsApp support reply can be sent." }, 409, origin);
        const idempotencyKey = String(input?.idempotencyKey || "");
        if (!/^[0-9a-f-]{36}$/i.test(idempotencyKey)) return json({ success: false, message: "A valid message idempotency key is required. Please retry from the support inbox." }, 400, origin);
        if (!conversation.customer_phone || !/^\+[1-9][0-9]{7,14}$/.test(conversation.customer_phone)) return json({ success: false, message: "This WhatsApp conversation has no valid customer phone number." }, 409, origin);
        if (conversation.assigned_agent && conversation.assigned_agent !== agent.id) return json({ success: false, message: "This conversation is assigned to another support agent." }, 409, origin);

        const previous = await db(`support_messages?conversation_id=eq.${id}&idempotency_key=eq.${idempotencyKey}&select=id,delivery_status,provider_message_id&limit=1`);
        if (previous?.length) {
          if (previous[0].delivery_status === "failed") return json({ success: false, duplicate: true, deliveryStatus: "failed", message: "A previous attempt is recorded as failed and was not resent to avoid duplicate customer messages. Check provider delivery status before creating a new reply." }, 409, origin);
          return json({ success: true, duplicate: true, deliveryStatus: previous[0].delivery_status || "queued", providerMessageId: previous[0].provider_message_id || null }, 200, origin);
        }

        const optedOut = await db(`whatsapp_contact_preferences?phone_e164=eq.${encodeURIComponent(conversation.customer_phone)}&select=opted_out&limit=1`);
        if (optedOut?.[0]?.opted_out === true) return json({ success: false, message: "This customer has opted out of WhatsApp messages. No reply was sent." }, 409, origin);

        const lastCustomerMessageAt = conversation.last_customer_message_at ? Date.parse(conversation.last_customer_message_at) : NaN;
        const ageMs = Date.now() - lastCustomerMessageAt;
        if (!Number.isFinite(lastCustomerMessageAt) || ageMs < 0 || ageMs >= 24 * 60 * 60 * 1000) {
          return json({ success: false, code: "whatsapp_service_window_closed", message: "The 24-hour WhatsApp customer-service window has expired. A customer must message again, or an approved WhatsApp template must be used. This free-form reply was not sent." }, 409, origin);
        }

        // Pause automation and claim the conversation before any human reply is sent.
        await db(`support_conversations?id=eq.${id}`, "PATCH", {
          status: "human", ai_paused: true, assigned_agent: agent.id,
          last_message_at: new Date().toISOString(),
        });

        let queued: any[];
        try {
          queued = await db("support_messages", "POST", [{
            conversation_id: id, sender_type: "agent", sender_user_id: agent.id,
            body: message, channel: "whatsapp", delivery_status: "queued",
            idempotency_key: idempotencyKey,
            message_metadata: { provider: "meta_whatsapp_cloud_api", direction: "outbound" },
          }]);
        } catch (error) {
          const duplicate = await db(`support_messages?conversation_id=eq.${id}&idempotency_key=eq.${idempotencyKey}&select=id,delivery_status,provider_message_id&limit=1`);
          if (duplicate?.length) {
            if (duplicate[0].delivery_status === "failed") return json({ success: false, duplicate: true, deliveryStatus: "failed", message: "A previous attempt is recorded as failed and was not resent to avoid duplicate customer messages. Check provider delivery status before creating a new reply." }, 409, origin);
            return json({ success: true, duplicate: true, deliveryStatus: duplicate[0].delivery_status || "queued", providerMessageId: duplicate[0].provider_message_id || null }, 200, origin);
          }
          throw error;
        }
        const queuedMessage = queued?.[0];
        if (!queuedMessage?.id) throw new Error("Could not safely queue the WhatsApp support reply.");

        // Re-check all send gates immediately before contacting Meta. This
        // narrows races with a STOP command, agent reassignment or window expiry.
        let latestConversation: any[], latestPreference: any[];
        try {
          [latestConversation, latestPreference] = await Promise.all([
            db(`support_conversations?id=eq.${id}&select=status,assigned_agent,ai_paused,last_customer_message_at&limit=1`),
            db(`whatsapp_contact_preferences?phone_e164=eq.${encodeURIComponent(conversation.customer_phone)}&select=opted_out&limit=1`),
          ]);
        } catch {
          await db(`support_messages?id=eq.${queuedMessage.id}`, "PATCH", {
            delivery_status: "failed",
            message_metadata: { provider: "meta_whatsapp_cloud_api", direction: "outbound", send_error: "pre_send_guard_lookup_failed" },
          });
          return json({ success: false, deliveryStatus: "failed", message: "The final WhatsApp safety check could not be completed. No reply was sent." }, 503, origin);
        }
        const latest = latestConversation?.[0];
        const latestCustomerAt = latest?.last_customer_message_at ? Date.parse(latest.last_customer_message_at) : NaN;
        const latestAgeMs = Date.now() - latestCustomerAt;
        if (latestPreference?.[0]?.opted_out === true || !latest || latest.status !== "human" || latest.assigned_agent !== agent.id || latest.ai_paused !== true || !Number.isFinite(latestCustomerAt) || latestAgeMs < 0 || latestAgeMs >= 24 * 60 * 60 * 1000) {
          await db(`support_messages?id=eq.${queuedMessage.id}`, "PATCH", {
            delivery_status: "failed",
            message_metadata: { provider: "meta_whatsapp_cloud_api", direction: "outbound", send_error: "send_guard_changed_before_provider_call" },
          });
          return json({ success: false, deliveryStatus: "failed", message: "The conversation's opt-out, assignment, human-takeover or 24-hour window state changed before sending. No WhatsApp reply was sent." }, 409, origin);
        }

        let providerMessageId: string;
        try {
          providerMessageId = await sendWhatsAppSupportText(conversation.customer_phone, message);
        } catch (error) {
          await db(`support_messages?id=eq.${queuedMessage.id}`, "PATCH", {
            delivery_status: "failed",
            message_metadata: { provider: "meta_whatsapp_cloud_api", direction: "outbound", send_error: String(error instanceof Error ? error.message : "provider_send_failed").slice(0, 300) },
          });
          return json({ success: false, deliveryStatus: "failed", message: error instanceof Error ? error.message : "WhatsApp support reply failed." }, 502, origin);
        }
        try {
          await db(`support_messages?id=eq.${queuedMessage.id}`, "PATCH", {
            provider_message_id: providerMessageId, delivery_status: "sent",
          });
        } catch {
          // The provider accepted the message. Keep the idempotency row queued;
          // never re-send merely because persistence of the receipt ID failed.
          return json({ success: true, deliveryStatus: "queued", providerMessageId, persistencePending: true }, 202, origin);
        }
        return json({ success: true, deliveryStatus: "sent", providerMessageId }, 200, origin);
      }

      await db("support_messages", "POST", [{ conversation_id: id, sender_type: "agent", sender_user_id: agent.id, body: message }]);
      await db(`support_conversations?id=eq.${id}`, "PATCH", { status: "human", assigned_agent: agent.id, last_message_at: new Date().toISOString() });
      await sendSupportReplyPush(conversation.customer_user_id || null, id);
      return json({ success: true }, 200, origin);
    }
    if (action === "agent_close") {
      const id = String(input?.conversationId || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ success: false, message: "Conversation not found." }, 400, origin);
      const closed = await db(`support_conversations?id=eq.${id}&assigned_agent=eq.${agent.id}&status=neq.closed`, "PATCH", { status: "closed", updated_at: new Date().toISOString() });
      if (!closed?.length) return json({ success: false, message: "You must be assigned to this open case before closing it." }, 403, origin);
      return json({ success: true }, 200, origin);
    }
    return json({ success: false, message: "Unknown support action." }, 400, origin);
  } catch (error) {
    console.error("support-inbox error", error);
    const message = error instanceof Error ? error.message : "Support service error.";
    return json({ success: false, message }, 500, origin);
  }
});