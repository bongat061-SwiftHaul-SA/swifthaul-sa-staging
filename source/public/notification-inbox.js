(()=>{"use strict";
const app=document.body?.dataset.app;
if(!["customer","driver","company"].includes(app))return;
const appId=app==="driver"?"za.co.swifthaul.driver":app==="company"?"za.co.swifthaul.company":"za.co.swifthaul.customer";
const header=document.querySelector(`body[data-app="${app}"] #workspace .topbar .account`);
if(!header)return;
const style=document.createElement("style");
style.textContent=`
.sh-notice{position:relative;display:inline-flex;align-items:center}
.sh-notice-trigger{position:relative;display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border:1px solid #46515e;border-radius:12px;background:#151c25;color:#f4f6f8;font-size:20px;cursor:pointer}
.sh-notice-badge{position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;padding:0 4px;border-radius:20px;background:#e5ebf2;color:#10151b;font-size:10px;font-weight:900;line-height:18px;text-align:center}
.sh-notice-panel{position:absolute;z-index:1000;top:calc(100% + 10px);right:0;width:min(390px,calc(100vw - 28px));max-height:min(70vh,560px);overflow:auto;padding:14px;border:1px solid #3c4653;border-radius:16px;background:#101720;color:#f4f6f8;box-shadow:0 18px 55px #0009}
.sh-notice-panel[hidden]{display:none}.sh-notice-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.sh-notice-head h2{font-size:16px;margin:0}.sh-notice-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.sh-notice-actions button,.sh-notice-item a{border:1px solid #526070;border-radius:9px;background:#1b2632;color:#f4f6f8;padding:8px 10px;font-weight:700;text-decoration:none;font-size:12px}.sh-notice-list{display:grid;gap:8px}.sh-notice-item{padding:11px;border:1px solid #35404d;border-radius:12px;background:#151e28}.sh-notice-item.is-unread{border-color:#8b9daf;background:#1b2734}.sh-notice-item strong{display:block;font-size:13px}.sh-notice-item p{margin:5px 0;color:#bdc7d2;font-size:12px;line-height:1.45;overflow-wrap:anywhere}.sh-notice-item time{display:block;margin:7px 0;color:#929eac;font-size:10px}.sh-notice-item a{display:inline-block;margin-top:5px}.sh-notice-status{font-size:12px;color:#b8c2ce;min-height:18px}
@media(max-width:560px){.sh-notice-trigger{width:36px;height:36px}.sh-notice-panel{position:fixed;top:72px;right:12px;left:12px;width:auto;max-height:calc(100dvh - 90px)}}
`;
document.head.append(style);
const wrap=document.createElement("div");wrap.className="sh-notice";
const trigger=document.createElement("button");trigger.type="button";trigger.className="sh-notice-trigger";trigger.setAttribute("aria-label","Open notifications");trigger.setAttribute("aria-expanded","false");trigger.innerHTML='<span aria-hidden="true">♢</span>';
const badge=document.createElement("span");badge.className="sh-notice-badge";badge.hidden=true;trigger.append(badge);
const panel=document.createElement("section");panel.className="sh-notice-panel";panel.hidden=true;panel.setAttribute("aria-label",app==="company"?"Company Admin notifications":"Customer notifications");
const head=document.createElement("div");head.className="sh-notice-head";const title=document.createElement("h2");title.textContent="Notifications";const close=document.createElement("button");close.type="button";close.textContent="×";close.setAttribute("aria-label","Close notifications");close.className="sh-notice-actions";head.append(title,close);
const actions=document.createElement("div");actions.className="sh-notice-actions";
const refresh=document.createElement("button");refresh.type="button";refresh.textContent="Refresh";
const allRead=document.createElement("button");allRead.type="button";allRead.textContent="Mark all read";
const filter=document.createElement("select");filter.setAttribute("aria-label","Filter notifications");filter.innerHTML='<option value="all">All categories</option><option value="booking">Bookings</option><option value="delivery">Delivery</option><option value="payment">Payment</option><option value="account">Account</option><option value="marketing">Marketing</option><option value="system">System</option>';
actions.append(filter,refresh,allRead);
const status=document.createElement("p");status.className="sh-notice-status";status.setAttribute("role","status");status.setAttribute("aria-live","polite");
const list=document.createElement("div");list.className="sh-notice-list";
panel.append(head,actions,status,list);wrap.append(trigger,panel);header.prepend(wrap);
let rows=[],busy=false,unreadTotal=0,accountActive=false;
const sb=()=>window.swiftHaulSupabase;
function paintBadge(){badge.hidden=!unreadTotal;badge.textContent=unreadTotal>99?"99+":String(unreadTotal);trigger.setAttribute("aria-label",unreadTotal?unreadTotal+" unread notifications":"Open notifications");}
async function refreshUnreadCount(){const client=sb();if(!client)throw Error("Notification service is unavailable.");const {count,error}=await client.from("user_notifications").select("id",{count:"exact",head:true}).eq("app_id",appId).eq("is_read",false);if(error)throw error;unreadTotal=count||0;paintBadge();}
function safeLink(raw){
 try{const u=new URL(String(raw||""),location.origin);if(u.origin!==location.origin)return null;
 const p=u.pathname.replace(/\/$/,"");
 const base=app==="driver"?"/driver":app==="company"?"/company":"/customer";
 const allowed=[location.pathname.replace(/\/$/,""),base,base+"/index.html",base+".html"];
 if(!allowed.includes(p))return null;
 const page=u.searchParams.get("page");
 const pages=app==="driver"?["home","deliveries","history","earnings","payouts","cash","account","inbox"]:app==="company"?["overview","dispatch","drivers","customers","refunds","payouts","cash-reconciliation","offers","finance","paystack","insurance","insurance-claims","deletions","notifications","delivery-messages","dash-rewards","legal-register","marketing-consent","marketing-centre","human-support","reports","account"]:["book","home","activity","wallet","account","inbox"];
 if(page&&!pages.includes(page))return null;
 return u.pathname+u.search+u.hash;
 }catch{return null;}
}
function paint(){
 list.replaceChildren();
 const visible=rows.filter(r=>filter.value==="all"||String(r.category).toLowerCase()===filter.value);
 if(!visible.length){status.textContent=rows.length?"No notifications in this category.":"You’re all caught up. New delivery, payment and account updates will appear here.";return;}
 for(const row of visible){
  const card=document.createElement("article");card.className="sh-notice-item"+(row.is_read?"":" is-unread");
  const h=document.createElement("strong");h.textContent=row.title||"SwiftHaul update";
  const msg=document.createElement("p");msg.textContent=row.message||"";
  const time=document.createElement("time");time.dateTime=row.created_at||"";time.textContent=row.created_at?new Date(row.created_at).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg"}):"";
  card.append(h,msg,time);
  const href=safeLink(row.deep_link);
  if(href){const a=document.createElement("a");a.href=href;a.textContent="Open update";a.addEventListener("click",async()=>{if(!row.is_read)await markRead(row.id);});card.append(a);}
  if(!row.is_read){const b=document.createElement("button");b.type="button";b.className="sh-notice-actions";b.textContent="Mark read";b.addEventListener("click",()=>markRead(row.id));card.append(b);}
  list.append(card);
 }
 status.textContent=visible.length+" notification"+(visible.length===1?"":"s")+" · "+unreadTotal+" unread";
}
async function load(){
 if(busy)return;busy=true;refresh.disabled=true;status.textContent="Loading notifications…";
 try{const client=sb();if(!client||document.body.dataset.guestPreview==="true")throw Error("Sign in to view your notifications.");
 const [notificationResult,countResult]=await Promise.all([
  client.from("user_notifications").select("id,app_id,category,title,message,deep_link,is_read,created_at").eq("app_id",appId).order("created_at",{ascending:false}).limit(60),
  client.from("user_notifications").select("id",{count:"exact",head:true}).eq("app_id",appId).eq("is_read",false)
 ]);
 if(notificationResult.error)throw notificationResult.error;if(countResult.error)throw countResult.error;
 rows=notificationResult.data||[];unreadTotal=countResult.count||0;paintBadge();paint();
 }catch(e){status.textContent=e.message||"Notifications could not be loaded.";unreadTotal=0;paintBadge();}
 finally{busy=false;refresh.disabled=false;}
}
async function markRead(id){try{const client=sb();const {error}=await client.from("user_notifications").update({is_read:true,read_at:new Date().toISOString()}).eq("id",id).eq("app_id",appId).eq("is_read",false);if(error)throw error;rows=rows.map(r=>r.id===id?{...r,is_read:true}:r);await refreshUnreadCount();paint();}catch(e){status.textContent=e.message||"Could not update notification.";}}
trigger.addEventListener("click",()=>{const open=panel.hidden;panel.hidden=!open;trigger.setAttribute("aria-expanded",String(open));if(open)void load();});
close.addEventListener("click",()=>{panel.hidden=true;trigger.setAttribute("aria-expanded","false");});
refresh.addEventListener("click",load);filter.addEventListener("change",paint);
allRead.addEventListener("click",async()=>{try{const {error}=await sb().from("user_notifications").update({is_read:true,read_at:new Date().toISOString()}).eq("app_id",appId).eq("is_read",false);if(error)throw error;rows=rows.map(r=>({...r,is_read:true}));unreadTotal=0;paintBadge();paint();}catch(e){status.textContent=e.message||"Could not mark notifications read.";}}); 
document.addEventListener("account-ready",()=>{accountActive=true;void load();});
document.addEventListener("account-cleared",()=>{accountActive=false;rows=[];unreadTotal=0;paintBadge();list.replaceChildren();status.textContent="Sign in to view your notifications.";});
const refreshWhenActive=()=>{if(accountActive&&!document.hidden&&sb()&&document.body.dataset.guestPreview!=="true")void load();};
document.addEventListener("visibilitychange",refreshWhenActive);
window.addEventListener("focus",refreshWhenActive);
window.setInterval(refreshWhenActive,60000);
if(window.swiftHaulSupabase)void load();
})();