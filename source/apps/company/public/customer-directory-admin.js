(() => {
 const root=document.querySelector('body[data-app="company"] #workspace .page');
 if(!root)return;
 const panel=document.createElement('section');
 panel.id='customer-directory';panel.className='panel customer-directory-panel';panel.hidden=true;
 panel.innerHTML='<div class="customer-directory-heading"><div><p class="eyebrow">CUSTOMER RECORDS</p><h2>Customer Directory</h2><p class="subtle">Individual customer accounts and delivery history, securely available to administrators.</p></div><button type="button" id="customer-directory-refresh">Refresh</button></div><div class="customer-directory-stats"><article><span>Total customers</span><strong id="customer-directory-total">—</strong></article><article><span>Active accounts</span><strong id="customer-directory-active">—</strong></article><article><span>Customers shown</span><strong id="customer-directory-shown">—</strong></article></div><div class="customer-directory-toolbar"><input id="customer-directory-search" type="search" maxlength="80" placeholder="Search name, email, phone or customer ID" aria-label="Search customers"><select id="customer-directory-filter-status" aria-label="Filter customer account status"><option value="all">All accounts</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="pending">Pending</option></select><select id="customer-directory-size" aria-label="Customers per page"><option value="25">25 per page</option><option value="50">50 per page</option><option value="100">100 per page</option></select><button type="button" id="customer-directory-export">Export current page CSV</button></div><p id="customer-directory-message" class="status-message" role="status" aria-live="polite">Sign in as an administrator to view customer records.</p><div id="customer-directory-list" class="customer-directory-list"></div><div class="customer-directory-pager"><button type="button" id="customer-directory-prev">Previous</button><span id="customer-directory-page">Page 1</span><button type="button" id="customer-directory-next">Next</button></div><section id="customer-directory-detail" class="customer-directory-detail" hidden><div class="customer-directory-detail-head"><div><p class="eyebrow">CUSTOMER PROFILE</p><h3 id="customer-detail-name">Customer</h3><p id="customer-detail-id" class="subtle"></p></div><button type="button" id="customer-detail-close">Close profile</button></div><div id="customer-detail-summary" class="customer-detail-summary"></div><h4>Delivery history</h4><div id="customer-detail-bookings" class="customer-detail-bookings"></div><section class="customer-activity-section"><div class="customer-activity-heading"><div><h4>Admin notes &amp; activity history</h4><p class="subtle">Append-only record of customer contact, operational decisions and follow-ups. Entries cannot be edited or deleted.</p></div><span id="customer-activity-count" class="customer-activity-count">0 entries</span></div><form id="customer-activity-form" class="customer-activity-form"><label>Activity type<select id="customer-activity-type" required><option value="admin_note">Admin note</option><option value="customer_contact">Customer contact</option><option value="operational_decision">Operational decision</option><option value="complaint">Complaint</option><option value="follow_up">Follow-up</option><option value="account_review">Account review</option></select></label><label>Title<input id="customer-activity-title" maxlength="160" minlength="3" required placeholder="Short description"></label><label>Related waybill (optional)<input id="customer-activity-waybill" maxlength="100" placeholder="e.g. SH-12345"></label><label>Note / decision<textarea id="customer-activity-note" maxlength="5000" minlength="3" rows="4" required placeholder="Record the interaction, decision, reason and any next action…"></textarea></label><div class="customer-activity-actions"><button type="submit" id="customer-activity-save">Save audited entry</button><p id="customer-activity-status" class="status-message" role="status" aria-live="polite"></p></div></form><div id="customer-activity-list" class="customer-activity-list"><p class="empty">Loading activity history…</p></div></section></section>';
 root.append(panel);
 const $=selector=>panel.querySelector(selector);
 const status=$('#customer-directory-message'),list=$('#customer-directory-list'),detail=$('#customer-directory-detail');
 let active=false,page=1,pageSize=25,totalPages=1,rows=[],summary={},request=0,searchTimer=null,activeCustomerId=null;
 const money=cents=>'R'+(Number(cents||0)/100).toLocaleString('en-ZA',{minimumFractionDigits:2,maximumFractionDigits:2});
 const date=value=>value?new Date(value).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'}):'—';
 const client=()=>window.swiftHaulSupabase;
 async function call(body){
  const supabase=client();if(!supabase)throw new Error('Secure administrator connection is unavailable.');
  const {data,error}=await supabase.functions.invoke('customer-directory-admin',{body});
  if(error)throw new Error(data?.error||error.message||'Customer directory request failed.');
  if(data?.error)throw new Error(data.error);
  return data||{};
 }
 function stat(label,value){const box=document.createElement('article'),name=document.createElement('span'),strong=document.createElement('strong');name.textContent=label;strong.textContent=value;box.append(name,strong);return box;}
 function renderRows(){
  list.replaceChildren();
  const term=$('#customer-directory-search').value.trim().toLowerCase();
  const visible=rows.filter(row=>!term||[row.full_name,row.email,row.phone,row.id].some(value=>String(value||'').toLowerCase().includes(term)));
  $('#customer-directory-shown').textContent=String(visible.length);
  if(!visible.length){const empty=document.createElement('p');empty.className='empty';empty.textContent=rows.length?'No customers on this page match your search. Try another page or refine the search.':'No customer records match these filters.';list.append(empty);return;}
  for(const row of visible){
   const card=document.createElement('article');card.className='customer-directory-row';
   const initials=document.createElement('span');initials.className='customer-directory-avatar';initials.textContent=String(row.full_name||'C').split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();
   const info=document.createElement('div');info.className='customer-directory-info';
   const name=document.createElement('strong');name.textContent=row.full_name||'Customer';
   const contact=document.createElement('p');contact.textContent=[row.email,row.phone].filter(Boolean).join(' · ')||'No contact details recorded';
   const meta=document.createElement('p');meta.textContent='ID '+row.id+' · Joined '+date(row.created_at);
   const stats=document.createElement('p');stats.textContent=Number(row.total_bookings||0)+' deliveries · '+Number(row.active_bookings||0)+' active · Last booking '+date(row.last_booking_at);
   const badge=document.createElement('span');badge.className='customer-account-status status-'+String(row.account_status||'unknown');badge.textContent=String(row.account_status||'unknown').replaceAll('_',' ');
   const view=document.createElement('button');view.type='button';view.textContent='View profile';view.addEventListener('click',()=>loadDetails(row.id));
   info.append(name,contact,meta,stats);card.append(initials,info,badge,view);list.append(card);
  }
 }
 async function load(){
  if(!active)return;
  const seq=++request;status.textContent='Loading customer records…';
  pageSize=Number($('#customer-directory-size').value)||25;
  try{
   const data=await call({action:'list',page,page_size:pageSize,search:$('#customer-directory-search').value.trim(),status:$('#customer-directory-filter-status').value});
   if(seq!==request)return;
   rows=data.customers||[];summary=data.summary||{};totalPages=Math.max(1,Number(data.total_pages)||1);
   $('#customer-directory-total').textContent=String(summary.total_customers??'—');
   $('#customer-directory-active').textContent=String(summary.active_customers??'—');
   $('#customer-directory-page').textContent='Page '+page+' of '+totalPages;
   $('#customer-directory-prev').disabled=page<=1;$('#customer-directory-next').disabled=page>=totalPages;
   status.textContent=(data.total_count||0)+' customer account(s) found. Select a record to open its full profile.';
   renderRows();
  }catch(error){if(seq===request)status.textContent=error.message||'Unable to load customer records.';}
 }
 async function loadActivity(customerId){
  const activityList=$('#customer-activity-list'),activityStatus=$('#customer-activity-status');
  activityList.replaceChildren();activityStatus.textContent='Loading activity history…';
  try{
   const supabase=client();if(!supabase)throw new Error('Secure administrator connection is unavailable.');
   const {data,error}=await supabase.functions.invoke('customer-activity-admin',{body:{action:'list',customer_id:customerId,limit:100}});
   if(error)throw new Error(data?.error||error.message||'Activity history request failed.');
   const entries=data?.activities||[];$('#customer-activity-count').textContent=entries.length+' entr'+(entries.length===1?'y':'ies');
   activityStatus.textContent='';
   if(!entries.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='No Admin notes or activity have been recorded for this customer yet.';activityList.append(empty);return;}
   for(const entry of entries){
    const card=document.createElement('article');card.className='customer-activity-entry';
    const head=document.createElement('div');head.className='customer-activity-entry-head';
    const title=document.createElement('strong');title.textContent=entry.title;
    const type=document.createElement('span');type.textContent=String(entry.activity_type||'activity').replaceAll('_',' ');
    const note=document.createElement('p');note.textContent=entry.note;
    const meta=document.createElement('p');meta.className='customer-activity-meta';meta.textContent='By '+(entry.actor_email||'Administrator')+' · '+date(entry.created_at)+(entry.booking_waybill?' · Waybill '+entry.booking_waybill:'');
    head.append(title,type);card.append(head,note,meta);activityList.append(card);
   }
  }catch(error){activityStatus.textContent=error.message||'Unable to load activity history.';const empty=document.createElement('p');empty.className='empty';empty.textContent='Activity history could not be loaded.';activityList.append(empty);}
 }
 async function loadDetails(id){
  activeCustomerId=id;detail.hidden=false;$('#customer-detail-name').textContent='Loading customer profile…';$('#customer-detail-id').textContent=id;$('#customer-detail-summary').replaceChildren();$('#customer-detail-bookings').replaceChildren();
  try{
   const data=await call({action:'details',customer_id:id});const c=data.customer;
   $('#customer-detail-name').textContent=c.full_name||'Customer';$('#customer-detail-id').textContent='Customer ID · '+c.id;
   const items=[['Email',c.email||'Not provided'],['Phone',c.phone||'Not provided'],['Account status',c.account_status],['Registered',date(c.created_at)],['Last sign-in',date(c.last_sign_in_at)],['Total deliveries',String(c.total_bookings)],['Completed (latest 100)',String(c.completed_bookings)],['Active (latest 100)',String(c.active_bookings)],['Spend (latest 100)',money(c.total_spend_cents)]];
   for(const [label,value] of items){const box=document.createElement('article'),name=document.createElement('span'),val=document.createElement('strong');name.textContent=label;val.textContent=value;box.append(name,val);$('#customer-detail-summary').append(box);}
   const history=$('#customer-detail-bookings');const historyTitle=detail.querySelector('h4');if(historyTitle)historyTitle.textContent='Delivery history · latest 100 of '+c.total_bookings+' total';
   if(!c.bookings?.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='No delivery history is recorded for this customer.';history.append(empty);}
   for(const booking of c.bookings||[]){
    const card=document.createElement('article');card.className='customer-booking-history';
    const head=document.createElement('div'),waybill=document.createElement('strong'),state=document.createElement('span');waybill.textContent=booking.waybill;state.textContent=String(booking.status||'unknown').replaceAll('_',' ');head.append(waybill,state);
    const route=document.createElement('p');route.textContent=(booking.pickup||'Pickup unavailable')+' → '+(booking.dropoff||'Drop-off unavailable');
    const meta=document.createElement('p');meta.textContent=[String(booking.vehicle||'').toUpperCase(),money(booking.customer_total_cents??Math.round(Number(booking.price||0)*100)),date(booking.created_at),booking.paid_at?'Paid':'Payment not confirmed'].join(' · ');
    card.append(head,route,meta);history.append(card);
   }
   await loadActivity(id);
   detail.scrollIntoView({behavior:'smooth',block:'start'});
  }catch(error){$('#customer-detail-name').textContent='Unable to load customer profile';const p=document.createElement('p');p.textContent=error.message;$('#customer-detail-summary').append(p);}
 }
 $('#customer-directory-refresh').addEventListener('click',load);
 $('#customer-directory-prev').addEventListener('click',()=>{if(page>1){page--;load();}});
 $('#customer-directory-next').addEventListener('click',()=>{if(page<totalPages){page++;load();}});
 $('#customer-directory-filter-status').addEventListener('change',()=>{page=1;load();});
 $('#customer-directory-size').addEventListener('change',()=>{page=1;load();});
 $('#customer-directory-search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{page=1;load();},250);});
 $('#customer-activity-form').addEventListener('submit',async event=>{
  event.preventDefault();if(!activeCustomerId)return;
  const save=$('#customer-activity-save'),activityStatus=$('#customer-activity-status');
  save.disabled=true;activityStatus.textContent='Saving audited entry…';
  try{
   const supabase=client();if(!supabase)throw new Error('Secure administrator connection is unavailable.');
   const payload={action:'add',customer_id:activeCustomerId,activity_type:$('#customer-activity-type').value,title:$('#customer-activity-title').value.trim(),note:$('#customer-activity-note').value.trim(),booking_waybill:$('#customer-activity-waybill').value.trim()||null};
   const {data,error}=await supabase.functions.invoke('customer-activity-admin',{body:payload});
   if(error)throw new Error(data?.error||error.message||'Unable to save activity entry.');
   if(data?.error)throw new Error(data.error);
   $('#customer-activity-title').value='';$('#customer-activity-note').value='';$('#customer-activity-waybill').value='';
   activityStatus.textContent='Entry saved to the permanent audit history.';
   await loadActivity(activeCustomerId);
  }catch(error){activityStatus.textContent=error.message||'Unable to save activity entry.';}
  finally{save.disabled=false;}
 });
 $('#customer-detail-close').addEventListener('click',()=>{detail.hidden=true;});
 $('#customer-directory-export').addEventListener('click',()=>{
  const csvRows=[['Customer ID','Name','Email','Phone','Account status','Registered','Deliveries','Active deliveries','Recorded spend (ZAR)'],...rows.map(r=>[r.id,r.full_name,r.email,r.phone,r.account_status,r.created_at,r.total_bookings,r.active_bookings,(Number(r.total_spend_cents||0)/100).toFixed(2)])];
  const csv=csvRows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='swifthaul-customer-directory-page-'+page+'.csv';a.click();URL.revokeObjectURL(url);
 });
 document.addEventListener('account-ready',event=>{active=event.detail?.role==='admin';if(active)load();else status.textContent='Only active Company Admin accounts can view customer records.';});
 document.addEventListener('account-cleared',()=>{active=false;request++;rows=[];list.replaceChildren();detail.hidden=true;status.textContent='';});
 // The auth module may finish before this deferred page script is evaluated. Recover that race safely; the Edge Function still enforces the active-admin role.
 if(!document.getElementById('workspace')?.hidden&&document.body.dataset.guestPreview!=='true'){active=true;load();}
 window.swiftHaulCustomerDirectory={load};
})();