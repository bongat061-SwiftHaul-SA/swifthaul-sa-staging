(() => {
 'use strict';
 const panel=document.getElementById('dash-rewards-admin');
 const queue=document.getElementById('dash-rewards-queue');
 const status=document.getElementById('dash-rewards-admin-status');
 if(!panel||!queue||!status)return;

 const money=cents=>'R'+(Number(cents||0)/100).toFixed(2);
 const makeSection=(id,title,description)=>{
  let el=panel.querySelector('#'+id);
  if(!el){
   el=document.createElement('section');el.id=id;el.className='panel';el.style.marginTop='18px';
   const roundDetails=panel.querySelector('#dash-rewards-round-review');
   if(id==='dash-rewards-notifications'&&roundDetails)panel.insertBefore(el,roundDetails);else panel.append(el);
  }
  el.replaceChildren();
  const h=document.createElement('h3');h.textContent=title;el.append(h);
  if(description){const p=document.createElement('p');p.className='subtle';p.textContent=description;el.append(p);}
  const body=document.createElement('div');body.id=id+'-list';el.append(body);
  return body;
 };
 const notifications=makeSection('dash-rewards-notifications','Vouchers awaiting redemption','');
 notifications.closest('section').hidden=false;
 const cashoutDetails=document.createElement('details');
 cashoutDetails.id='dash-rewards-cashouts-details';
 cashoutDetails.style.marginTop='14px';
 const cashoutSummary=document.createElement('summary');
 cashoutSummary.textContent='Cash-out requests (separate from vouchers)';
 cashoutDetails.append(cashoutSummary);
 panel.append(cashoutDetails);
 const cashoutQueue=makeSection('dash-rewards-cashouts','R150 cash-out requests','Verify the R150 bank transfer manually, then record the cleared payment reference.');
 cashoutDetails.append(cashoutQueue.closest('section'));
 const empty=(target,message)=>{const p=document.createElement('p');p.className='subtle';p.textContent=message;target.append(p);};
 async function loadNotifications(client){
  notifications.textContent='Checking for voucher redemption requests…';
  const {data,error}=await client.functions.invoke('customer-dash-rewards',{body:{action:'list_pending_voucher_claims'}});
  if(error)throw error;
  const rows=data?.pending_voucher_claims||[];
  notifications.replaceChildren();
  const section=notifications.closest('section');
  section.hidden=false;
  if(!rows.length){empty(notifications,'No vouchers are waiting to be redeemed.');return;}
  rows.forEach(row=>{
   const card=document.createElement('article');card.className='panel';card.style.margin='10px 0';
   const title=document.createElement('h4');title.textContent=money(row.reward_cents)+' voucher · '+(row.customer_name||'Customer');card.append(title);
   const redeem=document.createElement('button');redeem.type='button';redeem.className='primary';redeem.textContent='Redeem';
   redeem.addEventListener('click',async()=>{
    if(!window.confirm('Approve and issue this '+money(row.reward_cents)+' voucher?'))return;
    redeem.disabled=true;status.textContent='Approving voucher…';
    try{
     const response=await client.functions.invoke('customer-dash-rewards',{body:{action:'review_voucher_claim',milestone_id:row.id,decision:'approve',note:''}});
     if(response.error){
      let reason=response.error.message||'voucher_claim_review_failed';
      try{const payload=await response.error.context?.clone?.().json();if(payload?.error)reason=payload.error;}catch{}
      const messages={
       claim_not_pending:'This voucher has already been processed. Refresh to see its latest status.',
       active_administrator_required:'Your Admin account is not active for voucher approvals. Sign out and back in.',
       insufficient_available_points:'The customer no longer has enough unused points for this voucher.',
       cashout_pending:'This customer has a pending cash-out request. Resolve it before redeeming this voucher.',
       voucher_claim_review_failed:'The server could not issue this voucher. Refresh and try again.'
      };
      throw new Error(messages[reason]||reason);
     }
     const result=response.data?.result;
     if(response.data?.ok!==true||result?.status!=='approved'||!result?.voucher_code){
      throw new Error(response.data?.error||'The server did not confirm voucher issuance. Refresh and retry.');
     }
     status.textContent='Voucher issued successfully: '+result.voucher_code+'.';
     await load();
    }catch(e){
     status.textContent=e?.message||'Could not redeem this voucher. Refresh and retry.';
     redeem.disabled=false;
    }
   });
   card.append(redeem);notifications.append(card);
  });
 }
 async function loadCashouts(client){
  cashoutQueue.textContent='Loading cash-out requests…';
  const {data,error}=await client.functions.invoke('customer-dash-rewards',{body:{action:'list_cashouts'}});
  if(error)throw error;
  const rows=data?.pending_cashouts||[];cashoutQueue.replaceChildren();
  if(!rows.length){empty(cashoutQueue,'No cash-out requests are waiting for review.');return;}
  rows.forEach(row=>{
   const card=document.createElement('article');card.className='panel';card.style.margin='10px 0';
   const title=document.createElement('h4');title.textContent=(row.customer_name||'Customer')+' · R150.00';card.append(title);
   const meta=document.createElement('p');meta.className='subtle';meta.textContent=(row.customer_email||row.user_id)+' · '+Number(row.points_snapshot).toLocaleString()+' unused points · Requested '+new Date(row.requested_at).toLocaleString('en-ZA');card.append(meta);
   const note=document.createElement('textarea');note.rows=2;note.maxLength=500;note.placeholder='Optional Admin note';note.style.width='100%';card.append(note);
   const ref=document.createElement('input');ref.type='text';ref.maxLength=120;ref.placeholder='Cleared bank payment reference (required to mark paid)';ref.style.width='100%';card.append(ref);
   const actions=document.createElement('div');actions.className='driver-dash-controls';
   const paid=document.createElement('button');paid.type='button';paid.className='primary';paid.textContent='Mark R150 paid';
   const reject=document.createElement('button');reject.type='button';reject.textContent='Reject & return points';
   const review=async(decision)=>{
    paid.disabled=true;reject.disabled=true;
    try{
     if(decision==='paid'&&!ref.value.trim())throw new Error('Enter the cleared bank payment reference first.');
     const {error}=await client.functions.invoke('customer-dash-rewards',{body:{action:'review_cashout',cashout_id:row.id,decision,payout_reference:ref.value.trim(),note:note.value}});
     if(error)throw error;
     status.textContent=decision==='paid'?'Cash-out marked paid. Unused points and unclaimed milestones have been forfeited.':'Cash-out rejected. Customer points remain available.';
     await load();
    }catch(e){status.textContent=e?.message||'Could not save cash-out review.';paid.disabled=false;reject.disabled=false;}
   };
   paid.addEventListener('click',()=>review('paid'));reject.addEventListener('click',()=>review('reject'));actions.append(paid,reject);card.append(actions);cashoutQueue.append(card);
  });
 }
 async function load(){
  queue.textContent='Loading submitted game rounds…';status.textContent='';
  try{
   const client=window.swiftHaulSupabase;if(!client)throw new Error('Admin sign-in is still loading.');
   const {data,error}=await client.functions.invoke('customer-dash-rewards',{body:{action:'list_pending'}});
   if(error)throw error;
   const rows=data?.pending||[];queue.replaceChildren();
   if(!rows.length)empty(queue,'No submitted game rounds are waiting for verification.');
   rows.forEach(row=>{
    const card=document.createElement('article');card.className='panel';card.style.margin='12px 0';
    const title=document.createElement('h3');title.textContent=(row.customer_name||'Customer')+' · '+Number(row.score||0).toLocaleString()+' game points';card.append(title);
    const meta=document.createElement('p');meta.className='subtle';meta.textContent=(row.customer_email||row.user_id)+' · Cycle '+(row.cycle_number||'—')+' · Submitted '+(row.submitted_at?new Date(row.submitted_at).toLocaleString('en-ZA'):'—');card.append(meta);
    const note=document.createElement('textarea');note.rows=2;note.maxLength=500;note.placeholder='Optional verification note';note.style.width='100%';note.style.marginTop='10px';card.append(note);
    const actions=document.createElement('div');actions.className='driver-dash-controls';
    const approve=document.createElement('button');approve.type='button';approve.className='primary';approve.textContent='Approve round & credit points';
    const reject=document.createElement('button');reject.type='button';reject.textContent='Reject round';
    const review=async(decision)=>{
     approve.disabled=true;reject.disabled=true;status.textContent='Saving round verification…';
     try{
      const {data,error}=await client.functions.invoke('customer-dash-rewards',{body:{action:'review_round',round_id:row.id,decision,note:note.value}});
      if(error)throw error;
      const credited=Number(data?.result?.points_credited||0);
      status.textContent=decision==='approve'?'Round approved. '+credited.toLocaleString()+' verified points credited; customer reward milestones updated.':'Round rejected. No points were credited.';
      await load();
     }catch(e){status.textContent=e?.message||'Could not save round review. Refresh and retry.';approve.disabled=false;reject.disabled=false;}
    };
    approve.addEventListener('click',()=>review('approve'));reject.addEventListener('click',()=>review('reject'));actions.append(approve,reject);card.append(actions);queue.append(card);
   });
   await Promise.all([loadNotifications(client),loadCashouts(client)]);
  }catch(e){queue.textContent='Unable to load submitted rounds. Confirm that you are signed in with an active Admin account.';status.textContent=e?.message||'Rewards service unavailable.';}
 }
 document.addEventListener('account-ready',()=>{if(new URLSearchParams(location.search).get('page')==='dash-rewards')load()});
 document.querySelectorAll('.section-links a[data-page="dash-rewards"]').forEach(a=>a.addEventListener('click',()=>load()));
 window.addEventListener('popstate',()=>{if(new URLSearchParams(location.search).get('page')==='dash-rewards')load()});
 if(new URLSearchParams(location.search).get('page')==='dash-rewards')load();
})();