(() => {
  const root = document.querySelector('body[data-app="driver"] #workspace .page');
  if (!root) return;
  const nav = root.querySelector('.section-links');
  if (nav && !nav.querySelector('[data-page="cargo"]')) {
    const link = document.createElement('a'); link.href='?page=cargo'; link.dataset.page='cargo'; link.textContent='Cargo & vehicle'; nav.append(link);
  }
  const panel = document.createElement('section');
  panel.id='cargo-measurements'; panel.className='panel cargo-workspace'; panel.hidden=true;
  panel.innerHTML = `
    <h2><span class="section-number">04 /</span> Cargo & vehicle verification</h2>
    <p class="subtle">Record your vehicle's usable payload and cargo space, then measure each parcel separately. Company Admin must verify the vehicle documents and parcel evidence before a combined-load review.</p>
    <div class="cargo-notice"><strong>Measurement accuracy</strong><p>The in-app camera captures evidence only. It cannot determine weight or reliably calculate exact 3D dimensions in a normal browser. Use a scale for weight and a tape measure or verified reference method for dimensions. Supported native depth scanning may be added separately.</p></div>
    <div id="cargo-driver-status" role="status" aria-live="polite"></div>
    <div class="cargo-grid">
      <form id="cargo-vehicle-form" class="cargo-card">
        <h3>1. Vehicle payload & usable space</h3>
        <label>Vehicle registration<input name="vehicle_registration" maxlength="30" required></label>
        <div class="cargo-fields"><label>Make<input name="vehicle_make" maxlength="60" required></label><label>Model<input name="vehicle_model" maxlength="60" required></label><label>Year<input name="vehicle_year" type="number" min="1950" max="2100" required></label></div>
        <div class="cargo-fields"><label>GVM (kg)<input name="gvm_kg" type="number" min="1" step="0.01" required></label><label>Tare (kg)<input name="tare_kg" type="number" min="1" step="0.01" required></label><label>Payload capacity (kg)<input name="payload_capacity_kg" type="number" min="1" step="0.01" required></label></div>
        <p class="subtle">Payload capacity cannot exceed GVM minus tare. Use the vehicle plate/manufacturer specification; an Admin will verify the evidence.</p>
        <div class="cargo-fields"><label>Usable length (cm)<input name="usable_cargo_length_cm" type="number" min="1" step="0.1" required></label><label>Usable width (cm)<input name="usable_cargo_width_cm" type="number" min="1" step="0.1" required></label><label>Usable height (cm)<input name="usable_cargo_height_cm" type="number" min="1" step="0.1" required></label></div>
        <label>How were these details obtained?<select name="measurement_method" required><option value="manual_tape">Measured with tape</option><option value="manufacturer_spec">Manufacturer specification</option></select></label>
        <label>Vehicle plate / payload evidence<input name="evidence" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required></label>
        <button class="primary" type="submit">Submit vehicle for verification</button>
        <p class="subtle" data-vehicle-state>No verified vehicle profile loaded.</p>
      </form>
      <form id="cargo-parcel-form" class="cargo-card">
        <h3>2. Measure each parcel</h3>
        <label>Assigned delivery / offer<select name="waybill" required><option value="">Load available deliveries…</option></select></label>
        <div class="cargo-fields"><label>Weight (kg)<input name="measured_weight_kg" type="number" min="0.01" max="8000" step="0.01" required></label><label>Length (cm)<input name="length_cm" type="number" min="0.1" step="0.1" required></label><label>Width (cm)<input name="width_cm" type="number" min="0.1" step="0.1" required></label><label>Height (cm)<input name="height_cm" type="number" min="0.1" step="0.1" required></label></div>
        <label>Measurement method<select name="measurement_method"><option value="manual_tape">Tape measure + scale</option><option value="camera_reference">Camera reference photo + manual measurement</option></select></label>
        <label>Confidence<select name="confidence"><option value="high">High – measured directly</option><option value="medium">Medium – reference method</option><option value="low">Low – estimate; Admin review needed</option></select></label>
        <label>Parcel photos<input name="evidence" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple required></label>
        <button class="primary" type="submit">Save parcel measurement</button>
      </form>
    </div>
    <section class="cargo-card">
      <h3>3. Confirm the combined load</h3>
      <p class="subtle">This step is available only after the vehicle payload is Admin-verified and each parcel in the proposed load has a Driver-confirmed measurement.</p>
      <form id="cargo-load-form">
        <label>New delivery offer<select name="candidate_waybill" required><option value="">Choose a delivery offer…</option></select></label>
        <label class="cargo-check"><input name="physical_space_confirmed" type="checkbox" required><span>I physically checked the loaded parcels and confirm that every item fits securely in the usable cargo space, with safe restraint and no obstruction.</span></label>
        <label>Photo of the actual loaded cargo<input name="evidence" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required></label>
        <button class="primary" type="submit">Submit combined load for Admin review</button>
      </form>
    </section>
    <section class="cargo-card"><h3>Your submitted parcel measurements</h3><div id="cargo-measurement-list" class="operations-list"><p>Sign in to load your records.</p></div></section>
  `;
  const grid=root.querySelector('.workspace-grid');
  (grid || root).insertAdjacentElement('afterend',panel);
  const status=panel.querySelector('#cargo-driver-status');
  const client=()=>window.swiftHaulSupabase;
  let snapshot={capacity:null,bookings:[],offers:[],measurements:[]};
  const invoke=async (body,method='POST')=>{const sb=client();if(!sb)throw new Error('Secure Driver connection unavailable. Sign in again.');const {data,error}=await sb.functions.invoke('cargo-verification',{method,...(body?{body}:{})});if(error||data?.error)throw new Error(data?.error||error?.message||'Cargo request failed.');return data;};
  const safeName=s=>String(s||'').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,80);
  const upload=async(file,folder,waybill='')=>{
    if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw new Error('Choose a JPEG, PNG or WEBP photo no larger than 8 MB.');
    const sb=client();const {data:{user},error:userError}=await sb.auth.getUser();if(userError||!user)throw new Error('Your Driver session has expired.');
    const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
    const path=folder==='vehicle'?user.id+'/vehicle/'+crypto.randomUUID()+'.'+ext:folder==='parcels'?user.id+'/parcels/'+safeName(waybill)+'/'+crypto.randomUUID()+'.'+ext:user.id+'/loads/'+crypto.randomUUID()+'.'+ext;
    const {error}=await sb.storage.from('driver-cargo-evidence').upload(path,file,{contentType:file.type,upsert:false});
    if(error)throw new Error('Photo upload failed: '+error.message);
    return path;
  };
  const option=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o;};
  function render(){
    const vehicle=snapshot.capacity;
    const vehicleForm=panel.querySelector('#cargo-vehicle-form');
    if(snapshot.driver?.vehicle_registration&&!vehicleForm.elements.vehicle_registration.value)vehicleForm.elements.vehicle_registration.value=snapshot.driver.vehicle_registration;
    if(snapshot.driver?.vehicle_make&&!vehicleForm.elements.vehicle_make.value)vehicleForm.elements.vehicle_make.value=snapshot.driver.vehicle_make;
    if(snapshot.driver?.vehicle_model&&!vehicleForm.elements.vehicle_model.value)vehicleForm.elements.vehicle_model.value=snapshot.driver.vehicle_model;
    if(snapshot.driver?.vehicle_year&&!vehicleForm.elements.vehicle_year.value)vehicleForm.elements.vehicle_year.value=snapshot.driver.vehicle_year;
    if(snapshot.driver?.vehicle_gvm_kg&&!vehicleForm.elements.gvm_kg.value)vehicleForm.elements.gvm_kg.value=snapshot.driver.vehicle_gvm_kg;
    panel.querySelector('[data-vehicle-state]').textContent=vehicle?'Current vehicle status: '+vehicle.verification_status.toUpperCase()+(vehicle.admin_review_note?' · '+vehicle.admin_review_note:''):'No vehicle capacity profile submitted yet.';
    const selector=panel.querySelector('[name="waybill"]'), candidate=panel.querySelector('[name="candidate_waybill"]');
    const choices=[...(snapshot.bookings||[]).map(x=>({waybill:x.waybill,label:x.waybill+' · '+x.status})),...(snapshot.offers||[]).map(x=>({waybill:x.waybill,label:x.waybill+' · new offer'}))];
    const selected=selector.value,selectedCandidate=candidate.value;
    selector.replaceChildren(option('','Choose an assigned delivery or offer…'));
    candidate.replaceChildren(option('','Choose a delivery offer…'));
    choices.forEach(x=>selector.append(option(x.waybill,x.label)));
    (snapshot.offers||[]).forEach(x=>candidate.append(option(x.waybill,x.waybill+' · offer expires '+new Date(x.expires_at).toLocaleTimeString())));
    selector.value=selected;candidate.value=selectedCandidate;
    const list=panel.querySelector('#cargo-measurement-list');list.replaceChildren();
    if(!snapshot.measurements?.length){list.textContent='No parcel measurements submitted yet.';return;}
    snapshot.measurements.forEach(m=>{const card=document.createElement('article');card.className='cargo-record';const title=document.createElement('strong');title.textContent=m.waybill+' · '+m.review_status.toUpperCase();const detail=document.createElement('p');detail.textContent=m.measured_weight_kg+' kg · '+m.length_cm+' × '+m.width_cm+' × '+m.height_cm+' cm · '+m.measurement_method+' · '+m.confidence+' confidence';card.append(title,detail);if(m.admin_review_note){const note=document.createElement('p');note.textContent=m.admin_review_note;card.append(note);}list.append(card);});
  }
  async function load(){try{const data=await invoke(null,'GET');snapshot=data;render();status.textContent='Cargo records loaded.';}catch(e){status.textContent=e.message;}}
  panel.querySelector('#cargo-vehicle-form').addEventListener('submit',async e=>{
    e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]');button.disabled=true;status.textContent='Uploading vehicle evidence…';
    try{const f=new FormData(form),path=await upload(f.get('evidence'),'vehicle');const body={action:'save_vehicle_capacity',evidence_storage_path:path};['vehicle_registration','vehicle_make','vehicle_model','measurement_method'].forEach(k=>body[k]=f.get(k));['vehicle_year','gvm_kg','tare_kg','payload_capacity_kg','usable_cargo_length_cm','usable_cargo_width_cm','usable_cargo_height_cm'].forEach(k=>body[k]=Number(f.get(k)));await invoke(body);status.textContent='Vehicle profile submitted for Company Admin verification.';await load();}catch(err){status.textContent=err.message;}finally{button.disabled=false;}
  });
  panel.querySelector('#cargo-parcel-form').addEventListener('submit',async e=>{
    e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]');button.disabled=true;status.textContent='Uploading parcel evidence…';
    try{const f=new FormData(form),waybill=String(f.get('waybill')),files=[...form.elements.evidence.files];const paths=[];for(const file of files)paths.push(await upload(file,'parcels',waybill));const body={action:'save_parcel_measurement',waybill,evidence_storage_paths:paths,measurement_method:f.get('measurement_method'),confidence:f.get('confidence')};['measured_weight_kg','length_cm','width_cm','height_cm'].forEach(k=>body[k]=Number(f.get(k)));await invoke(body);status.textContent='Parcel measurement submitted for Admin review.';form.reset();await load();}catch(err){status.textContent=err.message;}finally{button.disabled=false;}
  });
  panel.querySelector('#cargo-load-form').addEventListener('submit',async e=>{
    e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]');button.disabled=true;status.textContent='Checking the active delivery set and uploading loaded-cargo evidence…';
    try{const f=new FormData(form),candidate=String(f.get('candidate_waybill'));const active=(snapshot.bookings||[]).filter(x=>['assigned','accepted','picked_up','in_transit'].includes(x.status)).map(x=>x.waybill);const included=[...new Set([...active,candidate])];const path=await upload(f.get('evidence'),'loads');await invoke({action:'confirm_combined_load',candidate_waybill:candidate,included_waybills:included,physical_space_confirmed:f.get('physical_space_confirmed')==='on',loaded_cargo_photo_path:path});status.textContent='Combined load submitted for Company Admin review. Stacked delivery acceptance remains disabled until the final safety integration is complete.';form.reset();}catch(err){status.textContent=err.message;}finally{button.disabled=false;}
  });
  document.addEventListener('account-ready',load);
  document.addEventListener('account-cleared',()=>{snapshot={capacity:null,bookings:[],offers:[],measurements:[]};render();status.textContent='Sign in to manage cargo verification.';});
  document.addEventListener('guest-preview',()=>{status.textContent='Sign in to access cargo measurements.';});
  load();
})();