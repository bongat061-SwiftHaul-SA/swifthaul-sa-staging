(() => {
  const panel=document.getElementById('human-support-admin');
  if(!panel)return;
  const status=panel.querySelector('#zendesk-status');
  const queue=panel.querySelector('#zendesk-queue');
  const list=panel.querySelector('#zendesk-ticket-list');
  const detail=panel.querySelector('#zendesk-ticket-detail');
  const endpoint='https://swifthaul-contact-api.swifthaul-sa.workers.dev';
  let selected=null, tickets=[];
  const snapshot=document.createElement('section');
  snapshot.className='zendesk-ops-snapshot';
  snapshot.setAttribute('aria-label','Zendesk support queue snapshot');
  snapshot.innerHTML='<div class="zendesk-ops-heading"><strong>Support operations snapshot</strong><span>Selected queue · refresh to update</span></div><div class="zendesk-ops-grid" aria-live="polite"></div><p class="zendesk-ops-note">Counts describe the tickets returned for the selected Zendesk queue, not a complete historical report.</p>';
  panel.querySelector('.support-toolbar').insertAdjacentElement('afterend',snapshot);
  const snapshotGrid=snapshot.querySelector('.zendesk-ops-grid');
  function renderSnapshot(){
    const counts=[['Tickets loaded',tickets.length],['New / open',tickets.filter(t=>['new','open'].includes(String(t.status||'').toLowerCase())).length],['Pending',tickets.filter(t=>String(t.status||'').toLowerCase()==='pending').length],['Unassigned',tickets.filter(t=>!t.assignee_id).length],['AI escalations',tickets.filter(t=>Array.isArray(t.tags)&&t.tags.some(tag=>['customer_escalation','ai_handoff'].includes(String(tag).toLowerCase()))).length]];
    snapshotGrid.replaceChildren();
    for(const [label,value] of counts){const tile=document.createElement('article');tile.className='zendesk-ops-tile';const name=document.createElement('span');name.textContent=label;const number=document.createElement('strong');number.textContent=String(value);tile.append(name,number);snapshotGrid.append(tile);}
  }
  async function request(path, options={}) {
    const client=window.swiftHaulSupabase;
    if(!client)throw new Error('Secure Company Admin session is unavailable. Sign in again.');
    const {data:{session},error}=await client.auth.getSession();
    if(error||!session?.access_token)throw new Error('Your secure session has expired. Sign in again.');
    const response=await fetch(endpoint+path,{...options,headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token,...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||'Zendesk request failed ('+response.status+').');
    return data;
  }
  function renderList(){
    list.replaceChildren();
    if(!tickets.length){const empty=document.createElement('p');empty.className='subtle';empty.textContent='No tickets found in this queue.';list.append(empty);return;}
    for(const ticket of tickets){
      const button=document.createElement('button');button.type='button';button.className='zendesk-ticket-card';button.setAttribute('aria-current',String(String(selected)===String(ticket.id)));
      const title=document.createElement('strong');title.textContent='#'+ticket.id+' · '+(ticket.subject||'Support request');
      const meta=document.createElement('small');meta.textContent=(ticket.status||'open').toUpperCase()+' · '+(ticket.requester?.name||ticket.requester?.email||'Customer')+' · '+(ticket.updated_at?new Date(ticket.updated_at).toLocaleString('en-ZA'):'');
      button.append(title,meta);button.addEventListener('click',()=>loadTicket(ticket.id));list.append(button);
    }
  }
  async function loadQueue(){
    status.textContent='Loading Zendesk queue…';list.replaceChildren();detail.replaceChildren();selected=null;
    try{const data=await request('/zendesk/tickets?queue='+encodeURIComponent(queue.value));tickets=data.tickets||[];renderSnapshot();renderList();status.textContent='Loaded '+tickets.length+' tickets from Zendesk.';}
    catch(error){tickets=[];renderSnapshot();status.textContent=error.message;const p=document.createElement('p');p.className='subtle';p.textContent='Ticket queue unavailable.';list.append(p);}
  }
  async function loadTicket(id){
    selected=id;renderList();detail.replaceChildren();status.textContent='Loading ticket #'+id+'…';
    try{
      const data=await request('/zendesk/tickets/'+encodeURIComponent(id));
      const ticket=data.ticket||{},comments=data.comments||[];
      const h=document.createElement('h3');h.textContent='#'+ticket.id+' · '+(ticket.subject||'Support request');detail.append(h);
      const meta=document.createElement('p');meta.className='subtle';meta.textContent='Status: '+ticket.status+' · Requester: '+(ticket.requester?.name||ticket.requester?.email||ticket.requester_id||'Unknown');detail.append(meta);
      for(const comment of comments){const article=document.createElement('div');article.className='zendesk-comment';const who=document.createElement('strong');who.textContent=(comment.author?.name||'Support agent')+(comment.public?' · Public reply':' · Internal note');const when=document.createElement('small');when.textContent=comment.created_at?new Date(comment.created_at).toLocaleString('en-ZA'):'';const body=document.createElement('p');body.textContent=comment.body||'';article.append(who,document.createTextNode(' '),when,body);detail.append(article);}
      const form=document.createElement('form');form.className='zendesk-reply';form.innerHTML='<label>Reply or internal note<textarea name="body" maxlength="10000" required placeholder="Write a response..."></textarea></label><label><input type="checkbox" name="internal"> Add as internal note (not visible to customer)</label><div><label>Update status<select name="status"><option value="open">Open</option><option value="pending">Pending</option><option value="solved">Solved</option></select></label></div><button type="submit" class="primary">Send update</button><p role="status" aria-live="polite"></p>';
      form.elements.status.value=ticket.status==='new'?'open':ticket.status||'open';
      form.addEventListener('submit',async e=>{e.preventDefault();const submit=form.querySelector('button');submit.disabled=true;const msg=form.querySelector('[role=status]');msg.textContent='Sending update…';try{await request('/zendesk/tickets/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({comment:form.elements.body.value.trim(),public:!form.elements.internal.checked,status:form.elements.status.value})});msg.textContent='Update sent to Zendesk.';await loadTicket(id);await loadQueue();}catch(err){msg.textContent=err.message;}finally{submit.disabled=false;}});
      detail.append(form);status.textContent='Ticket #'+id+' loaded.';
    }catch(error){status.textContent=error.message;}
  }
  panel.querySelector('#zendesk-refresh').addEventListener('click',loadQueue);
  queue.addEventListener('change',loadQueue);
  window.swiftHaulZendeskLoad=loadQueue;
})();