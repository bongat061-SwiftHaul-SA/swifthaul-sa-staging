import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient, fallbackToSms } from "./shared.ts";

const headers = { "Content-Type":"application/json", "Cache-Control":"no-store" };
const reply = (status:number, body:Record<string,unknown>) => new Response(JSON.stringify(body),{status,headers});

async function verifySignature(raw:string, signature:string, secret:string) {
  if (!signature.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(raw)));
  const expected = "sha256=" + [...digest].map(x=>x.toString(16).padStart(2,"0")).join("");
  if (expected.length !== signature.length) return false;
  let mismatch = 0; for(let i=0;i<expected.length;i++) mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return mismatch === 0;
}

async function verifyTwilioSignature(url:string, params:URLSearchParams, signature:string, authToken:string) {
  const keys=[...new Set([...params.keys()])].sort();
  const data=url+keys.map(key=>key+params.get(key)).join("");
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(authToken),{name:"HMAC",hash:"SHA-1"},false,["sign"]);
  const digest=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(data)));
  const expected=btoa(String.fromCharCode(...digest));
  if(expected.length!==signature.length)return false;
  let mismatch=0;for(let i=0;i<expected.length;i++)mismatch|=expected.charCodeAt(i)^signature.charCodeAt(i);
  return mismatch===0;
}


async function sha256Hex(value:string) {
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)));
  return [...digest].map(x=>x.toString(16).padStart(2,"0")).join("");
}

async function mirrorWhatsAppSupportMessage(db:any, message:any) {
  const senderPhone=String(message.sender_phone||"");
  const senderDigits=senderPhone.replace(/[^0-9]/g,"");
  const providerId=String(message.provider_message_id||"");
  const body=String(message.message_text||"").trim().slice(0,4000);
  if(!senderDigits||!providerId||!body)return;
  const visitorHash=await sha256Hex("swifthaul-whatsapp:"+senderDigits);
  const {data:conversations,error:lookupError}=await db.from("support_conversations")
    .select("id,status,ai_paused,assigned_agent")
    .eq("channel","whatsapp").eq("customer_phone",senderPhone)
    .order("last_message_at",{ascending:false}).limit(1);
  if(lookupError)throw lookupError;
  let conversation=conversations?.[0];
  if(!conversation) {
    const {data:created,error:createError}=await db.from("support_conversations").insert({
      visitor_token_hash:visitorHash,
      customer_name:String(message.sender_name||"WhatsApp customer").slice(0,100),
      status:"ai",channel:"whatsapp",customer_phone:senderPhone,
      whatsapp_contact_id:senderDigits,
      last_customer_message_at:message.provider_timestamp||new Date().toISOString(),
      last_message_at:new Date().toISOString(),
      channel_metadata:{provider:"meta_whatsapp_cloud_api"}
    }).select("id,status,ai_paused,assigned_agent").single();
    if(createError) {
      if(createError.code!=="23505")throw createError;
      const {data:existing,error:retryError}=await db.from("support_conversations")
        .select("id,status,ai_paused,assigned_agent")
        .eq("channel","whatsapp").eq("customer_phone",senderPhone)
        .order("last_message_at",{ascending:false}).limit(1);
      if(retryError||!existing?.[0])throw createError;
      conversation=existing[0];
    } else {
      conversation=created;
    }
  } else {
    const update={
      customer_name:String(message.sender_name||"WhatsApp customer").slice(0,100),
      last_customer_message_at:message.provider_timestamp||new Date().toISOString(),
      last_message_at:new Date().toISOString(),
      ...(conversation.status==="closed"?{status:"ai",ai_paused:false,assigned_agent:null}:{})
    };
    const {error:updateError}=await db.from("support_conversations").update(update).eq("id",conversation.id);
    if(updateError)throw updateError;
  }
  const {error:messageError}=await db.from("support_messages").insert({
    conversation_id:conversation.id,sender_type:"customer",body,
    channel:"whatsapp",provider_message_id:providerId,
    message_metadata:{provider:"meta_whatsapp_cloud_api",message_type:message.message_type||"unknown"}
  });
  if(messageError && messageError.code!=="23505")throw messageError;
}


function getWhatsAppPreferenceCommand(message:any):"STOP"|"START"|null {
  const type=String(message?.type||"");
  const raw=type==="text"?message.text?.body:
    type==="button"?message.button?.text:
    type==="interactive"?(message.interactive?.button_reply?.title||message.interactive?.list_reply?.title):"";
  const text=String(raw||"").trim().toUpperCase().replace(/[.!]+$/g,"");
  if(/^(STOP|STOP ALL|UNSUBSCRIBE|CANCEL|END|QUIT)$/.test(text))return "STOP";
  if(text==="START")return "START";
  return null;
}

