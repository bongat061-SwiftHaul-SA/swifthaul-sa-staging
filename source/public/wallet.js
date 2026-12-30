const section=document.getElementById('wallet');
const status=document.getElementById('wallet-status');
const content=document.getElementById('wallet-content');
let version=0,active=false,requestId=crypto.randomUUID();
const rand=value=>'R'+(Number(value)/100).toFixed(2);
const date=value=>new Date(value).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'});
function clear(){version++;active=false;content.hidden=true;document.getElementById('wallet-entries').replaceChildren();document.getElementById('wallet-loans').replaceChildren();document.getElementById('wallet-withdrawals').replaceChildren();document.getElementById('referral-code').textContent='';document.getElementById('withdraw-form').reset();document.getElementById('withdraw-form').elements.bank_code.replaceChildren();document.getElementById('withdraw-fee').textContent='';status.textContent='';for(const id of ['refund-balance','promo-balance','pay-later-summary','wallet-provider-note','promo-adjustment'])document.getElementById(id).textContent='';requestId=crypto.randomUUID();}
async function api(body,query=''){
 if(!active||document.body.dataset.guestPreview==='true')throw new Error('Sign in to access your wallet.');
 if(body||query)throw new Error('This wallet action is not available yet.');
 const client=window.swiftHaulSupabase;if(!client)throw new Error('Customer sign-in connection is unavailable.');
 // Resolve the current authenticated session explicitly. The Edge Function requires
 // a user Bearer token and must never fall back to an anonymous publishable-key request.
 const {data:sessionData,error:sessionError}=await client.auth.getSession();
 const accessToken=sessionData?.session?.access_token;
 if(sessionError||!accessToken)throw new Error('Your secure sign-in session is unavailable. Please sign out and sign in again.');
 const {data,error}=await client.functions.invoke('wallet-operations',{body:{action:'summary'},headers:{Authorization:'Bearer '+accessToken}});
 if(error){let detail='';try{const response=error.context;if(response&&typeof response.clone==='function'){const payload=await response.clone().json();detail=typeof payload?.error==='string'?payload.error:'';}}catch{}throw new Error(detail||error.message||'Wallet unavailable. Retry.');}
 if(!data||data.error)throw new Error(data?.error||'Wallet unavailable. Retry.');
 return data;
}
function entry(container,text){const p=document.createElement('p');p.textContent=text;container.append(p);return p;}
async function repayLoan(loanId,button){
 if(!active)return;
 button.disabled=true;
 status.textContent='Preparing secure Paystack checkout…';
 try{
  const client=window.swiftHaulSupabase;
  if(!client)throw new Error('Customer sign-in connection is unavailable.');
  const {data:sessionData,error:sessionError}=await client.auth.getSession();
  const token=sessionData?.session?.access_token;
  if(sessionError||!token)throw new Error('Your secure sign-in session is unavailable. Please sign in again.');
  const {data,error}=await client.functions.invoke('wallet-loan-paystack-checkout',{
   body:{loan_id:loanId},
   headers:{Authorization:'Bearer '+token}
  });
  if(error||!data||data.error)throw new Error(data?.error||error?.message||'Unable to prepare repayment.');
  if(data.provider!=='paystack'||data.mode!=='sandbox')throw new Error('Invalid Paystack repayment response.');
  if(data.payment_confirmed===true){
   await load();
   status.textContent='Paystack verified your repayment. Your loan status has been refreshed.';
   return;
  }
  const checkout=new URL(data.authorization_url);
  if(checkout.protocol!=='https:'||checkout.hostname!=='checkout.paystack.com')
   throw new Error('Invalid Paystack checkout address.');
  window.location.assign(checkout.href);
 }catch(error){
  status.textContent=error.message||'Unable to prepare repayment.';
  const support=document.createElement('a');support.href='https://swifthaul-sa.co.za/support/';support.target='_blank';support.rel='noopener noreferrer';support.textContent='Contact Support Centre';
  status.append(document.createTextNode(' '),support);
 }
 finally{button.disabled=false;}
}

