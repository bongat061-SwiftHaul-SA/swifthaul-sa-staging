(() => {
  const panel=document.getElementById('human-support-admin');
  if(!panel)return;
  const status=panel.querySelector('#swift-support-status');
  const queue=panel.querySelector('#swift-support-queue');
  const list=panel.querySelector('#swift-support-list');
  const detail=panel.querySelector('#swift-support-detail');
  const count=panel.querySelector('#swift-support-count');
  const client=()=>window.swiftHaulSupabase;
  let conversations=[],selectedId=null,selectedConversation=null;
  const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  async function invoke(action,extra={}){
    const supabase=client();
    if(!supabase?.functions)throw new Error('Secure Company Admin session is unavailable. Sign in again.');
    const {data,error}=await supabase.functions.invoke('swift-support-inbox',{body:{action,...extra}});
    if(error)throw new Error(data?.message||error.message||'SwiftHaul support request failed.');
    if(!data?.success)throw new Error(data?.message||'SwiftHaul support request failed.');
    return data;
  }
  function filtered(){
    return conversations.filter(c=>queue.value==='all'||c.status===queue.value);
  }
  function renderList(){
    list.replaceChildren();
    const rows=filtered();
    count.textContent=rows.length+' conversation'+(rows.length===1?'':'s');
    if(!rows.length){list.append(el('p','subtle','No conversations in this queue.'));return;}
    rows.forEach(c=>{
      const b=el('button','swift-support-conversation');
      b.type='button';b.setAttribute('aria-current',String(c.id===selectedId));
      const name=el('strong','',c.customer_name||c.customer_email||'Customer / Driver');
      const meta=el('small','',(c.status==='waiting'?'WAITING FOR AGENT':'IN PROGRESS')+' · '+(c.customer_email||'No email supplied'));
      const when=el('small','swift-support-time',c.last_message_at?new Date(c.last_message_at).toLocaleString('en-ZA'):'');
      b.append(name,meta,when);b.addEventListener('click',()=>openConversation(c.id));list.append(b);
    });
  }
  async function loadInbox(){
    status.textContent='Loading SwiftHaul support inbox…';
    try{const data=await invoke('agent_list');conversations=data.conversations||[];renderList();status.textContent='SwiftHaul inbox refreshed.';}
    catch(error){status.textContent=error.message;list.replaceChildren(el('p','subtle','The SwiftHaul inbox could not be loaded.'));}
  }
  async function openConversation(id){
    selectedId=id;renderList();detail.replaceChildren(el('p','subtle','Loading conversation…'));
    try{
      const data=await invoke('agent_poll',{conversationId:id});
      selectedConversation=data.conversation;
      detail.replaceChildren();
      const head=el('div','swift-support-detail-head');
      head.append(el('h3','',selectedConversation.customer_name||selectedConversation.customer_email||'Support conversation'));
      head.append(el('span','swift-support-status-pill',String(selectedConversation.status||'').replace('_',' ').toUpperCase()));
      detail.append(head);
      const messages=el('div','swift-support-messages');
      (data.messages||[]).forEach(m=>{
        const item=el('article','swift-support-message swift-support-message-'+m.sender_type);
        item.append(el('strong','',({customer:'Customer / Driver',agent:'SwiftHaul Human Support',assistant:'SwiftHaul Assistant',system:'System'}[m.sender_type]||'Support')));
        item.append(el('p','',m.body||''));
        item.append(el('small','',m.created_at?new Date(m.created_at).toLocaleString('en-ZA'):''));
        messages.append(item);
      });
      detail.append(messages);
      const actions=el('div','swift-support-actions');
      if(selectedConversation.status==='waiting'){
        const claim=el('button','primary','Take conversation');
        claim.type='button';claim.addEventListener('click',async()=>{claim.disabled=true;try{await invoke('agent_claim',{conversationId:id});await openConversation(id);await loadInbox();}catch(e){status.textContent=e.message;claim.disabled=false;}});
        actions.append(claim);
      }
      if(selectedConversation.status!=='closed'){
        const form=el('form','swift-support-reply');
        const label=el('label','','Reply to customer or driver');
        const area=el('textarea');area.name='message';area.maxLength=2000;area.required=true;area.rows=4;area.placeholder='Write a clear, helpful response…';
        const send=el('button','primary','Send reply');send.type='submit';
        label.append(area);form.append(label,send);
        form.addEventListener('submit',async e=>{e.preventDefault();send.disabled=true;status.textContent='Sending reply…';try{await invoke('agent_send',{conversationId:id,message:area.value.trim()});area.value='';await openConversation(id);await loadInbox();status.textContent='Reply saved in SwiftHaul support.';}catch(err){status.textContent=err.message;send.disabled=false;}});
        actions.append(form);
        const close=el('button','quiet','Close conversation');close.type='button';close.addEventListener('click',async()=>{if(!confirm('Close this SwiftHaul support conversation?'))return;close.disabled=true;try{await invoke('agent_close',{conversationId:id});selectedId=null;selectedConversation=null;detail.replaceChildren(el('p','subtle','Conversation closed.'));await loadInbox();}catch(e){status.textContent=e.message;close.disabled=false;}});
        actions.append(close);
      }
      detail.append(actions);
      status.textContent='Conversation loaded.';
    }catch(error){detail.replaceChildren(el('p','subtle',error.message));status.textContent=error.message;}
  }
  panel.querySelector('#swift-support-refresh').addEventListener('click',loadInbox);
  queue.addEventListener('change',renderList);
  window.swiftHaulSupportLoad=loadInbox;
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&panel.offsetParent!==null)loadInbox();});
})();