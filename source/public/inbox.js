(() => {
 const app=document.body.dataset.app;
 if(!["customer","driver"].includes(app))return;
 const panel=document.getElementById(app+"-inbox-panel");
 const target=panel?.querySelector("[data-inbox-content]");
 if(!panel||!target)return;
 const style=document.createElement("style");
 style.textContent=`
 .sh-inbox-toolbar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:12px 0}
 .sh-inbox-refresh,.sh-inbox-open{border:1px solid #64707d;background:#202832;color:#f4f6f8;border-radius:9px;padding:9px 12px;font-weight:700}
 .sh-inbox-list{display:grid;gap:10px}
 .sh-inbox-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px;border:1px solid #39434f;border-radius:12px;background:#151c23}
 .sh-inbox-copy{min-width:0}.sh-inbox-copy strong{display:block;overflow-wrap:anywhere}.sh-inbox-copy p{margin:5px 0;color:#aeb8c2;font-size:12px;overflow-wrap:anywhere}
 .sh-inbox-count{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;border-radius:20px;background:#dfe5eb;color:#111820;font-size:11px;font-weight:800;margin-left:6px}
 @media(max-width:560px){.sh-inbox-item{align-items:flex-start;flex-direction:column}.sh-inbox-open{width:100%}}
 `;
 document.head.append(style);
 const toolbar=document.createElement("div");toolbar.className="sh-inbox-toolbar";
 const note=document.createElement("p");note.className="subtle";note.textContent="Messages stay attached to their booking and are visible only to the customer and assigned driver.";
 const refresh=document.createElement("button");refresh.type="button";refresh.className="sh-inbox-refresh";refresh.textContent="Refresh inbox";
 const list=document.createElement("div");list.className="sh-inbox-list";
 const status=document.createElement("p");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 toolbar.append(note,refresh);target.replaceChildren(toolbar,list,status);
 let loading=false;
 const client=()=>window.swiftHaulSupabase;
 async function load(){
  if(loading)return;loading=true;refresh.disabled=true;status.textContent="Loading your delivery messages…";
  try{
   const sb=client();if(!sb||document.body.dataset.guestPreview==="true")throw new Error("Sign in to view your private delivery inbox.");
   const {data,error}=await sb.functions.invoke("order-chat",{body:{action:"inbox"}});
   if(error||data?.error)throw new Error(data?.error||error?.message||"Inbox unavailable.");
   list.replaceChildren();
   const rows=data.conversations||[];
   if(!rows.length){status.textContent="No delivery conversations yet. A private chat will appear here when a booking is assigned.";return;}
   for(const row of rows){
    const item=document.createElement("article");item.className="sh-inbox-item";
    const copy=document.createElement("div");copy.className="sh-inbox-copy";
    const title=document.createElement("strong");title.textContent=row.waybill+" · "+(row.status||"Booking").replaceAll("_"," ");
    if(row.unread_count){const count=document.createElement("span");count.className="sh-inbox-count";count.textContent=String(row.unread_count);count.setAttribute("aria-label",row.unread_count+" unread messages");title.append(count);}
    const summary=document.createElement("p");summary.textContent=(row.pickup||"Pickup")+" → "+(row.dropoff||"Drop-off");
    const last=document.createElement("p");last.textContent=row.latest_message?((row.latest_sender_role||"Message")+" · "+row.latest_message):"No messages yet";
    const time=document.createElement("p");time.textContent=row.latest_message_at?new Date(row.latest_message_at).toLocaleString():"Conversation available";
    copy.append(title,summary,last,time);
    const open=document.createElement("button");open.type="button";open.className="sh-inbox-open";open.textContent="Open delivery chat";
    open.addEventListener("click",()=>{
     if(typeof window.openSwiftHaulChat!=="function"){status.textContent="Delivery chat is not available in this app version.";return;}
     window.openSwiftHaulChat({orderId:row.waybill,trackingCode:row.tracking_code,role:app});
    });
    item.append(copy,open);list.append(item);
   }
   status.textContent=rows.length+" delivery conversation"+(rows.length===1?"":"s")+". Unread counts refresh when you reopen the inbox.";
  }catch(error){status.textContent=error.message||"Unable to load inbox.";}
  finally{loading=false;refresh.disabled=false;}
 }
 refresh.addEventListener("click",load);
 document.addEventListener("account-ready",load);
 document.addEventListener("swifthaul:page-change",event=>{if(event.detail?.page==="inbox")void load();});
 document.addEventListener("account-cleared",()=>{list.replaceChildren();status.textContent="Sign in to view your private delivery inbox.";});
 if(new URLSearchParams(location.search).get("page")==="inbox")void load();
})();