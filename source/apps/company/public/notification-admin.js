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
        delivery.textContent='Email to user: '+(row.welcome_email_sent?'sent':'not sent')+' · Admin email: '+(row.admin_email_sent?'sent':'not sent')+(row.whatsapp_sent===null?'':' · WhatsApp: '+(row.whatsapp_sent?'sent':'not sent'));
        card.append(heading,detail,delivery);signupList.append(card);
      });
      signupStatus.textContent=rows.length+' recent sign-up event(s). Refresh to check for new activity.';
    }catch(error){if(seq===signupRequest)signupStatus.textContent=error.message;}
  }
  signupPanel.querySelector('#signup-notification-refresh').addEventListener('click',loadSignups);
  const panel=document.createElement('section');
  panel.id='notification-audit';panel.className='panel';panel.hidden=true;
  panel.innerHTML='<h2>Notification audit</h2><p class="subtle">Review WhatsApp and SMS lifecycle messages, delivery receipts, and automatic fallback attempts.</p><div class="notification-toolbar"><label for="notification-filter">Status</label><select id="notification-filter"><option value="">All messages</option><option value="queued">Queued</option><option value="sent">Sent</option><option value="delivered">Delivered</option><option value="read">Read</option><option value="failed">Failed</option></select><button type="button" id="notification-refresh">Refresh audit</button><button type="button" id="notification-process-queued">Process queued alerts</button></div><p id="notification-status" role="status" aria-live="polite">Sign in as a Company Admin to view notification records.</p><div id="notification-list" class="notification-list"></div>';
  root.append(panel);
  const status=panel.querySelector('#notification-status'),list=panel.querySelector('#notification-list'),filter=panel.querySelector('#notification-filter');
  let active=false,request=0;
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
    const detail=document.createElement('p');detail.textContent=[row.recipient_type,row.recipient_phone,row.channel.toUpperCase(),row.provider||'provider pending',new Date(row.created_at).toLocaleString()].join(' · ');
    const fallback=document.createElement('p');fallback.className='notification-fallback';fallback.textContent=row.fallback_triggered?'SMS fallback triggered':'WhatsApp primary channel';
    const error=document.createElement('p');error.className='subtle';error.textContent=row.last_error||'';
    card.append(heading,detail,fallback,error);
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
  document.addEventListener('account-ready',event=>{active=event.detail?.role==='admin'||event.detail?.role==='company_admin';signupActive=active;if(active){load();loadSignups();}else{status.textContent='Only Company Admin accounts can view notification audit records.';signupStatus.textContent='Only Company Admin accounts can view sign-up activity.';}});
  document.addEventListener('account-cleared',()=>{active=false;signupActive=false;request++;signupRequest++;list.replaceChildren();signupList.replaceChildren();status.textContent='';signupStatus.textContent='';});
  window.swiftHaulNotificationAudit={load};

  const automationPanel=document.createElement('section');
  automationPanel.id='operations-automation-centre';
  automationPanel.className='panel';
  automationPanel.hidden=true;
  automationPanel.style.marginTop='28px';
  automationPanel.innerHTML='<h2>Operations Automation &amp; Notification Centre</h2><p class="subtle">Review operational exceptions, control safe automation workflows and keep an audit trail. Critical and attention events are sent to subscribed Admin devices; routine events stay in the inbox.</p><div class="notification-toolbar"><label>Event status<select id="ops-event-status"><option value="">All events</option><option value="new">New</option><option value="acknowledged">Acknowledged</option><option value="resolved">Resolved</option></select></label><label>Category<select id="ops-event-category"><option value="">All categories</option><option value="driver">Driver</option><option value="cargo">Cargo</option><option value="dispatch">Dispatch</option><option value="payments">Payments</option><option value="support">Support</option><option value="system">System</option></select></label><button type="button" id="ops-event-refresh">Refresh centre</button></div><p id="ops-centre-status" role="status" aria-live="polite">Sign in as a Company Admin to load automation settings and events.</p><h3>Automation and notification controls</h3><p class="subtle">Critical and attention push alerts are notification preferences. Workflow switches are locked until each automation has been implemented and tested.</p><div id="ops-automation-settings" class="notification-list"></div><h3>Operations event history</h3><div id="ops-automation-events" class="notification-list"></div>';
  root.append(automationPanel);
  const automationNav=root.querySelector('.section-links');
  if(automationNav&&!automationNav.querySelector('[data-page="automation"]')){
    const link=document.createElement('a');link.href='?page=automation';link.dataset.page='automation';link.textContent='Operations automation';automationNav.append(link);
  }
  const opsStatus=automationPanel.querySelector('#ops-centre-status');
  const opsSettings=automationPanel.querySelector('#ops-automation-settings');
  const opsEvents=automationPanel.querySelector('#ops-automation-events');
  const opsStatusFilter=automationPanel.querySelector('#ops-event-status');
  const opsCategoryFilter=automationPanel.querySelector('#ops-event-category');
  let opsActive=false,opsBusy=false,opsRequest=0,opsPollTimer=null,opsSeenInitialized=false;const opsSeenEvents=new Set();
  async function opsInvoke(body){
    const api=client();if(!api)throw new Error('Secure administrator connection is unavailable.');
    const {data,error}=await api.functions.invoke('operations-centre',{body});
    if(error||data?.error)throw new Error(data?.error||error?.message||'Operations centre request failed.');
    return data||{};
  }
  function renderOpsSetting(row){
    const card=document.createElement('article');card.className='notification-row';
    const heading=document.createElement('div');heading.className='notification-row-heading';
    const label=document.createElement('strong');label.textContent=row.label;
    const state=document.createElement('span');state.className='notification-status';state.textContent=row.enabled?'Enabled':'Disabled';
    heading.append(label,state);
    const description=document.createElement('p');description.className='subtle';const locked=row.setting_key.startsWith('automation_')&&!['automation_daily_digest','automation_weekly_digest'].includes(row.setting_key);description.textContent=(locked?'Not active yet — locked until its workflow is implemented and tested. ':'')+(row.description||'');
    const control=document.createElement('label');control.style.cssText='display:flex;gap:10px;align-items:center;margin-top:8px';
    const input=document.createElement('input');input.type='checkbox';input.checked=Boolean(row.enabled);input.disabled=locked;
    input.addEventListener('change',async()=>{
      input.disabled=true;
      try{await opsInvoke({action:'set_setting',setting_key:row.setting_key,enabled:input.checked});await loadAutomation();}
      catch(error){input.checked=!input.checked;opsStatus.textContent=error.message;}
      finally{input.disabled=false;}
    });
    const text=document.createElement('span');text.textContent=locked?'Not yet active':(input.checked?'On':'Off');control.append(input,text);
    card.append(heading,description,control);return card;
  }
  function renderOpsEvent(row){
    const card=document.createElement('article');card.className='notification-row';
    const heading=document.createElement('div');heading.className='notification-row-heading';
    const title=document.createElement('strong');title.textContent=row.title;
    const badge=document.createElement('span');badge.className='notification-status status-'+row.severity;badge.textContent=row.severity+' · '+row.status;
    heading.append(title,badge);
    const message=document.createElement('p');message.textContent=row.message;
    const detail=document.createElement('p');detail.className='subtle';
    detail.textContent=[row.category,row.source,row.related_waybill?'Waybill '+row.related_waybill:'','Push '+(row.push_status||'pending'),new Date(row.created_at).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'})].filter(Boolean).join(' · ');
    card.append(heading,message,detail);
    if(row.status!=='resolved'){
      const actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:8px';
      if(row.status==='new'){
        const ack=document.createElement('button');ack.type='button';ack.textContent='Acknowledge';
        ack.addEventListener('click',()=>updateOpsEvent(row.id,'acknowledge',ack));actions.append(ack);
      }
      const resolve=document.createElement('button');resolve.type='button';resolve.textContent='Resolve';
      resolve.addEventListener('click',()=>updateOpsEvent(row.id,'resolve',resolve));actions.append(resolve);card.append(actions);
    }
    return card;
  }
  async function updateOpsEvent(id,action,button){
    button.disabled=true;
    try{await opsInvoke({action,id});await loadAutomation();}
    catch(error){opsStatus.textContent=error.message;button.disabled=false;}
  }
  async function loadAutomation(){
    if(!opsActive||opsBusy)return;
    opsBusy=true;const seq=++opsRequest;opsStatus.textContent='Loading operations events and automation settings…';
    try{
      const [events,settings]=await Promise.all([
        opsInvoke({action:'list',status:opsStatusFilter.value,category:opsCategoryFilter.value}),
        opsInvoke({action:'get_settings'})
      ]);
      if(seq!==opsRequest)return;
      opsSettings.replaceChildren();opsEvents.replaceChildren();
      (settings.settings||[]).forEach(row=>opsSettings.append(renderOpsSetting(row)));
      const rows=events.events||[];if(opsSeenInitialized){rows.filter(row=>!opsSeenEvents.has(row.id)&&row.severity!=='info').forEach(row=>window.swiftHaulShowForegroundAlert?.({title:row.title,body:row.message,url:'./index.html?page=automation',tag:'ops-'+row.id}));}rows.forEach(row=>{opsSeenEvents.add(row.id);opsEvents.append(renderOpsEvent(row));});opsSeenInitialized=true;
      if(!(events.events||[]).length){const empty=document.createElement('p');empty.className='subtle';empty.textContent='No operations events match these filters.';opsEvents.append(empty);}
      opsStatus.textContent=(events.events||[]).length+' event(s) loaded. Settings and event actions are restricted to active Company Admin accounts.';
    }catch(error){if(seq===opsRequest)opsStatus.textContent=error.message;}
    finally{opsBusy=false;}
  }
  automationPanel.querySelector('#ops-event-refresh').addEventListener('click',loadAutomation);
  opsStatusFilter.addEventListener('change',loadAutomation);
  opsCategoryFilter.addEventListener('change',loadAutomation);
  document.addEventListener('account-ready',event=>{opsActive=event.detail?.role==='admin'||event.detail?.role==='company_admin';if(opsActive){loadAutomation();if(!opsPollTimer)opsPollTimer=setInterval(loadAutomation,60000);}});
  document.addEventListener('account-cleared',()=>{opsActive=false;opsRequest++;opsBusy=false;opsSeenInitialized=false;opsSeenEvents.clear();if(opsPollTimer){clearInterval(opsPollTimer);opsPollTimer=null;}opsSettings.replaceChildren();opsEvents.replaceChildren();opsStatus.textContent='';});
  window.swiftHaulAutomationLoad=loadAutomation;

})();