async function load(){
 if(!active)return;const current=++version;
 // Keep the complete wallet layout visible while data loads or if the summary API fails.
 content.hidden=false;
 status.textContent='Loading wallet balances and activity…';
 for(const id of ['refund-balance','promo-balance'])document.getElementById(id).textContent='Loading…';
 document.getElementById('referral-code').textContent='—';
 document.getElementById('pay-later-summary').textContent='Loading eligibility…';
 document.getElementById('wallet-provider-note').textContent='Checking wallet services…';
 const entriesLoading=document.getElementById('wallet-entries');entriesLoading.replaceChildren();entry(entriesLoading,'Loading wallet activity…');
 const loansLoading=document.getElementById('wallet-loans');loansLoading.replaceChildren();entry(loansLoading,'Loading pay-later information…');
 const withdrawalsLoading=document.getElementById('wallet-withdrawals');withdrawalsLoading.replaceChildren();entry(withdrawalsLoading,'Loading withdrawal history…');
 try{
 const data=await api();if(current!==version)return;content.hidden=false;
 document.getElementById('refund-balance').textContent=rand(data.wallet.refund_cents);
 document.getElementById('promo-balance').textContent=rand(data.wallet.promo_cents);
 document.getElementById('referral-code').textContent=data.wallet.referral_code;
 document.getElementById('promo-adjustment').textContent=Number(data.wallet.promo_debt_cents)>0?'Future promotional credits first offset '+rand(data.wallet.promo_debt_cents)+' reversed after refunds.':'';
 const e=data.eligibility;document.getElementById('pay-later-summary').textContent=`${e.completed} completed deliveries · ${e.verified?'Verified account':'Account verification required'} · Outstanding ${rand(e.outstanding)} / R500.00 · ${e.overdue} overdue balance(s). Repayment is due within 7 days. Eligibility is checked again at payment.`;
 const entries=document.getElementById('wallet-entries');entries.replaceChildren();if(!data.entries.length)entry(entries,'No wallet transactions yet.');
 for(const row of data.entries){entry(entries,`${date(row.created_at)} · ${row.description} · Refund ${rand(row.refund_delta)} · Promotional ${rand(row.promo_delta)}${Number(row.promo_debt_delta)?' · Promotional adjustment '+rand(row.promo_debt_delta):''}`);}
 const loans=document.getElementById('wallet-loans');loans.replaceChildren();
 for(const loan of data.loans){const p=entry(loans,`${loan.waybill} · ${rand(loan.amount_cents)} · ${loan.paid_at?'Repaid':'Due '+date(loan.due_at)}`);if(!loan.paid_at){if(Number(loan.amount_cents)>=100){const button=document.createElement('button');button.type='button';button.textContent='Repay with Paystack';button.addEventListener('click',()=>repayLoan(loan.id,button));p.append(' ',button);}else{const note=document.createElement('small');note.textContent='This balance is below the Paystack minimum of R1.00. ';const support=document.createElement('a');support.href='https://swifthaul-sa.co.za/support/';support.target='_blank';support.rel='noopener noreferrer';support.textContent='Contact Support Centre';p.append(' ',note,support);}}}
 if(!data.loans.length)entry(loans,'No pay-later balances.');
 const withdrawals=document.getElementById('wallet-withdrawals');withdrawals.replaceChildren();for(const row of data.withdrawals)entry(withdrawals,`${date(row.created_at)} · ${row.speed} · ${row.state} · ${rand(row.gross_cents)} less ${rand(row.fee_cents)} fee = ${rand(row.net_cents)}`);if(!data.withdrawals.length)entry(withdrawals,'No withdrawals yet.');
 document.querySelector('#withdraw-form [type=submit]').disabled=!data.provider_ready||Number(data.wallet.refund_cents)<=0;
 document.getElementById('wallet-provider-note').textContent=data.actions_ready?'Wallet payments and payouts are available.':'Wallet balances and history are available. Outstanding loan repayments use Paystack checkout; bank payouts remain unavailable.';
 const paymentState=new URLSearchParams(location.search).get('payment');
 status.textContent=paymentState==='wallet-return'?'Paystack returned you to SwiftHaul. Your loan is marked repaid only after the verified server notification is received.':paymentState==='wallet-cancel'?'The repayment checkout was cancelled. No repayment has been recorded.':'';
 for(const field of document.querySelectorAll('#withdraw-form input,#withdraw-form select,#withdraw-form button'))field.disabled=true;
 }catch(error){if(current===version){status.textContent='Your wallet layout is ready, but we could not load your account information: '+error.message+' Please tap Refresh wallet to try again.';for(const id of ['refund-balance','promo-balance'])if(document.getElementById(id).textContent==='Loading…')document.getElementById(id).textContent='Unavailable';if(document.getElementById('referral-code').textContent==='—')document.getElementById('referral-code').textContent='Unavailable';const list=document.getElementById('wallet-entries');if(list.textContent==='Loading wallet activity…')list.replaceChildren();if(!list.children.length)entry(list,'Wallet activity could not be loaded. Refresh to try again.');}}
}
async function perform(body,button){
 if(!active)return;const current=version;if(button)button.disabled=true;status.textContent='Processing…';
 try{const result=await api(body);if(current!==version)return;
  if(result.checkout_url){const url=new URL(result.checkout_url);if(url.protocol!=='https:'||url.hostname!=='checkout.paystack.com')throw new Error('Invalid payment address.');window.location.assign(url.href);return;}
  if(body.action==='withdraw')requestId=crypto.randomUUID();
  await load();status.textContent=result.withdrawal?'Withdrawal reserved. Track its confirmed status below.':result.pay_later?'Pay later activated. Repayment is due in 7 days.':'Wallet payment saved.';document.dispatchEvent(new Event('wallet-updated'));
 }catch(error){if(current===version)status.textContent=error.message;}finally{if(button)button.disabled=false;}
}
document.getElementById('refresh-wallet').addEventListener('click',()=>{load();if(active)document.dispatchEvent(new Event('wallet-updated'));});
function referralUrl(){const code=document.getElementById('referral-code').textContent.trim();if(!/^SH[A-Z0-9]{12}$/.test(code))throw new Error('Your referral code is not available yet. Refresh your wallet.');const url=new URL('customer.html',location.href);url.search='';url.hash='';url.searchParams.set('ref',code);return {code,url:url.href};}
document.getElementById('copy-referral').addEventListener('click',async()=>{try{const {url}=referralUrl();await navigator.clipboard.writeText(url);status.textContent='Your referral link has been copied. Share it with a new customer.';}catch(error){status.textContent=error.message==='Your referral code is not available yet. Refresh your wallet.'?error.message:'Copy your referral code above and share it with a new customer.';}});
document.getElementById('copy-referral-code').addEventListener('click',async()=>{try{const {code}=referralUrl();await navigator.clipboard.writeText(code);status.textContent='Referral code copied.';}catch(error){status.textContent=error.message;}});
document.getElementById('share-referral').addEventListener('click',async()=>{try{const {code,url}=referralUrl();const shareData={title:'Join SwiftHaul SA',text:'Sign up to SwiftHaul SA using my referral code '+code+'. We both earn 15% promotional wallet credit after your first paid, completed delivery.',url};if(navigator.share)await navigator.share(shareData);else{await navigator.clipboard.writeText(url);status.textContent='Your referral link has been copied. Paste it into WhatsApp or another app.';}}catch(error){if(error.name!=='AbortError')status.textContent=error.message||'Unable to share the referral link.';}});
document.getElementById('withdraw-form').addEventListener('input',()=>{requestId=crypto.randomUUID();const form=document.getElementById('withdraw-form'),gross=Math.round(Number(form.elements.amount.value)*100),fee=form.elements.speed.value==='instant'?Math.round(gross*.025)+500:200;document.getElementById('withdraw-fee').textContent=gross>fee?`Fee ${rand(fee)} · You receive ${rand(gross-fee)}.`:'Enter an amount greater than the processing fee.';});
document.getElementById('withdraw-form').addEventListener('submit',event=>{event.preventDefault();const form=event.currentTarget;perform({action:'withdraw',request_id:requestId,amount:form.elements.amount.value,speed:form.elements.speed.value,bank_code:form.elements.bank_code.value},form.querySelector('[type=submit]'));});
document.addEventListener('wallet-payment',event=>{section.scrollIntoView({behavior:'smooth'});perform(event.detail);});
document.addEventListener('account-ready',()=>{active=true;load();});
// Recover if authentication completed before this deferred wallet script attached its listener.
if(window.swiftHaulSupabase?.auth && document.body.dataset.authState==='authenticated'){
 window.swiftHaulSupabase.auth.getSession().then(({data,error})=>{
  if(!error && data?.session && document.body.dataset.authState==='authenticated' && !active){active=true;load();}
 }).catch(error=>console.warn('Wallet session recovery deferred:',error));
}
document.addEventListener('account-cleared',clear);
document.addEventListener('guest-preview',()=>{clear();status.textContent='Guest preview: sign in to see wallet balances, rewards and repayment options.';});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&active)load();});
