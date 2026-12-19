(() => {
  const root=document.querySelector('body[data-app="company"] #workspace .page');if(!root)return;
  const nav=root.querySelector('.section-links');
  if(nav&&!nav.querySelector('[data-page="cargo-review"]')){const a=document.createElement('a');a.href='?page=cargo-review';a.dataset.page='cargo-review';a.textContent='Cargo verification';nav.append(a);}
  const panel=document.createElement('section');panel.id='cargo-review';panel.className='panel cargo-workspace';panel.hidden=true;
  panel.innerHTML='<h2>Vehicle & cargo verification</h2><p class="subtle">Review vehicle payload evidence, individual parcel measurements and the actual combined load photo. Approval here does not itself activate stacked dispatch; the atomic route/cargo acceptance gate is a separate release step.</p><div id="cargo-admin-status" role="status" aria-live="polite">Waiting for a verified Company Admin session…</div><div id="cargo-review-queue" class="cargo-review-queue"></div>';
  const dispatches=root.querySelector('#dispatches');(dispatches||root.querySelector('.workspace-grid')||root).insertAdjacentElement('afterend',panel);
  const status=panel.querySelector('#cargo-admin-status'),queue=panel.querySelector('#cargo-review-queue');
  async function invoke(body,method='POST'){const sb=window.swiftHaulSupabase;if(!sb)throw new Error('Secure Company Admin connection unavailable.');const {data,error}=await sb.functions.invoke('cargo-verification',{method,...(body?{body}:{})});if(error||data?.error)throw new Error(data?.error||error?.message||'Cargo review request failed.');return data;}
  function card(title,details,image,recordType,id,extra=[]){
    const article=document.createElement('article');article.className='cargo-review-card';
    const h=document.createElement('h3');h.textContent=title;const p=document.createElement('p');p.textContent=details;article.append(h,p);
    if(image){const img=document.createElement('img');img.src=image;img.alt='Private cargo evidence';img.loading='lazy';article.append(img);}
    extra.filter(Boolean).forEach(node=>article.append(node));
    const note=document.createElement('textarea');note.rows=2;note.maxLength=500;note.placeholder='Admin review note (required for a rejection; optional otherwise)';
    const actions=document.createElement('div');actions.className='cargo-review-actions';
    for(const decision of ['approved','rejected']){const b=document.createElement('button');b.type='button';b.textContent=decision==='approved'?'Approve evidence':'Reject evidence';b.addEventListener('click',async()=>{b.disabled=true;try{if(decision==='rejected'&&!note.value.trim())throw new Error('Add a short reason before rejecting.');await invoke({action:'review',record_type:recordType,record_id:id,decision,note:note.value.trim()});status.textContent=title+' marked '+decision+'.';await load();}catch(e){status.textContent=e.message;b.disabled=false;}});actions.append(b);}
    article.append(note,actions);return article;
  }
  async function load(){
    if(document.body.dataset.guestPreview==='true')return;
    status.textContent='Loading cargo verification queue…';queue.replaceChildren();
    try{const data=await invoke(null,'GET');let count=0;
      (data.capacities||[]).forEach(x=>{count++;queue.append(card('Vehicle capacity · '+(x.driver_name||x.driver_user_id),x.vehicle_registration+' · '+x.vehicle_make+' '+x.vehicle_model+' '+x.vehicle_year+' · GVM '+x.gvm_kg+' kg · tare '+x.tare_kg+' kg · declared payload '+x.payload_capacity_kg+' kg · usable space '+x.usable_cargo_length_cm+' × '+x.usable_cargo_width_cm+' × '+x.usable_cargo_height_cm+' cm',x.evidence_url,'vehicle_capacity',x.driver_user_id));});
      (data.measurements||[]).forEach(x=>{count++;const extra=[...(x.evidence_urls||[]).filter(Boolean).map(url=>{const img=document.createElement('img');img.src=url;img.alt='Parcel measurement photo';img.loading='lazy';return img;})];queue.append(card('Parcel · '+x.waybill+' · '+(x.driver_name||x.driver_user_id),x.measured_weight_kg+' kg · '+x.length_cm+' × '+x.width_cm+' × '+x.height_cm+' cm · '+x.measurement_method+' · '+x.confidence+' confidence · Driver confirmed: '+x.driver_confirmed,null,'parcel_measurement',x.id,extra));});
      (data.loads||[]).forEach(x=>{count++;queue.append(card('Combined load · '+x.candidate_waybill+' · '+(x.driver_name||x.driver_user_id),'Included waybills: '+x.included_waybills.join(', ')+' · combined '+x.combined_measured_weight_kg+' kg / payload '+x.vehicle_payload_capacity_kg+' kg · physical fit confirmed: '+x.physical_space_confirmed,x.loaded_cargo_photo_url,'combined_load',x.id));});
      if(!count){const empty=document.createElement('p');empty.textContent='No cargo items are waiting for review.';queue.append(empty);}status.textContent=count+' cargo item(s) awaiting review.';
    }catch(e){status.textContent=e.message;}
  }
  document.addEventListener('account-ready',load);document.addEventListener('account-cleared',()=>{queue.replaceChildren();status.textContent='Sign in as Company Admin to review cargo evidence.';});
  document.addEventListener('guest-preview',()=>{queue.replaceChildren();status.textContent='Sign in to access private cargo evidence.';});
  load();
})();