function isHumanSupportRequest(message:any):boolean {
  const type=String(message?.type||"");
  const raw=type==="text"?message.text?.body:
    type==="button"?message.button?.text:
    type==="interactive"?(message.interactive?.button_reply?.title||message.interactive?.list_reply?.title):"";
  const text=String(raw||"").trim();
  return /(^|[^a-z])(speak|talk|chat)[ ]+(to|with)[ ]+(a[ ]+)?(human|person|agent|representative)([^a-z]|$)|(^|[^a-z])(human agent|live agent|real person|speak to someone|talk to someone|customer service agent)([^a-z]|$)/i.test(text);
}

async function applyHumanSupportHandoff(db:any,phone:string,providerId:string) {
  const {data:conversations,error:lookupError}=await db.from("support_conversations")
    .select("id,status,ai_paused").eq("channel","whatsapp").eq("customer_phone",phone)
    .order("last_message_at",{ascending:false}).limit(1);
  if(lookupError)throw lookupError;
  const conversation=conversations?.[0];
  if(!conversation)return;
  if(conversation.status==="closed")return;
  const {error:updateError}=await db.from("support_conversations")
    .update({status:"human",ai_paused:true}).eq("id",conversation.id);
  if(updateError)throw updateError;
  const {error:noteError}=await db.from("support_messages").insert({
    conversation_id:conversation.id,sender_type:"system",
    body:"Customer requested a human support agent. Automated replies are paused; an authorised agent must take over.",
    channel:"whatsapp",message_metadata:{event:"human_handoff_requested",provider_message_id:providerId}
  });
  if(noteError)throw noteError;
}

async function applyWhatsAppPreferenceCommand(db:any, phone:string, command:"STOP"|"START", providerId:string) {
  const now=new Date().toISOString();
  const optedOut=command==="STOP";
  const {error:preferenceError}=await db.from("whatsapp_contact_preferences").upsert({
    phone_e164:phone,opted_out:optedOut,
    opted_out_at:optedOut?now:null,opted_in_at:optedOut?null:now,
    last_command:command,source:"inbound_whatsapp"
  },{onConflict:"phone_e164"});
  if(preferenceError)throw preferenceError;
  const {data:conversations,error:lookupError}=await db.from("support_conversations")
    .select("id,status,ai_paused").eq("channel","whatsapp").eq("customer_phone",phone)
    .order("last_message_at",{ascending:false}).limit(1);
  if(lookupError)throw lookupError;
  const conversation=conversations?.[0];
  if(!conversation)return;
  if(optedOut) {
    const {error:updateError}=await db.from("support_conversations")
      .update({ai_paused:true}).eq("id",conversation.id);
    if(updateError)throw updateError;
  }
  const {error:noteError}=await db.from("support_messages").insert({
    conversation_id:conversation.id,sender_type:"system",
    body:optedOut?"Customer opted out of automated WhatsApp replies.":"Customer sent START to opt back in to WhatsApp messages. Automated replies remain paused until an agent or authorised workflow resumes them.",
    channel:"whatsapp",message_metadata:{event:"whatsapp_preference",command,provider_message_id:providerId}
  });
  if(noteError)throw noteError;
}

async function notifyCompanyAdmins(db:any, message:{id:string;from:string;name:string}) {
  const url=Deno.env.get("SUPABASE_URL")||"";
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  if(!url||!service)throw new Error("push_service_configuration_missing");
  const {data:admins,error}=await db.from("user_profiles").select("id")
    .in("role",["admin","company_admin"]).eq("account_status","active");
  if(error)throw new Error("company_admin_lookup_failed");
  let sent=0,failed=0;
  for(const admin of admins||[]) {
    const response=await fetch(url.replace(/\/$/,"")+"/functions/v1/push-notifications",{
      method:"POST",
      headers:{"Authorization":"Bearer "+service,"apikey":service,"Content-Type":"application/json"},
      body:JSON.stringify({
        action:"send",user_id:admin.id,
        title:"New WhatsApp message",
        body:"A new WhatsApp message was received from "+message.name+" ("+message.from+"). Open the Company Admin app to review.",
        url:"./?page=whatsapp-activity&message="+encodeURIComponent(message.id),
        tag:"whatsapp-message-"+message.id,
        category:"support",type:"whatsapp-message"
      })
    });
    if(response.ok)sent++;else{failed++;console.error("WhatsApp admin push failed",response.status);}
  }
  return {sent,failed};
}
function getMessagePreview(message:any) {
  const type=String(message?.type||"unknown");
  if(type==="text")return String(message.text?.body||"").slice(0,1000);
  if(type==="image")return String(message.image?.caption||"Image received").slice(0,1000);
  if(type==="video")return String(message.video?.caption||"Video received").slice(0,1000);
  if(type==="document")return String(message.document?.caption||("Document received"+(message.document?.filename?": "+message.document.filename:""))).slice(0,1000);
  if(type==="audio"||type==="voice")return "Voice message received";
  if(type==="sticker")return "Sticker received";
  if(type==="location")return "Location shared";
  if(type==="contacts")return "Contact card shared";
  if(type==="interactive")return "Interactive WhatsApp message received";
  if(type==="button")return String(message.button?.text||"Button response received").slice(0,1000);
  return (type==="unknown"?"WhatsApp message received":type+" message received").slice(0,1000);
}

