(() => {
'use strict';
const root=document.querySelector('#driver-learning-centre-content');
if(!root||document.body.dataset.app!=='driver')return;
const modules=[["eligibility","Driver eligibility & vehicle readiness","Confirm driver approval, licence, SwiftHaul’s valid-PrDP standard, required vehicle documents and pre-trip safety checks.","Check tyres, brakes, lights, mirrors, seatbelts and visible defects. Never use a vehicle with a safety defect.","Your tyre has a visible bulge while you are marked available. Stop accepting work, make the vehicle unavailable and report the defect."],["cargo","Cargo, loading & vehicle limits","Verify parcel dimensions, weight, quantity and handling needs; choose the right vehicle and respect payload, GVM, axle and manufacturer limits.","Secure cargo so it cannot shift, obstruct visibility or block exits. Towing capacity depends on the actual approved vehicle, towbar and trailer; never assume every Bakkie can tow 3,500 kg.","A customer adds heavy items and asks you to stack them above the safe load line. Pause collection and request a suitable revised booking or vehicle."],["between-deliveries","Conduct between deliveries","Drive lawfully, never handle a phone while driving, keep availability accurate and use the safe offline process for breaks.","No intoxication, dangerous driving, false GPS, account sharing or misuse of customer data. Safely finish or hand over active work before going offline. Availability time is not automatically paid working time.","You need a meal break while no delivery is active. Safely go offline and take the break; do not drive distracted or remain online indefinitely."],["customer-conduct","Customer & recipient conduct","Treat customers, recipients, security staff and support teams respectfully and use approved in-app contact channels.","No harassment, threats, discrimination, intimidation, unauthorised entry, private payment solicitation or sharing customer details. Move to safety and report aggressive behaviour.","A recipient threatens you and demands entry to a private building. Stay in a safe public location, do not escalate or trespass, and contact dispatch."],["payment-pod","Pickup, payment & proof of delivery","Match the waybill, parcel, pickup contact and destination. An accepted booking is not necessarily paid; rely on server-confirmed payment state.","Paystack screenshots are not proof. Cash may be collected only when authorised and eligible; record the confirmed amount and signed receipt before parcel collection. Verify recipient PIN only after actual handover.","A customer shows a payment screenshot but the booking still says unpaid. Do not collect the parcel or mark it paid; refresh and contact support if unresolved."],["emergencies","Accidents, breakdowns & emergencies","Protect people first, stop safely, contact emergency services when appropriate and notify SwiftHaul promptly.","Do not put yourself at further risk. Record factual details and witnesses only when safe and lawful. Never conceal or alter records or admit liability on behalf of SwiftHaul.","Your vehicle is in a collision and the parcel is damaged. Obtain help and secure the scene first, then notify authorities as appropriate and SwiftHaul."],["privacy","Privacy, honesty & fraud prevention","Use customer information only for the assigned delivery and approved support purposes. Protect PINs, addresses, photographs and credentials.","No fake GPS, false proof, parcel substitution, theft, collusion, manipulated earnings or false cash reconciliation. Report exposed data, lost devices and account compromise promptly.","A message asks you to send a customer’s delivery PIN before arrival. Do not disclose or request it early."],["operations","Operational rules & consequences","Accept only work you can complete safely, follow app dispatch/cancellation/handover rules and reconcile company cash accurately.","Cash collected for SwiftHaul is not personal earnings. Possible responses include coaching, retraining, warnings, temporary restrictions, investigation, suspension or termination, subject to evidence, agreement and law.","You receive a temporary restriction after a credible safety report. Read the notice, submit a factual response and cooperate with review."]];
const intro=document.createElement('div');intro.className='learning-intro';
intro.innerHTML='<p class="learning-eyebrow">SWIFTHAUL//SA · DRIVER DEVELOPMENT</p><h2>Learn the standard. Deliver with confidence.</h2><p>Eight mandatory modules covering safe driving, customer care, payment, privacy and operational conduct. Read each lesson, then confirm that you have read and understood it.</p><div class="learning-status" role="status"><strong>Training content preview</strong><span>The course uses a simple read-and-understood acknowledgement for each module. Secure completion records will be enabled after the training service is connected and the course is approved for publication. This preview does not record completion or unlock driver eligibility.</span></div>';
const printButton=document.createElement('button');printButton.type='button';printButton.className='learning-print-button';printButton.textContent='Download handbook · Print / Save as PDF';printButton.setAttribute('aria-label','Open print options to save the complete Driver Learning Handbook as a PDF');printButton.addEventListener('click',()=>{printBook.removeAttribute('data-print-module');window.print()});intro.append(printButton);
const handbookDownload=document.createElement('a');handbookDownload.className='learning-print-button';handbookDownload.href='https://swifthaul-sa.co.za/driver/learning-centre/downloads/v1.0.0/driver-learning-handbook.pdf';handbookDownload.download='SwiftHaul-Driver-Learning-Handbook-v1.0.0.pdf';handbookDownload.textContent='Download handbook PDF';intro.append(handbookDownload);
const emailButton=el('button','learning-email-button','Email me the Learning Centre link');emailButton.type='button';emailButton.hidden=true;emailButton.addEventListener('click',async()=>{if(trainingBusy)return;trainingBusy=true;trainingMessage='Sending a secure link to your verified account email…';render();try{await trainingCall({action:'email_handbook'});trainingMessage='Learning Centre link sent to your verified account email.';}catch(error){trainingMessage=error.message||'The email could not be sent.';}finally{trainingBusy=false;render();}});intro.append(emailButton);
const printBook=document.createElement('div');printBook.className='learning-print-book';printBook.setAttribute('aria-label','Printable SwiftHaul Driver Learning Handbook');
printBook.append(el('h1','','SwiftHaul//SA Driver Learning Handbook'),el('p','','Eight mandatory driver learning modules · Training reference only · Version 1.0 · 26 December 2026'));
modules.forEach((m,i)=>{const section=el('section','learning-print-module');section.dataset.moduleKey=m[0];section.append(el('p','learning-eyebrow','MODULE '+String(i+1).padStart(2,'0')+' / 08'),el('h2','',m[1]),el('p','',m[2]),el('h3','','Core rules'),el('p','',m[3]),el('h3','','Practical scenario'),el('p','',m[4]),el('h3','','Module acknowledgement'),el('p','','I confirm that I have read and understood this module and will follow the safety, customer, payment, privacy and operational requirements explained in it.'));printBook.append(section)});
printBook.append(el('p','learning-print-disclaimer','This handbook is a companion reference. Reading or printing it does not create a server completion record, constitute a statutory licence or qualification, or change SwiftHaul driver eligibility. Always follow current road laws, approved vehicle limits and the latest published SwiftHaul procedures.'));
const layout=document.createElement('div');layout.className='learning-layout';
const nav=document.createElement('nav');nav.className='learning-module-list';nav.setAttribute('aria-label','Training modules');
const detail=document.createElement('article');detail.className='learning-detail';layout.append(nav,detail);root.replaceChildren(intro,layout,printBook);
let selected=0;
let remoteCatalog=null;
let trainingBusy=false;
let trainingMessage='';
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
async function trainingCall(body){
 const client=window.swiftHaulSupabase;
 if(!client)throw new Error('Secure account connection is unavailable. Sign in again.');
 const {data,error}=await client.functions.invoke('driver-learning-centre',{body});
 if(error||data?.error){
  let message=data?.error||error?.message||'Training service unavailable.';
  if(error?.context&&typeof error.context.clone==='function'){
   try{const payload=await error.context.clone().json();message=payload?.error||message;}catch{}
  }
  const messages={
   training_not_published:'The Driver Learning Centre is awaiting Company Admin approval. You can read the lessons now; acknowledgements will open after publication.',
   active_driver_account_required:'An active Driver account is required to record training.',
   driver_profile_required:'Your Driver profile could not be verified. Contact SwiftHaul Support.',
   verified_account_email_required:'Confirm your account email address before requesting an email link.',
   handbook_email_not_configured:'Email delivery is not configured yet. You can still print or save the handbook as a PDF from this page.',
   handbook_email_rate_limited:'For security, you can request the Learning Centre email link once per hour.',
   handbook_email_delivery_failed:'The email could not be delivered. Please try again later or use Print / Save as PDF.'
  };
  throw new Error(messages[message]||message);
 }
 return data;
}
async function loadTrainingCatalog(){
 try{
  trainingMessage='';
  remoteCatalog=await trainingCall({action:'catalog'});
  if(!remoteCatalog||!Array.isArray(remoteCatalog.modules))throw new Error('Training catalogue response was incomplete.');
  if(selected>=remoteCatalog.modules.length)selected=0;
 }catch(error){
  remoteCatalog=null;
  trainingMessage=error.message||'Training progress could not be loaded. You can still read the handbook preview.';
 }
 render();
}
async function acknowledgeSelected(module){
 if(trainingBusy||!remoteCatalog?.course?.available)return;
 const course=remoteCatalog.course;
 trainingBusy=true;trainingMessage='Saving your acknowledgement securely…';render();
 try{
  await trainingCall({
   action:'acknowledge_module',module_key:module.key,course_version:course.version,
   module_content_sha256:module.content_sha256,acknowledged:true,
   acknowledgement_text:course.acknowledgement_text
  });
  trainingMessage='Your read-and-understood acknowledgement has been recorded.';
  await loadTrainingCatalog();
 }catch(error){trainingMessage=error.message||'Your acknowledgement could not be saved. Please try again.';render();}
 finally{trainingBusy=false;render();}
}
function render(){
 emailButton.hidden=!remoteCatalog?.course?.available;
 emailButton.disabled=trainingBusy;
 nav.replaceChildren();
 const visibleModules=remoteCatalog?.modules?.length?remoteCatalog.modules:modules.map((m,i)=>({key:m[0],title:m[1],summary:m[2],lesson_text:m[3],completed_at:null,content_sha256:null,order:i+1}));
 visibleModules.forEach((m,i)=>{const b=el('button','learning-module-button'+(i===selected?' is-selected':''));b.type='button';b.setAttribute('aria-current',i===selected?'step':'false');b.append(el('span','learning-module-number',String(i+1).padStart(2,'0')));const c=el('span','learning-module-copy');c.append(el('strong','',m.title),el('small','',i===0?'12–15 min':i===4?'15 min':'10–15 min'));b.append(c);if(m.completed_at)b.append(el('span','learning-module-complete','Completed'));b.addEventListener('click',()=>{selected=i;render()});nav.append(b)});
 const m=visibleModules[selected]||visibleModules[0];detail.replaceChildren();
 detail.append(el('p','learning-eyebrow','MODULE '+String(selected+1).padStart(2,'0')+' / 08'),el('h3','',m.title),el('p','learning-summary',m.summary),el('h4','','Key rules'),el('p','learning-body',m.lesson_text));
 const fallback=modules.find(item=>item[0]===m.key);
 if(fallback){
  const scenario=el('aside','learning-scenario');scenario.append(el('strong','','Practical scenario'),el('p','',fallback[4]));detail.append(scenario);
 }
 const check=el('section','learning-check');check.append(el('h4','','Read and understood'));
 const acknowledgement=remoteCatalog?.course?.acknowledgement_text||'I confirm that I have read and understood this module and will follow the safety, customer, payment, privacy and operational requirements explained in it.';
 check.append(el('p','learning-question',acknowledgement));
 if(m.completed_at){
  check.append(el('p','learning-complete-message','Completed and securely recorded on '+new Date(m.completed_at).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'})+'.'));
 }else if(remoteCatalog?.course?.available&&m.mandatory!==false){
  const label=el('label','learning-ack-label');const input=el('input');input.type='checkbox';input.checked=false;input.disabled=trainingBusy;
  const labelText=el('span','','I have read and understood this module.');
  label.append(input,labelText);check.append(label);
  const button=el('button','learning-ack-button','Confirm and record acknowledgement');button.type='button';button.disabled=trainingBusy;
  input.addEventListener('change',()=>{button.disabled=trainingBusy||!input.checked;});
  button.disabled=true;button.addEventListener('click',()=>{if(input.checked)acknowledgeSelected(m)});check.append(button);
 }else{
  const courseStatus=remoteCatalog?.course?.status;
  const note=courseStatus==='draft'
   ?'This course is awaiting Company Admin approval. You can read the lesson, but completion acknowledgements are not open yet.'
   :'Secure acknowledgement will be available after you sign in and the course is approved for publication.';
  check.append(el('small','learning-preview-note',note));
 }
 if(trainingMessage)check.append(el('p','learning-feedback',trainingMessage));
 const lessonPrint=el('button','learning-lesson-print','Download this lesson · Print / Save as PDF');lessonPrint.type='button';lessonPrint.addEventListener('click',()=>{printBook.dataset.printModule=m.key;window.print()});const moduleDownload=el('a','learning-print-button','Download this module PDF');moduleDownload.href='https://swifthaul-sa.co.za/driver/learning-centre/downloads/v1.0.0/module-'+String(selected+1).padStart(2,'0')+'-'+m.key+'.pdf';moduleDownload.download='SwiftHaul-Driver-Module-'+String(selected+1).padStart(2,'0')+'-'+m.key+'-v1.0.0.pdf';detail.append(moduleDownload);detail.append(lessonPrint);detail.append(check);
 const pager=el('div','learning-pagination');const prev=el('button','','Previous module');prev.type='button';prev.disabled=selected===0;prev.addEventListener('click',()=>{selected=Math.max(0,selected-1);render()});const next=el('button','learning-next',selected===7?'Back to first module':'Next module');next.type='button';next.addEventListener('click',()=>{selected=(selected+1)%visibleModules.length;render()});pager.append(prev,next);detail.append(pager);
}
window.addEventListener('afterprint',()=>printBook.removeAttribute('data-print-module'));
render();document.addEventListener('swifthaul:page-change',e=>{if(e.detail?.app==='driver'&&e.detail.page==='learning')render()});
document.addEventListener('account-ready',()=>{loadTrainingCatalog()});
document.addEventListener('account-cleared',()=>{remoteCatalog=null;trainingMessage='Sign in to securely record your module acknowledgements.';render()});
document.addEventListener('guest-preview',()=>{remoteCatalog=null;trainingMessage='Guest preview only. Sign in as a Driver to view your training records.';render()});
if(window.swiftHaulCurrentUser&&document.body.dataset.authState==='authenticated')loadTrainingCatalog();
})();