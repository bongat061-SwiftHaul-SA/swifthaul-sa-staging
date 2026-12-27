(() => {
  const root=document.querySelector('body[data-app="company"] #workspace .page');
  if(!root)return;
  const signupPanel=document.createElement('section');
  signupPanel.id='signup-notifications';signupPanel.className='panel';signupPanel.hidden=true;
  signupPanel.innerHTML='<h2>New sign-up activity</h2><p class="subtle">Customer registrations and driver applications appear here even when outgoing email is unavailable.</p><div class="notification-toolbar"><button type="button" id="signup-notification-refresh">Refresh sign-ups</button></div><p id="signup-notification-status" role="status" aria-live="polite">Sign in as a Company Admin to view sign-up activity.</p><div id="signup-notification-list" class="notification-list"></div>';
  root.append(signupPanel);
  const signupStatus=signupPanel.querySelector('#signup-notification-status');
  const signupList=signupPanel.querySelector('#signup-notification-list');
  let signupActive=false,signupRequest=0;
  async function loadSignups(){
    if(!signupActive)return;
    const seq=++signupRequest;signupStatus.textContent='Loading recent sign-ups…';
    try{
      const supabase=client();if(!supabase)throw new Error('Secure administrator connection is unavailable.');
      const {data,error}=await supabase.functions.invoke('signup-notifications-admin',{method:'GET'});
      if(error)throw new Error(data?.error||error.message||'Sign-up notifications could not be loaded.');
      if(data?.error)throw new Error(data.error);
      if(seq!==signupRequest)return;
      signupList.replaceChildren();
      const rows=data?.notifications||[];
      if(!rows.length){signupStatus.textContent='No customer sign-ups or driver application notifications have been recorded yet.';return;}
      rows.forEach(row=>{
        const card=document.createElement('article');card.className='notification-row';
        const heading=document.createElement('div');heading.className='notification-row-heading';
        const title=document.createElement('strong');title.textContent=row.label||'New sign-up';
        const badge=document.createElement('span');badge.className='notification-status';badge.textContent=row.type==='driver_application'?'Driver':'Customer';
        heading.append(title,badge);
        const detail=document.createElement('p');detail.textContent=[row.user_name,row.account_status,'Registered '+new Date(row.created_at).toLocaleString()].join(' · ');
        const delivery=document.createElement('p');delivery.className='notification-fallback';
        delivery.textContent='Email confirmation: '+(row.email_confirmed?'confirmed':'pending')+' · Welcome/admin email delivery: not tracked in this activity feed'+(row.whatsapp_sent===null?'':' · WhatsApp: '+(row.whatsapp_sent?'sent':'not sent'));
        card.append(heading,detail,delivery);signupList.append(card);
      });
      signupStatus.textContent=rows.length+' recent sign-up event(s). Refresh to check for new activity.';
    }catch(error){if(seq===signupRequest)signupStatus.textContent=error.message;}
  }
  signupPanel.querySelector('#signup-notification-refresh').addEventListener('click',loadSignups);
  const signupDisclosure=document.createElement('details');
  signupDisclosure.className='activity-disclosure';
  const signupSummary=document.createElement('summary');
  signupSummary.textContent='View recent registrations';
  const signupBody=document.createElement('div');
  const signupHeading=signupPanel.querySelector('h2');
  [...signupPanel.children].filter(child=>child!==signupHeading).forEach(child=>signupBody.append(child));
  signupPanel.append(signupDisclosure);
  signupDisclosure.append(signupSummary,signupBody);
  const whatsappPanel=document.createElement('section');
  whatsappPanel.id='whatsapp-inbound-activity';whatsappPanel.className='panel';whatsappPanel.hidden=true;
  whatsappPanel.innerHTML='<h2>WhatsApp inbox</h2><p class="subtle">Incoming WhatsApp messages received by SwiftHaul. This is separate from outbound WhatsApp/SMS delivery receipts in Notification audit.</p><div class="notification-toolbar"><button type="button" id="whatsapp-inbound-refresh">Refresh WhatsApp messages</button></div><p id="whatsapp-inbound-status" role="status" aria-live="polite">Sign in as a Company Admin to view inbound WhatsApp messages.</p><div id="whatsapp-inbound-list" class="notification-list"></div>';
  root.append(whatsappPanel);
  const whatsappStatus=whatsappPanel.querySelector('#whatsapp-inbound-status');
  const whatsappList=whatsappPanel.querySelector('#whatsapp-inbound-list');
  let whatsappActive=false,whatsappRequest=0;
  async function loadWhatsAppInbound(){
    if(!whatsappActive)return;
    const seq=++whatsappRequest;whatsappStatus.textContent='Loading recent WhatsApp messages…';
    try{
      const supabase=client();if(!supabase)throw new Error('Secure administrator connection is unavailable.');
      const {data,error}=await supabase.functions.invoke('whatsapp-inbox-admin',{body:{}});
      if(error)throw new Error(data?.error||error.message||'WhatsApp inbox could not be loaded.');
      if(data?.error)throw new Error(data.error);
      if(seq!==whatsappRequest)return;
      whatsappList.replaceChildren();
      const rows=data?.messages||[];
      if(!rows.length){whatsappStatus.textContent='No inbound WhatsApp messages have been recorded yet.';return;}
      rows.forEach(row=>{
        const card=document.createElement('article');card.className='notification-row';
        const heading=document.createElement('div');heading.className='notification-row-heading';
        const title=document.createElement('strong');title.textContent=row.sender_name||'WhatsApp sender';
        const badge=document.createElement('span');badge.className='notification-status';badge.textContent=String(row.message_type||'message').toUpperCase();
        heading.append(title,badge);
        const sender=document.createElement('p');sender.textContent=row.sender_phone||'Sender number unavailable';
        const message=document.createElement('p');message.className='notification-message-body';message.textContent=row.message_text||'No text preview available.';
        const when=document.createElement('p');when.className='subtle';when.textContent='Received '+new Date(row.provider_timestamp||row.received_at).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'});
        card.append(heading,sender,message,when);whatsappList.append(card);
      });
      whatsappStatus.textContent=rows.length+' recent inbound WhatsApp message(s).';
    }catch(error){if(seq===whatsappRequest)whatsappStatus.textContent=error.message;}
  }
  whatsappPanel.querySelector('#whatsapp-inbound-refresh').addEventListener('click',loadWhatsAppInbound);
  const whatsappDisclosure=document.createElement('details');
  whatsappDisclosure.className='activity-disclosure';
  const whatsappSummary=document.createElement('summary');
  whatsappSummary.textContent='Open WhatsApp inbox';
  const whatsappBody=document.createElement('div');
  const whatsappHeading=whatsappPanel.querySelector('h2');
  [...whatsappPanel.children].filter(child=>child!==whatsappHeading).forEach(child=>whatsappBody.append(child));
  whatsappPanel.append(whatsappDisclosure);
  whatsappDisclosure.append(whatsappSummary,whatsappBody);
  const panel=document.createElement('section');
  panel.id='notification-audit';panel.className='panel';panel.hidden=true;
  panel.innerHTML='<h2>Notification audit</h2><p class="subtle">Review WhatsApp and SMS lifecycle messages, delivery receipts, and automatic fallback attempts.</p><div class="notification-toolbar"><label for="notification-filter">Status</label><select id="notification-filter"><option value="">All messages</option><option value="queued">Queued</option><option value="sent">Sent</option><option value="delivered">Delivered</option><option value="read">Read</option><option value="failed">Failed</option></select><button type="button" id="notification-refresh">Refresh audit</button><button type="button" id="notification-process-queued">Process queued alerts</button></div><p id="notification-status" role="status" aria-live="polite">Sign in as a Company Admin to view notification records.</p><div id="notification-list" class="notification-list"></div>';
  root.append(panel);
  // Keep the most actionable delivery receipt view first on the Alerts page.
  signupPanel.before(panel);
  panel.after(whatsappPanel);
  const status=panel.querySelector('#notification-status'),list=panel.querySelector('#notification-list'),filter=panel.querySelector('#notification-filter');
  let active=false,request=0,broadcastActive=false,messagesActive=false,messageRequest=0,currentConversation=null;
  const client=()=>window.swiftHaulSupabase;
  async function invoke(body){
    const supabase=client();if(!supabase)throw new Error('Secure administrator connection is unavailable.');
    const {data,error}=await supabase.functions.invoke('notification-dispatch',{body});
    if(error)throw new Error(data?.error||error.message||'Notification service request failed.');
    if(data?.error)throw new Error(data.error);
    return data||{};
  }
  async function load(){
    if(!active)return;
    const seq=++request;status.textContent='Loading notification audit…';
    try{
      const data=await invoke({action:'list',status:filter.value});if(seq!==request)return;
      list.replaceChildren();
      const rows=data.notifications||[];
      if(!rows.length){status.textContent='No notification records match this filter.';return;}
      rows.forEach(render);status.textContent=rows.length+' recent notification record(s).';
    }catch(error){if(seq===request)status.textContent=error.message;}
  }
  function render(row){
    const card=document.createElement('article');card.className='notification-row';
    const heading=document.createElement('div');heading.className='notification-row-heading';
    const title=document.createElement('strong');title.textContent=row.event_type.replaceAll('_',' ');
    const badge=document.createElement('span');badge.className='notification-status status-'+row.status;badge.textContent=row.status;
    heading.append(title,badge);
    const detail=document.createElement('p');detail.textContent=[row.recipient_type,row.recipient_phone,row.channel.toUpperCase(),row.provider||'provider pending',new Date(row.created_at).toLocaleString('en-ZA')].join(' · ');
    const receipt=document.createElement('p');receipt.className='notification-receipt';
    const stamp=value=>value?new Date(value).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'}):'Pending';
    receipt.textContent='Provider ID: '+(row.provider_message_id||'Not assigned')+' · Sent: '+stamp(row.sent_at)+' · Delivered: '+stamp(row.delivered_at)+' · Read: '+stamp(row.read_at)+' · Failed: '+stamp(row.failed_at);
    const fallback=document.createElement('p');fallback.className='notification-fallback';fallback.textContent=row.fallback_triggered?'SMS fallback triggered':'WhatsApp primary channel';
    const error=document.createElement('p');error.className='subtle';error.textContent=row.last_error||'';
    card.append(heading,detail,receipt,fallback,error);
    if(row.status==='failed'){
      const retry=document.createElement('button');retry.type='button';retry.textContent='Resend message';retry.addEventListener('click',async()=>{
        retry.disabled=true;retry.textContent='Resending…';
        try{await invoke({action:'retry',id:row.id});await load();}
        catch(e){status.textContent=e.message;retry.disabled=false;retry.textContent='Resend message';}
      });card.append(retry);
    }
    list.append(card);
  }
  panel.querySelector('#notification-refresh').addEventListener('click',load);
  panel.querySelector('#notification-process-queued').addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;button.textContent='Processing…';try{const result=await invoke({action:'process_queue'});status.textContent=(result.processed||0)+' queued alert(s) processed.';await load();}catch(error){status.textContent=error.message;}finally{button.disabled=false;button.textContent='Process queued alerts';}});
  filter.addEventListener('change',load);
  document.addEventListener('account-ready',event=>{active=event.detail?.role==='admin'||event.detail?.role==='company_admin';signupActive=active;broadcastActive=active;messagesActive=active;whatsappActive=active;if(active){load();loadSignups();loadMessages();loadWhatsAppInbound();}else{status.textContent='Only Company Admin accounts can view notification audit records.';signupStatus.textContent='Only Company Admin accounts can view sign-up activity.';messageStatus.textContent='Only Company Admin accounts can view delivery messages.';}});
  document.addEventListener('account-cleared',()=>{active=false;signupActive=false;broadcastActive=false;messagesActive=false;whatsappActive=false;whatsappRequest++;messageRequest++;currentConversation=null;thread.hidden=true;messageList.replaceChildren();request++;signupRequest++;list.replaceChildren();signupList.replaceChildren();whatsappList.replaceChildren();status.textContent='';signupStatus.textContent='';whatsappStatus.textContent='';messageStatus.textContent='';});
  const broadcastPanel=document.createElement('section');
  broadcastPanel.id='notification-broadcast';broadcastPanel.className='panel';broadcastPanel.hidden=true;
  broadcastPanel.innerHTML='<h2>In-app announcement</h2><p class="subtle">Send an operational announcement to active Customer accounts, Driver accounts or both. This creates inbox notifications only; it does not send email, WhatsApp or SMS.</p><div class="notification-toolbar"><label for="broadcast-audience">Audience<select id="broadcast-audience"><option value="customers">Active customers</option><option value="drivers">Active drivers</option><option value="all">All active customers and drivers</option></select></label><label for="broadcast-title">Title<input id="broadcast-title" type="text" maxlength="80" autocomplete="off" placeholder="Announcement title"></label></div><label for="broadcast-message">Message<textarea id="broadcast-message" maxlength="1000" rows="4" placeholder="Write a clear operational update for app users."></textarea></label><div class="notification-toolbar"><button type="button" id="broadcast-send">Send in-app announcement</button></div><p id="broadcast-status" role="status" aria-live="polite">Sign in as a Company Admin to send an announcement.</p>';
  root.append(broadcastPanel);
  const broadcastStatus=broadcastPanel.querySelector('#broadcast-status');
  const broadcastButton=broadcastPanel.querySelector('#broadcast-send');
  broadcastButton.addEventListener('click',async()=>{
    if(!broadcastActive)return;
    const audience=broadcastPanel.querySelector('#broadcast-audience').value;
    const title=broadcastPanel.querySelector('#broadcast-title').value.trim();
    const message=broadcastPanel.querySelector('#broadcast-message').value.trim();
    if(title.length<3||message.length<3){broadcastStatus.textContent='Enter a title and message (at least 3 characters each).';return;}
    const audienceLabel={customers:'active customers',drivers:'active drivers',all:'all active customers and drivers'}[audience];
    if(!window.confirm('Send this in-app announcement to '+audienceLabel+'? No email, WhatsApp or SMS will be sent.'))return;
    broadcastButton.disabled=true;broadcastButton.textContent='Sending…';broadcastStatus.textContent='Creating secure in-app notifications…';
    try{
      const result=await invoke({action:'broadcast',audience,title,message});
      broadcastStatus.textContent=(result.recipient_count||0)+' in-app notification(s) created for '+audienceLabel+'.';
      if(result.recipient_count){broadcastPanel.querySelector('#broadcast-title').value='';broadcastPanel.querySelector('#broadcast-message').value='';}
    }catch(error){broadcastStatus.textContent=error.message||'Announcement could not be sent.';}
    finally{broadcastButton.disabled=false;broadcastButton.textContent='Send in-app announcement';}
  });
  const messagesPanel=document.createElement('section');
  messagesPanel.id='admin-delivery-messages';messagesPanel.className='panel';messagesPanel.hidden=true;
  messagesPanel.innerHTML='<h2>Delivery messages</h2><p class="subtle">Review private delivery conversations and reply as Company Admin. Messages remain attached to the delivery and are visible to the customer and assigned driver. This inbox does not send WhatsApp, SMS or email.</p><div class="notification-toolbar"><button type="button" id="admin-message-refresh">Refresh conversations</button></div><p id="admin-message-status" role="status" aria-live="polite">Sign in as a Company Admin to review delivery messages.</p><div id="admin-message-list" class="notification-list"></div><section id="admin-message-thread" class="admin-message-thread" hidden><div class="notification-toolbar"><strong id="admin-message-thread-title">Delivery conversation</strong><button type="button" id="admin-message-thread-close">Back to conversations</button></div><div id="admin-message-history" class="admin-message-history" aria-live="polite"></div><form id="admin-message-compose" class="admin-message-compose"><label for="admin-message-text">Reply to customer / driver<textarea id="admin-message-text" maxlength="2000" rows="3" required placeholder="Write a delivery-related reply…"></textarea></label><button type="submit">Send in-app reply</button><p id="admin-message-reply-status" role="status" aria-live="polite"></p></form></section>';
  root.append(messagesPanel);
  const messageStatus=messagesPanel.querySelector('#admin-message-status'),messageList=messagesPanel.querySelector('#admin-message-list');
  const thread=messagesPanel.querySelector('#admin-message-thread'),history=messagesPanel.querySelector('#admin-message-history');
  const threadTitle=messagesPanel.querySelector('#admin-message-thread-title'),replyForm=messagesPanel.querySelector('#admin-message-compose');
  const replyInput=messagesPanel.querySelector('#admin-message-text'),replyStatus=messagesPanel.querySelector('#admin-message-reply-status');
  async function messageApi(body){
    const sb=client();if(!sb)throw new Error('Secure administrator connection is unavailable.');
    const {data,error}=await sb.functions.invoke('order-chat',{body});
    if(error||data?.error)throw new Error(data?.error||error?.message||'Delivery messages are unavailable.');
    return data||{};
  }
  async function loadMessages(){
    if(!messagesActive)return;
    const seq=++messageRequest;messageStatus.textContent='Loading delivery conversations…';
    try{
      const data=await messageApi({action:'admin_inbox'});if(seq!==messageRequest)return;
      messageList.replaceChildren();
      if(data.message_scan_truncated||data.conversation_list_truncated){
        const limitNotice=document.createElement('p');limitNotice.className='subtle';
        limitNotice.textContent='Showing the latest 100 conversations from up to 2,000 recent messages. Older conversations or messages may not appear; this view is capped.';
        messageList.append(limitNotice);
      }
      const rows=data.conversations||[];
      if(!rows.length){messageStatus.textContent='No delivery conversations have messages yet.';return;}
      rows.forEach(row=>{
        const card=document.createElement('article');card.className='notification-row';
        const heading=document.createElement('div');heading.className='notification-row-heading';
        const title=document.createElement('strong');title.textContent=row.waybill+' · '+(row.status||'delivery').replaceAll('_',' ');
        const badge=document.createElement('span');badge.className='notification-status';badge.textContent=(row.unread_count||0)+' unread';
        heading.append(title,badge);
        const detail=document.createElement('p');detail.textContent=[row.pickup||'Pickup',row.dropoff||'Drop-off'].join(' → ');
        const latest=document.createElement('p');latest.textContent=(row.latest_sender_role||'Message')+' · '+(row.latest_message||'Attachment');
        const when=document.createElement('p');when.className='subtle';when.textContent=new Date(row.latest_message_at).toLocaleString('en-ZA')+' · '+row.message_count+' message(s)';
        const open=document.createElement('button');open.type='button';open.textContent='Open conversation';open.addEventListener('click',()=>void openAdminConversation(row));
        card.append(heading,detail,latest,when,open);messageList.append(card);
      });
      messageStatus.textContent=rows.length+' delivery conversation(s) shown (maximum 100).';
    }catch(error){if(seq===messageRequest)messageStatus.textContent=error.message;}
  }
  async function openAdminConversation(row){
    currentConversation=row;thread.hidden=false;messageList.hidden=true;messageStatus.hidden=true;
    threadTitle.textContent=row.waybill+' · '+(row.pickup||'Pickup')+' → '+(row.dropoff||'Drop-off');
    history.replaceChildren();replyInput.value='';replyStatus.textContent='Loading message history…';
    try{await refreshAdminThread();await loadMessages();}catch(error){replyStatus.textContent=error.message;}
  }
  async function refreshAdminThread(){
    if(!currentConversation)return;
    const data=await messageApi({action:'list',order_id:currentConversation.waybill,tracking_code:currentConversation.tracking_code});
    history.replaceChildren();
    for(const message of data.messages||[]){
      const item=document.createElement('article');item.className='admin-message-item'+(message.sender_role==='admin'?' is-admin':'');
      const who=document.createElement('strong');who.textContent=message.sender_role==='admin'?'Company Admin':message.sender_role==='driver'?'Driver':message.sender_role==='customer'?'Customer':'Recipient';
      const when=document.createElement('small');when.textContent=new Date(message.created_at).toLocaleString('en-ZA');
      const body=document.createElement('p');body.textContent=message.message_text||'Attachment';
      item.append(who,when,body);history.append(item);
    }
    history.scrollTop=history.scrollHeight;
    replyStatus.textContent=data.read_only?'This delivery chat is archived. Replies are disabled.':'History loaded. Replies are visible in the delivery chat.';
    replyInput.disabled=!!data.read_only;replyForm.querySelector('button[type="submit"]').disabled=!!data.read_only;
  }
  replyForm.addEventListener('submit',async event=>{
    event.preventDefault();if(!messagesActive||!currentConversation)return;
    const message_text=replyInput.value.trim();if(!message_text)return;
    const button=replyForm.querySelector('button[type="submit"]');button.disabled=true;replyStatus.textContent='Sending in-app reply…';
    try{
      await messageApi({order_id:currentConversation.waybill,tracking_code:currentConversation.tracking_code,message_text});
      replyInput.value='';await refreshAdminThread();replyStatus.textContent='Reply sent to the delivery conversation.';
      await loadMessages();
    }catch(error){replyStatus.textContent=error.message||'Reply could not be sent.';}
    finally{button.disabled=replyInput.disabled;}
  });
  messagesPanel.querySelector('#admin-message-refresh').addEventListener('click',loadMessages);
  messagesPanel.querySelector('#admin-message-thread-close').addEventListener('click',()=>{currentConversation=null;thread.hidden=true;messageList.hidden=false;messageStatus.hidden=false;void loadMessages();});
  window.swiftHaulAdminMessagesLoad=loadMessages;
  window.swiftHaulNotificationAudit={load};
})();