Deno.serve(async(req:Request) => {
  const verifyToken = Deno.env.get("WHATSAPP_WEBHOOK_VERIFY_TOKEN") || "";
  if (req.method === "GET") {
    const u = new URL(req.url);
    if (u.searchParams.get("hub.mode") === "subscribe" && verifyToken && u.searchParams.get("hub.verify_token") === verifyToken) {
      return new Response(u.searchParams.get("hub.challenge") || "",{status:200,headers:{"Content-Type":"text/plain"}});
    }
    return new Response("forbidden",{status:403});
  }
  if (req.method !== "POST") return reply(405,{error:"method_not_allowed"});
  const contentType=req.headers.get("content-type")||"";
  if(contentType.includes("application/x-www-form-urlencoded")) {
    const rawForm=await req.text();const params=new URLSearchParams(rawForm);
    const callbackUrl=Deno.env.get("TWILIO_STATUS_CALLBACK_URL")||"";
    const authToken=Deno.env.get("TWILIO_AUTH_TOKEN")||"";
    const signature=req.headers.get("x-twilio-signature")||"";
    if(!callbackUrl||!authToken||!signature)return reply(503,{error:"twilio_receipt_verification_not_configured"});
    const actual=new URL(req.url),expectedUrl=new URL(callbackUrl);
    if(actual.origin+actual.pathname!==expectedUrl.origin+expectedUrl.pathname||!await verifyTwilioSignature(callbackUrl,params,signature,authToken))return reply(401,{error:"invalid_twilio_signature"});
    const sid=params.get("MessageSid")||"",state=params.get("MessageStatus")||"";
    const mapped=state==="delivered"?"delivered":state==="read"?"read":(["failed","undelivered"].includes(state)?"failed":(["queued","accepted","sending","sent"].includes(state)?"sent":null));
    if(!sid||!mapped)return reply(200,{success:true,ignored:true});
    const db=adminClient();const now=new Date().toISOString();
    const patch:any={status:mapped,updated_at:now};
    if(mapped==="delivered"||mapped==="read")patch.delivered_at=now;
    if(mapped==="read")patch.read_at=now;
    if(mapped==="failed"){patch.failed_at=now;patch.last_error=(params.get("ErrorMessage")||state).slice(0,500);}
    const {error}=await db.from("notification_logs").update(patch).eq("provider_message_id",sid);
    if(error)return reply(500,{error:"twilio_receipt_update_failed"});
    return reply(200,{success:true});
  }
  const secret = Deno.env.get("WHATSAPP_APP_SECRET") || "";
  if (!secret) return reply(503,{error:"webhook_secret_not_configured"});
  const raw = await req.text();
  if (!await verifySignature(raw,req.headers.get("x-hub-signature-256") || "",secret)) return reply(401,{error:"invalid_signature"});
  let body:any; try { body=JSON.parse(raw); } catch { return reply(400,{error:"invalid_json"}); }
  const db=adminClient();
  let updated=0, fallbacks=0, received=0, notified=0, notificationFailures=0;
  for (const entry of body.entry || []) for (const change of entry.changes || []) {
    const value=change.value||{};
    const contacts=new Map<string,string>((value.contacts||[]).map((contact:any)=>[
      String(contact.wa_id||""),String(contact.profile?.name||"WhatsApp customer").slice(0,120)
    ]));
    for(const message of value.messages||[]) {
      const providerId=String(message.id||"");
      const senderDigits=String(message.from||"").replace(/[^0-9]/g,"");
      if(!providerId||!senderDigits||senderDigits.length<8||senderDigits.length>15)continue;
      const senderPhone="+"+senderDigits;
      const senderName=contacts.get(senderDigits)||"WhatsApp customer";
      const messageType=String(message.type||"unknown").slice(0,40);
      const messageText=getMessagePreview(message);
      const epoch=Number(message.timestamp||0);
      const providerTimestamp=Number.isFinite(epoch)&&epoch>0?new Date(epoch*1000).toISOString():null;
      const {data:created,error:insertError}=await db.from("whatsapp_inbound_messages").upsert({
        provider_message_id:providerId,sender_phone:senderPhone,sender_name:senderName,
        message_type:messageType,message_text:messageText,provider_timestamp:providerTimestamp,
        metadata:{wa_id:senderDigits,context_message_id:message.context?.id||null}
      },{onConflict:"provider_message_id",ignoreDuplicates:true}).select("id");
      if(insertError){console.error("WhatsApp inbound message save failed",insertError.message);continue;}
      if(!created?.length)continue;
      received++;
      try {
        await mirrorWhatsAppSupportMessage(db,{
          provider_message_id:providerId,sender_phone:senderPhone,sender_name:senderName,
          message_type:messageType,message_text:messageText,provider_timestamp:providerTimestamp
        });
      } catch(error) {
        console.error("WhatsApp support conversation mirror failed",String(error).slice(0,180));
      }
      const preferenceCommand=getWhatsAppPreferenceCommand(message);
      if(preferenceCommand) {
        try {
          await applyWhatsAppPreferenceCommand(db,senderPhone,preferenceCommand,providerId);
        } catch(error) {
          console.error("WhatsApp preference update failed",String(error).slice(0,180));
        }
      } else if(isHumanSupportRequest(message)) {
        try {
          await applyHumanSupportHandoff(db,senderPhone,providerId);
        } catch(error) {
          console.error("WhatsApp human handoff update failed",String(error).slice(0,180));
        }
      }
      try {
        const result=await notifyCompanyAdmins(db,{id:providerId,from:senderPhone,name:senderName});
        notified+=result.sent;notificationFailures+=result.failed;
      } catch(error) {
        notificationFailures++;
        console.error("WhatsApp admin notification failed",String(error).slice(0,180));
      }
    }
  }
  for (const entry of body.entry || []) for (const change of entry.changes || []) for (const status of change.value?.statuses || []) {
    const providerId=String(status.id || "");
    if (!providerId) continue;
    const state=String(status.status || "");
    const mapped=state==="delivered"?"delivered":state==="read"?"read":state==="failed"?"failed":state==="sent"?"sent":null;
    if (!mapped) continue;
    const now=new Date().toISOString();
    // Meta delivery receipts can belong to a support-agent reply as well as a
    // queued transactional notification. Keep the support inbox delivery state
    // current without allowing delayed receipts to downgrade a read/delivered row.
    const supportPatch:any={delivery_status:mapped};
    if(mapped==="delivered" || mapped==="read") supportPatch.delivered_at=now;
    if(mapped==="read") supportPatch.read_at=now;
    if(mapped==="failed") supportPatch.message_metadata={provider:"meta_whatsapp_cloud_api",delivery_error:JSON.stringify(status.errors || []).slice(0,500)};
    let supportUpdate=db.from("support_messages").update(supportPatch).eq("provider_message_id",providerId);
    if(mapped==="sent") supportUpdate=supportUpdate.eq("delivery_status","queued");
    else if(mapped==="delivered") supportUpdate=supportUpdate.neq("delivery_status","read");
    else if(mapped==="failed") supportUpdate=supportUpdate.not("delivery_status","in","(delivered,read)");
    const {error:supportReceiptError}=await supportUpdate;
    if(supportReceiptError) console.error("WhatsApp support delivery receipt update failed",String(supportReceiptError.message||"").slice(0,160));
    const {data:row}=await db.from("notification_logs").select("*").eq("provider_message_id",providerId).maybeSingle();
    if (!row) continue;
    const patch:any={status:mapped,updated_at:now};
    if(mapped==="delivered" || mapped==="read") patch.delivered_at=row.delivered_at || now;
    if(mapped==="read") patch.read_at=now;
    if(mapped==="failed") { patch.failed_at=now; patch.last_error=JSON.stringify(status.errors || []).slice(0,500); }
    await db.from("notification_logs").update(patch).eq("id",row.id);
    updated++;
    if(mapped==="failed" && row.channel==="whatsapp" && !row.fallback_triggered) {
      await fallbackToSms(db,{...row,status:"failed"},patch.last_error || "whatsapp_delivery_failed");
      fallbacks++;
    }
  }
  return reply(200,{success:true,received,notified,notificationFailures,updated,fallbacks});
});
